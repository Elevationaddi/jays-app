import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  AdminBillingCatalogView,
  BillingCatalogView,
  BillingPriceInput,
  BillingProductView,
  BillingStatusInput,
} from '@jays/contracts';
import type { Db } from '@jays/db';
import {
  cannotGoLive,
  expandGrants,
  isPurchasable,
  LIVE_AI_APPROVED,
  nextPriceAfter,
  priceAt,
  type BillingInterval,
  type CatalogFeature,
  type CatalogProduct,
  type PriceVersion,
  type ProductAudience,
} from '@jays/domain';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { actorOf, adminNames } from '../finance/views.js';

type Conn = Db;

/** The catalogue as stored, with every price version (history and scheduled changes). */
export interface LoadedCatalog {
  features: Map<string, CatalogFeature>;
  products: Map<string, CatalogProduct & { sortOrder: number }>;
  versions: (PriceVersion & {
    id: string;
    reason: string;
    createdBy: string | null;
    createdAt: Date;
  })[];
}

const INTERVAL_ORDER: readonly BillingInterval[] = [
  'month',
  'year',
  'week',
  'campaign',
  'one_time',
];

const notFound = (what: string) =>
  new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} was not found.`);

/** Reads the whole catalogue. It is small (under a hundred products), so one read is cheapest. */
export async function loadCatalog(db: Conn): Promise<LoadedCatalog> {
  const [features, products, grants, components, prices] = await Promise.all([
    db.selectFrom('billing_features').selectAll().execute(),
    db.selectFrom('billing_products').selectAll().orderBy('sort_order').orderBy('key').execute(),
    db.selectFrom('billing_product_features').selectAll().execute(),
    db.selectFrom('billing_bundle_components').selectAll().execute(),
    db
      .selectFrom('billing_prices')
      .selectAll()
      .orderBy('effective_at', 'desc')
      .orderBy('product_key')
      .execute(),
  ]);
  return {
    features: new Map(
      features.map((f) => [
        f.key,
        {
          key: f.key,
          group: f.feature_group,
          kind: f.kind,
          status: f.status,
          generativeAi: f.generative_ai,
          name: { en: f.name_en, ar: f.name_ar },
        },
      ]),
    ),
    products: new Map(
      products.map((p) => [
        p.key,
        {
          key: p.key,
          kind: p.kind,
          audience: p.audience,
          group: p.product_group,
          status: p.status,
          modes: p.modes,
          name: { en: p.name_en, ar: p.name_ar },
          grants: grants
            .filter((g) => g.product_key === p.key)
            .map((g) => ({
              feature: g.feature_key,
              limit: g.limit_value,
              limitPeriod: g.limit_period,
            })),
          components: components.filter((c) => c.bundle_key === p.key).map((c) => c.component_key),
          prices: [],
          sortOrder: p.sort_order,
        },
      ]),
    ),
    versions: prices.map((r) => ({
      id: r.id,
      productKey: r.product_key,
      interval: r.billing_interval,
      unit: r.unit,
      amountFils: r.amount_fils,
      fromPrice: r.from_price,
      effectiveAt: r.effective_at,
      reason: r.reason,
      createdBy: r.created_by,
      createdAt: r.created_at,
    })),
  };
}

/**
 * The subscription catalogue (ADR-0049): plans, add-ons, bundles and AI credit packs with the
 * prices in force. Finance schedules new prices (never editing history) and changes statuses; a
 * feature can go live only once it is built (IMPLEMENTED_FEATURES) and, for generative AI, only
 * once live AI is approved (LIVE_AI_APPROVED).
 */
@Injectable()
export class BillingCatalogService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** What businesses (or, later, personal shoppers) see. Disabled products are left out. */
  async catalog(audience: ProductAudience): Promise<BillingCatalogView> {
    const at = this.clock.now();
    const loaded = await loadCatalog(this.db);
    const products = [...loaded.products.values()]
      .filter((p) => p.audience === audience && p.status !== 'disabled')
      .map((p) => this.productView(loaded, p, at));
    const used = new Set(products.flatMap((p) => p.grants.map((g) => g.feature)));
    return {
      at: at.toISOString(),
      products,
      features: [...loaded.features.values()]
        .filter((f) => used.has(f.key) && f.status !== 'disabled')
        .map((f) => ({ ...f })),
    };
  }

  async adminCatalog(): Promise<AdminBillingCatalogView> {
    const at = this.clock.now();
    const loaded = await loadCatalog(this.db);
    const names = await adminNames(
      this.db,
      loaded.versions.map((v) => v.createdBy),
    );
    const inForce = new Set(
      [...loaded.products.keys()].flatMap((key) =>
        INTERVAL_ORDER.map((i) => priceAt(loaded.versions, key, i, at)).filter(
          (v): v is LoadedCatalog['versions'][number] => !!v,
        ),
      ),
    );
    return {
      at: at.toISOString(),
      liveAiApproved: LIVE_AI_APPROVED,
      products: [...loaded.products.values()].map((p) => this.productView(loaded, p, at)),
      features: [...loaded.features.values()].map((f) => ({ ...f })),
      priceHistory: loaded.versions.map((v) => ({
        id: v.id,
        productKey: v.productKey,
        interval: v.interval,
        unit: v.unit,
        amountFils: v.amountFils,
        fromPrice: v.fromPrice,
        effectiveAt: v.effectiveAt.toISOString(),
        reason: v.reason,
        createdBy: actorOf(names, v.createdBy),
        createdAt: v.createdAt.toISOString(),
        inForce: inForce.has(v),
      })),
    };
  }

  /** A new price version from now or later. 409 PRICE_EXISTS for the same product, interval and time. */
  async schedulePrice(adminId: string, input: BillingPriceInput, meta: RequestMeta) {
    const now = this.clock.now();
    const at = input.effectiveAt ? new Date(input.effectiveAt) : now;
    if (at.getTime() < now.getTime() - 60_000) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'EFFECTIVE_IN_PAST',
        'A price can take effect now or later, not in the past.',
        { effectiveAt: ['must not be in the past'] },
      );
    }
    const product = await this.db
      .selectFrom('billing_products')
      .select(['key'])
      .where('key', '=', input.productKey)
      .executeTakeFirst();
    if (!product) throw notFound('The product');
    await this.db.transaction().execute(async (trx) => {
      const before = await trx
        .selectFrom('billing_prices')
        .select(['amount_fils', 'effective_at'])
        .where('product_key', '=', input.productKey)
        .where('billing_interval', '=', input.interval)
        .where('effective_at', '<=', at)
        .orderBy('effective_at', 'desc')
        .executeTakeFirst();
      const row = await trx
        .insertInto('billing_prices')
        .values({
          product_key: input.productKey,
          billing_interval: input.interval,
          unit: input.unit,
          amount_fils: input.amountFils,
          from_price: input.fromPrice,
          effective_at: at,
          reason: input.reason,
          created_by: adminId,
        })
        .onConflict((oc) => oc.doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!row) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'PRICE_EXISTS',
          'A price for this product and interval already starts at that time.',
        );
      }
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.price_scheduled',
        targetType: 'billing_price',
        targetId: row.id,
        reason: input.reason,
        diff: {
          product: input.productKey,
          interval: input.interval,
          unit: input.unit,
          from: before?.amount_fils ?? null,
          to: input.amountFils,
          fromPrice: input.fromPrice,
          effectiveAt: at.toISOString(),
        },
        requestId: meta.requestId,
      });
    });
    return this.adminCatalog();
  }

  async setProductStatus(
    adminId: string,
    key: string,
    input: BillingStatusInput,
    meta: RequestMeta,
  ) {
    const loaded = await loadCatalog(this.db);
    const product = loaded.products.get(key);
    if (!product) throw notFound('The product');
    if (input.status === 'live') {
      const granted = expandGrants(loaded.products, key).map((g) =>
        loaded.features.get(g.grant.feature)!,
      );
      if (!isPurchasable({ status: 'live' }, granted, LIVE_AI_APPROVED)) {
        const blocking = expandGrants(loaded.products, key)
          .map((g) => g.grant.feature)
          .filter((f) => {
            const feat = loaded.features.get(f)!;
            return feat.status !== 'live' || (feat.generativeAi && !LIVE_AI_APPROVED);
          });
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'FEATURES_NOT_LIVE',
          'A product can go on sale only when every feature it includes is live.',
          { features: [...new Set(blocking)] },
        );
      }
      if (!INTERVAL_ORDER.some((i) => priceAt(loaded.versions, key, i, this.clock.now()))) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'NO_PRICE',
          'Set a price in force before putting the product on sale.',
        );
      }
    }
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('billing_products')
        .set({ status: input.status })
        .where('key', '=', key)
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.product_status_changed',
        targetType: 'billing_product',
        reason: input.reason,
        diff: { product: key, from: product.status, to: input.status },
        requestId: meta.requestId,
      });
    });
    return this.adminCatalog();
  }

  async setFeatureStatus(
    adminId: string,
    key: string,
    input: BillingStatusInput,
    meta: RequestMeta,
  ) {
    const feature = await this.db
      .selectFrom('billing_features')
      .select(['key', 'status', 'generative_ai'])
      .where('key', '=', key)
      .executeTakeFirst();
    if (!feature) throw notFound('The feature');
    if (input.status === 'live') {
      const why = cannotGoLive({ key, generativeAi: feature.generative_ai });
      if (why === 'LIVE_AI_NOT_APPROVED') {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          why,
          'Generative AI features stay Coming Soon until the founder approves live AI.',
        );
      }
      if (why === 'NOT_IMPLEMENTED') {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          why,
          'This feature is not built yet, so it cannot be sold. It stays Coming Soon.',
        );
      }
    }
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('billing_features')
        .set({ status: input.status })
        .where('key', '=', key)
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'billing.feature_status_changed',
        targetType: 'billing_feature',
        reason: input.reason,
        diff: { feature: key, from: feature.status, to: input.status },
        requestId: meta.requestId,
      });
    });
    return this.adminCatalog();
  }

  private productView(loaded: LoadedCatalog, p: CatalogProduct, at: Date): BillingProductView {
    const expanded = expandGrants(loaded.products, p.key);
    const grants = new Map<string, BillingProductView['grants'][number]>();
    for (const { grant } of expanded) {
      const feat = loaded.features.get(grant.feature)!;
      const existing = grants.get(grant.feature);
      if (existing) {
        existing.limit =
          existing.limit === null || grant.limit === null ? null : existing.limit + grant.limit;
        continue;
      }
      grants.set(grant.feature, {
        feature: grant.feature,
        name: feat.name,
        limit: grant.limit,
        limitPeriod: grant.limitPeriod,
      });
    }
    const prices = INTERVAL_ORDER.flatMap((interval) => {
      const current = priceAt(loaded.versions, p.key, interval, at);
      if (!current) return [];
      const next = nextPriceAfter(loaded.versions, p.key, interval, at);
      return [
        {
          interval,
          unit: current.unit,
          amountFils: current.amountFils,
          fromPrice: current.fromPrice,
          effectiveAt: current.effectiveAt.toISOString(),
          next: next
            ? {
                amountFils: next.amountFils,
                fromPrice: next.fromPrice,
                effectiveAt: next.effectiveAt.toISOString(),
              }
            : null,
        },
      ];
    });
    return {
      key: p.key,
      kind: p.kind,
      audience: p.audience,
      group: p.group,
      status: p.status,
      purchasable:
        prices.length > 0 &&
        isPurchasable(
          p,
          expanded.map((g) => loaded.features.get(g.grant.feature)!),
          LIVE_AI_APPROVED,
        ),
      modes: [...p.modes],
      name: p.name,
      grants: [...grants.values()],
      components: [...p.components],
      prices,
    };
  }
}
