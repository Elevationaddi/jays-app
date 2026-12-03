import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CampaignInput, PromoCodeInput } from '@jays/contracts';
import type { Database, Db } from '@jays/db';
import {
  normalizePromoCode,
  PROMO_REFUSAL_MESSAGES,
  promoDiscountFils,
  promoRefusal,
  type PromoRefusal,
  type PromoRule,
} from '@jays/domain';
import { sql, type Transaction } from 'kysely';
import { maskContact } from '../auth/crypto.js';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';

type Conn = Db | Transaction<Database>;
type Mode = 'products' | 'services';

const NIL_ID = '00000000-0000-0000-0000-000000000000';
const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');

/** A code that passed every check, ready to price with. */
export interface AppliedPromo {
  promoId: string;
  businessId: string;
  code: string;
  rule: PromoRule;
}

export class PromoRefusedError extends ApiError {
  constructor(readonly reason: PromoRefusal) {
    super(HttpStatus.UNPROCESSABLE_ENTITY, 'PROMO_INVALID', PROMO_REFUSAL_MESSAGES[reason], {
      promoCode: [reason],
    });
  }
}

/**
 * Uses that still count: the order did not fail or expire and the store part was not cancelled,
 * or the booking did not expire and was not cancelled. Derived from those statuses, so it never
 * drifts (ADR-0042).
 */
function liveRedemptions(conn: Conn) {
  return conn
    .selectFrom('promo_redemptions as r')
    .leftJoin('merchant_orders as mo', 'mo.id', 'r.merchant_order_id')
    .leftJoin('orders as o', 'o.id', 'mo.order_id')
    .leftJoin('bookings as b', 'b.id', 'r.booking_id')
    .where((eb) =>
      eb.or([
        eb.and([
          eb('r.merchant_order_id', 'is not', null),
          eb('o.status', 'not in', ['failed', 'expired']),
          eb('mo.status', '!=', 'canceled'),
        ]),
        eb.and([
          eb('r.booking_id', 'is not', null),
          eb('b.status', 'not in', ['expired', 'canceled']),
        ]),
      ]),
    );
}

const PROMO_COLUMNS = [
  'id',
  'business_id',
  'code',
  'applies_to',
  'discount_type',
  'discount_value',
  'max_discount_fils',
  'min_subtotal_fils',
  'starts_at',
  'ends_at',
  'usage_limit',
  'per_customer_limit',
  'status',
  'campaign_id',
  'admin_paused_reason',
  'created_at',
  'eligible_product_ids',
  'eligible_service_ids',
  'eligible_category_ids',
  'first_purchase_only',
] as const;

type PromoRow = {
  id: string;
  business_id: string;
  code: string;
  applies_to: 'products' | 'services' | 'both';
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  max_discount_fils: number | null;
  min_subtotal_fils: number;
  starts_at: Date;
  ends_at: Date;
  usage_limit: number | null;
  per_customer_limit: number;
  status: 'active' | 'paused' | 'ended';
  campaign_id: string | null;
  admin_paused_reason: string | null;
  created_at: Date;
  eligible_product_ids: string[];
  eligible_service_ids: string[];
  eligible_category_ids: string[];
  first_purchase_only: boolean;
};

const ruleOf = (row: PromoRow): PromoRule => ({
  discountType: row.discount_type,
  discountValue: row.discount_value,
  maxDiscountFils: row.max_discount_fils,
  minSubtotalFils: row.min_subtotal_fils,
});

@Injectable()
export class PromotionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  // -------------------------------------------------------------------------------------------
  // Views

  private async stats(conn: Conn, ids: string[]) {
    if (ids.length === 0)
      return new Map<string, { used: number; reserved: number; given: number }>();
    const rows = await liveRedemptions(conn)
      .select([
        'r.promo_code_id',
        sql<string>`count(*) FILTER (WHERE o.status IN ('paid', 'partially_refunded', 'refunded') OR b.status IN ('confirmed', 'checked_in', 'completed', 'no_show'))`.as(
          'used',
        ),
        sql<string>`count(*)`.as('live'),
        sql<string>`coalesce(sum(r.discount_fils) FILTER (WHERE o.status IN ('paid', 'partially_refunded', 'refunded') OR b.status IN ('confirmed', 'checked_in', 'completed', 'no_show')), 0)`.as(
          'given',
        ),
      ])
      .where('r.promo_code_id', 'in', ids)
      .groupBy('r.promo_code_id')
      .execute();
    return new Map(
      rows.map((r) => [
        r.promo_code_id,
        { used: Number(r.used), reserved: Number(r.live) - Number(r.used), given: Number(r.given) },
      ]),
    );
  }

  private view(row: PromoRow, s?: { used: number; reserved: number; given: number }) {
    return {
      id: row.id,
      businessId: row.business_id,
      code: row.code,
      appliesTo: row.applies_to,
      discountType: row.discount_type,
      discountValue: row.discount_value,
      maxDiscountFils: row.max_discount_fils,
      minSubtotalFils: row.min_subtotal_fils,
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      usageLimit: row.usage_limit,
      perCustomerLimit: row.per_customer_limit,
      status: row.status,
      campaignId: row.campaign_id,
      adminPausedReason: row.admin_paused_reason,
      eligibleProductIds: row.eligible_product_ids,
      eligibleServiceIds: row.eligible_service_ids,
      eligibleCategoryIds: row.eligible_category_ids,
      firstPurchaseOnly: row.first_purchase_only,
      usedCount: s?.used ?? 0,
      reservedCount: s?.reserved ?? 0,
      discountGivenFils: s?.given ?? 0,
      createdAt: row.created_at.toISOString(),
    };
  }

  // -------------------------------------------------------------------------------------------
  // Business

  async listForBusiness(businessId: string) {
    const rows = await this.db
      .selectFrom('promo_codes')
      .select(PROMO_COLUMNS)
      .where('business_id', '=', businessId)
      .orderBy('created_at', 'desc')
      .execute();
    const stats = await this.stats(
      this.db,
      rows.map((r) => r.id),
    );
    return { items: rows.map((r) => this.view(r, stats.get(r.id))) };
  }

  private async checkCampaign(conn: Conn, campaignId: string | null, appliesTo: string) {
    if (!campaignId) return;
    const c = await conn
      .selectFrom('campaigns')
      .select(['status', 'mode', 'ends_at'])
      .where('id', '=', campaignId)
      .executeTakeFirst();
    if (!c || c.status === 'ended' || c.ends_at <= this.clock.now()) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CAMPAIGN_UNAVAILABLE',
        'That campaign is not open for codes.',
        { campaignId: ['not open'] },
      );
    }
    const fits =
      c.mode === 'both' ||
      (c.mode === 'shop' && appliesTo !== 'services') ||
      (c.mode === 'services' && appliesTo !== 'products');
    if (!fits) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CAMPAIGN_MODE',
        'This code does not fit the campaign (products or services).',
        { campaignId: ['wrong mode'] },
      );
    }
  }

  /** The products and services a code names must be the business's own (ADR-0043). */
  private async checkEligibility(conn: Conn, businessId: string, input: PromoCodeInput) {
    const unique = (ids: string[]) => [...new Set(ids)];
    const productIds = unique(input.eligibleProductIds);
    const serviceIds = unique(input.eligibleServiceIds);
    const categoryIds = unique(input.eligibleCategoryIds);
    const problems: Record<string, string[]> = {};
    if (productIds.length) {
      const found = await conn
        .selectFrom('products')
        .select('id')
        .where('id', 'in', productIds)
        .where('business_id', '=', businessId)
        .execute();
      if (found.length !== productIds.length) problems['eligibleProductIds'] = ['not yours'];
    }
    if (serviceIds.length) {
      const found = await conn
        .selectFrom('services')
        .select('id')
        .where('id', 'in', serviceIds)
        .where('business_id', '=', businessId)
        .execute();
      if (found.length !== serviceIds.length) problems['eligibleServiceIds'] = ['not yours'];
    }
    if (categoryIds.length) {
      const found = await conn
        .selectFrom('categories')
        .select('id')
        .where('id', 'in', categoryIds)
        .where('status', '=', 'active')
        .execute();
      if (found.length !== categoryIds.length) problems['eligibleCategoryIds'] = ['unknown'];
    }
    if (
      (productIds.length && input.appliesTo === 'services') ||
      (serviceIds.length && input.appliesTo === 'products')
    ) {
      problems['appliesTo'] = ['does not match the chosen items'];
    }
    if (Object.keys(problems).length) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'PROMO_ELIGIBILITY',
        'Choose products, services and categories that belong to this code.',
        problems,
      );
    }
    return { productIds, serviceIds, categoryIds };
  }

  async create(businessId: string, userId: string, input: PromoCodeInput, meta: RequestMeta) {
    return this.db.transaction().execute(async (trx) => {
      await this.checkCampaign(trx, input.campaignId, input.appliesTo);
      const eligible = await this.checkEligibility(trx, businessId, input);
      const taken = await trx
        .selectFrom('promo_codes')
        .select('id')
        .where('business_id', '=', businessId)
        .where('code', '=', input.code)
        .where('status', '!=', 'ended')
        .executeTakeFirst();
      if (taken) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'CODE_TAKEN',
          'You already have a code with that text.',
        );
      }
      const row = await trx
        .insertInto('promo_codes')
        .values({
          business_id: businessId,
          code: input.code,
          applies_to: input.appliesTo,
          discount_type: input.discountType,
          discount_value: input.discountValue,
          max_discount_fils: input.maxDiscountFils,
          min_subtotal_fils: input.minSubtotalFils,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
          usage_limit: input.usageLimit,
          per_customer_limit: input.perCustomerLimit,
          campaign_id: input.campaignId,
          eligible_product_ids: eligible.productIds,
          eligible_service_ids: eligible.serviceIds,
          eligible_category_ids: eligible.categoryIds,
          first_purchase_only: input.firstPurchaseOnly,
          created_by: userId,
        })
        .returning(PROMO_COLUMNS)
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'promo_code.created',
        targetType: 'promo_code',
        targetId: row.id,
        businessId,
        diff: { code: input.code, discountType: input.discountType, value: input.discountValue },
        requestId: meta.requestId,
      });
      return this.view(row);
    });
  }

  async update(
    businessId: string,
    userId: string,
    promoId: string,
    input: PromoCodeInput,
    meta: RequestMeta,
  ) {
    return this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('promo_codes')
        .select(PROMO_COLUMNS)
        .where('id', '=', promoId)
        .where('business_id', '=', businessId)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      if (row.status === 'ended') {
        throw new ApiError(HttpStatus.CONFLICT, 'PROMO_ENDED', 'An ended code cannot be changed.');
      }
      if (input.code !== row.code) {
        const uses = await trx
          .selectFrom('promo_redemptions')
          .select('id')
          .where('promo_code_id', '=', promoId)
          .executeTakeFirst();
        if (uses) {
          throw new ApiError(
            HttpStatus.CONFLICT,
            'PROMO_IN_USE',
            'The text of a code that has been used cannot change. End it and create a new one.',
          );
        }
      }
      await this.checkCampaign(trx, input.campaignId, input.appliesTo);
      const eligible = await this.checkEligibility(trx, businessId, input);
      const updated = await trx
        .updateTable('promo_codes')
        .set({
          code: input.code,
          applies_to: input.appliesTo,
          discount_type: input.discountType,
          discount_value: input.discountValue,
          max_discount_fils: input.maxDiscountFils,
          min_subtotal_fils: input.minSubtotalFils,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
          usage_limit: input.usageLimit,
          per_customer_limit: input.perCustomerLimit,
          campaign_id: input.campaignId,
          eligible_product_ids: eligible.productIds,
          eligible_service_ids: eligible.serviceIds,
          eligible_category_ids: eligible.categoryIds,
          first_purchase_only: input.firstPurchaseOnly,
        })
        .where('id', '=', promoId)
        .returning(PROMO_COLUMNS)
        .executeTakeFirstOrThrow()
        .catch((error: unknown) => {
          if (String((error as { code?: string }).code) === '23505') {
            throw new ApiError(
              HttpStatus.CONFLICT,
              'CODE_TAKEN',
              'You already have a code with that text.',
            );
          }
          throw error;
        });
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'promo_code.updated',
        targetType: 'promo_code',
        targetId: promoId,
        businessId,
        diff: { code: input.code, discountType: input.discountType, value: input.discountValue },
        requestId: meta.requestId,
      });
      const stats = await this.stats(trx, [promoId]);
      return this.view(updated, stats.get(promoId));
    });
  }

  async setStatus(
    businessId: string,
    userId: string,
    promoId: string,
    status: 'active' | 'paused' | 'ended',
    meta: RequestMeta,
  ) {
    return this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('promo_codes')
        .select(['status', 'admin_paused_reason'])
        .where('id', '=', promoId)
        .where('business_id', '=', businessId)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      if (row.status === 'ended' && status !== 'ended') {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'PROMO_ENDED',
          'An ended code cannot be restarted.',
        );
      }
      if (status === 'active' && row.admin_paused_reason) {
        throw new ApiError(
          HttpStatus.FORBIDDEN,
          'ADMIN_PAUSED',
          'JOIE paused this code. Contact support to resume it.',
        );
      }
      const updated = await trx
        .updateTable('promo_codes')
        .set({ status })
        .where('id', '=', promoId)
        .returning(PROMO_COLUMNS)
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: `promo_code.${status}`,
        targetType: 'promo_code',
        targetId: promoId,
        businessId,
        requestId: meta.requestId,
      });
      const stats = await this.stats(trx, [promoId]);
      return this.view(updated, stats.get(promoId));
    });
  }

  /**
   * Redemption history of one code (ADR-0043): who used it (masked), on which order or booking,
   * the discount and whether the use counts. Only the business's own code.
   */
  async redemptions(businessId: string, promoId: string) {
    const code = await this.db
      .selectFrom('promo_codes')
      .select('id')
      .where('id', '=', promoId)
      .where('business_id', '=', businessId)
      .executeTakeFirst();
    if (!code) throw notFound();
    const rows = await this.db
      .selectFrom('promo_redemptions as r')
      .innerJoin('users as u', 'u.id', 'r.user_id')
      .leftJoin('merchant_orders as mo', 'mo.id', 'r.merchant_order_id')
      .leftJoin('orders as o', 'o.id', 'mo.order_id')
      .leftJoin('bookings as b', 'b.id', 'r.booking_id')
      .select([
        'r.id',
        'r.merchant_order_id',
        'r.booking_id',
        'r.discount_fils',
        'r.created_at',
        'u.display_name',
        'u.email',
        'u.phone',
        'o.status as order_status',
        'mo.status as suborder_status',
        'b.status as booking_status',
      ])
      .where('r.promo_code_id', '=', promoId)
      .orderBy('r.created_at', 'desc')
      .limit(200)
      .execute();
    const USED_ORDER = ['paid', 'partially_refunded', 'refunded'];
    const USED_BOOKING = ['confirmed', 'checked_in', 'completed', 'no_show'];
    return {
      items: rows.map((r) => {
        const isOrder = r.merchant_order_id !== null;
        const released = isOrder
          ? ['failed', 'expired'].includes(r.order_status ?? '') || r.suborder_status === 'canceled'
          : ['expired', 'canceled'].includes(r.booking_status ?? '');
        const used = isOrder
          ? USED_ORDER.includes(r.order_status ?? '')
          : USED_BOOKING.includes(r.booking_status ?? '');
        const contact = r.email ?? r.phone;
        return {
          id: r.id,
          customer: r.display_name ?? (contact ? maskContact(contact) : 'Customer'),
          kind: isOrder ? ('order' as const) : ('booking' as const),
          referenceId: (r.merchant_order_id ?? r.booking_id) as string,
          discountFils: r.discount_fils,
          status: released
            ? ('released' as const)
            : used
              ? ('used' as const)
              : ('reserved' as const),
          createdAt: r.created_at.toISOString(),
        };
      }),
    };
  }

  // -------------------------------------------------------------------------------------------
  // Customer: checking and applying a code

  /**
   * Finds and checks a code for one business. Throws PromoRefusedError with the reason. With
   * `lock`, the code row is locked so the usage counts stay true until the caller commits.
   */
  async resolve(
    conn: Conn,
    input: {
      code: string;
      businessId: string;
      userId: string | null;
      mode: Mode;
      subtotalFils?: number;
      /** Product lines of this business in the cart, to apply product or category limits. */
      productLines?: readonly { productId: string; amountFils: number }[];
      /** The service being booked, to apply service or category limits. */
      serviceId?: string;
      lock?: boolean;
    },
  ): Promise<AppliedPromo> {
    const code = normalizePromoCode(input.code);
    let q = conn
      .selectFrom('promo_codes')
      .select(PROMO_COLUMNS)
      .where('business_id', '=', input.businessId)
      .where('code', '=', code)
      .where('status', '!=', 'ended')
      .orderBy('created_at', 'desc')
      .limit(1);
    if (input.lock) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw new PromoRefusedError('NOT_FOUND');
    const now = this.clock.now();
    const refusal = promoRefusal(
      {
        status: row.status,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        appliesTo: row.applies_to,
      },
      input.mode,
      now,
    );
    if (refusal) throw new PromoRefusedError(refusal);
    // ADR-0043: a code limited to some products, services or categories.
    let eligibleProductIds: string[] | null = null;
    let subtotal = input.subtotalFils;
    const limited =
      row.eligible_category_ids.length > 0 ||
      (input.mode === 'products'
        ? row.eligible_product_ids.length > 0
        : row.eligible_service_ids.length > 0);
    if (limited && input.mode === 'products' && input.productLines) {
      const ids = [...new Set(input.productLines.map((l) => l.productId))];
      const byCategory = row.eligible_category_ids.length
        ? await conn
            .selectFrom('products')
            .select('id')
            .where('id', 'in', ids.length ? ids : [NIL_ID])
            .where(
              sql<string>`coalesce(live_category_id, category_id)`,
              'in',
              row.eligible_category_ids,
            )
            .execute()
        : [];
      const ok = new Set([
        ...ids.filter((id) => row.eligible_product_ids.includes(id)),
        ...byCategory.map((p) => p.id),
      ]);
      eligibleProductIds = [...ok];
      if (eligibleProductIds.length === 0) throw new PromoRefusedError('NOT_ELIGIBLE');
      subtotal = input.productLines
        .filter((l) => ok.has(l.productId))
        .reduce((t, l) => t + l.amountFils, 0);
    }
    if (limited && input.mode === 'services' && input.serviceId) {
      const service = await conn
        .selectFrom('services')
        .select(['id', 'category_id'])
        .where('id', '=', input.serviceId)
        .executeTakeFirst();
      const ok =
        !!service &&
        (row.eligible_service_ids.includes(service.id) ||
          row.eligible_category_ids.includes(service.category_id));
      if (!ok) throw new PromoRefusedError('NOT_ELIGIBLE');
    }
    if (subtotal !== undefined && subtotal < row.min_subtotal_fils) {
      throw new PromoRefusedError('MIN_SUBTOTAL');
    }
    if (row.first_purchase_only && input.userId) {
      const earlier = await conn
        .selectFrom('merchant_orders as mo')
        .innerJoin('orders as o', 'o.id', 'mo.order_id')
        .select('mo.id')
        .where('mo.business_id', '=', row.business_id)
        .where('o.user_id', '=', input.userId)
        .where('o.status', 'in', ['paid', 'partially_refunded', 'refunded'])
        .union(
          conn
            .selectFrom('bookings')
            .select('id')
            .where('business_id', '=', row.business_id)
            .where('user_id', '=', input.userId)
            .where('status', 'in', ['confirmed', 'checked_in', 'completed', 'no_show']),
        )
        .limit(1)
        .executeTakeFirst();
      if (earlier) throw new PromoRefusedError('FIRST_PURCHASE_ONLY');
    }
    if (row.usage_limit !== null || input.userId) {
      const counts = await liveRedemptions(conn)
        .select([
          sql<string>`count(*)`.as('total'),
          sql<string>`count(*) FILTER (WHERE r.user_id = ${input.userId})`.as('mine'),
        ])
        .where('r.promo_code_id', '=', row.id)
        .executeTakeFirstOrThrow();
      if (row.usage_limit !== null && Number(counts.total) >= row.usage_limit) {
        throw new PromoRefusedError('USAGE_LIMIT');
      }
      if (input.userId && Number(counts.mine) >= row.per_customer_limit) {
        throw new PromoRefusedError('CUSTOMER_LIMIT');
      }
    }
    return {
      promoId: row.id,
      businessId: row.business_id,
      code: row.code,
      rule: { ...ruleOf(row), eligibleProductIds },
    };
  }

  /** GET /promo-codes/check: whether a code works, with the reason when it does not. */
  async check(
    userId: string | null,
    query: { code: string; businessId: string; mode: Mode; subtotalFils?: number | undefined },
  ) {
    const code = normalizePromoCode(query.code);
    try {
      const applied = await this.resolve(this.db, {
        code,
        businessId: query.businessId,
        userId,
        mode: query.mode,
        ...(query.subtotalFils !== undefined ? { subtotalFils: query.subtotalFils } : {}),
      });
      return {
        valid: true,
        code,
        reason: null,
        message: null,
        discountType: applied.rule.discountType,
        discountValue: applied.rule.discountValue,
        minSubtotalFils: applied.rule.minSubtotalFils,
        discountFils:
          query.subtotalFils !== undefined
            ? promoDiscountFils(applied.rule, query.subtotalFils)
            : null,
      };
    } catch (error) {
      if (!(error instanceof PromoRefusedError)) throw error;
      return {
        valid: false,
        code,
        reason: error.reason,
        message: PROMO_REFUSAL_MESSAGES[error.reason],
        discountType: null,
        discountValue: null,
        minSubtotalFils: null,
        discountFils: null,
      };
    }
  }

  /** Records a use with the order or booking, inside the caller's transaction. */
  async recordUse(
    trx: Transaction<Database>,
    use: {
      promoId: string;
      userId: string;
      discountFils: number;
      merchantOrderId?: string;
      bookingId?: string;
    },
  ) {
    if (use.discountFils <= 0) return;
    await trx
      .insertInto('promo_redemptions')
      .values({
        promo_code_id: use.promoId,
        user_id: use.userId,
        discount_fils: use.discountFils,
        merchant_order_id: use.merchantOrderId ?? null,
        booking_id: use.bookingId ?? null,
      })
      .execute();
  }

  // -------------------------------------------------------------------------------------------
  // Admin: moderation

  async adminList(query: { status: string; q?: string | undefined; limit: number }) {
    let q = this.db
      .selectFrom('promo_codes as p')
      .innerJoin('businesses as b', 'b.id', 'p.business_id')
      .leftJoin('storefronts as s', 's.business_id', 'b.id')
      .select(PROMO_COLUMNS.map((c) => `p.${c}` as const))
      .select(['b.display_name', 's.live_name']);
    if (query.status !== 'all') q = q.where('p.status', '=', query.status as 'active');
    if (query.q)
      q = q.where('p.code', 'like', `${normalizePromoCode(query.q).replace(/[%_\\]/g, '')}%`);
    const rows = await q.orderBy('p.created_at', 'desc').limit(query.limit).execute();
    const stats = await this.stats(
      this.db,
      rows.map((r) => r.id),
    );
    return {
      items: rows.map((r) => ({
        ...this.view(r, stats.get(r.id)),
        businessName: (r.live_name as { en: string; ar: string } | null) ?? {
          en: r.display_name,
          ar: r.display_name,
        },
      })),
      nextCursor: null,
    };
  }

  async adminPause(
    adminId: string,
    promoId: string,
    body: { paused: boolean; reason: string },
    meta: RequestMeta,
  ) {
    return this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('promo_codes')
        .select(['status', 'business_id'])
        .where('id', '=', promoId)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      if (row.status === 'ended') {
        throw new ApiError(HttpStatus.CONFLICT, 'PROMO_ENDED', 'This code has ended.');
      }
      const updated = await trx
        .updateTable('promo_codes')
        .set(
          body.paused
            ? { status: 'paused', admin_paused_reason: body.reason }
            : { status: 'active', admin_paused_reason: null },
        )
        .where('id', '=', promoId)
        .returning(PROMO_COLUMNS)
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: body.paused ? 'promo_code.admin_paused' : 'promo_code.admin_resumed',
        targetType: 'promo_code',
        targetId: promoId,
        businessId: row.business_id,
        reason: body.reason,
        requestId: meta.requestId,
      });
      return this.view(updated);
    });
  }

  // -------------------------------------------------------------------------------------------
  // Campaigns

  private async campaignStats(ids: string[]) {
    if (ids.length === 0)
      return new Map<string, { codes: number; businesses: number; uses: number; given: number }>();
    const codes = await this.db
      .selectFrom('promo_codes')
      .select([
        'campaign_id',
        sql<string>`count(*)`.as('codes'),
        sql<string>`count(DISTINCT business_id)`.as('businesses'),
      ])
      .where('campaign_id', 'in', ids)
      .where('status', '!=', 'ended')
      .groupBy('campaign_id')
      .execute();
    const uses = await liveRedemptions(this.db)
      .innerJoin('promo_codes as p', 'p.id', 'r.promo_code_id')
      .select([
        'p.campaign_id',
        sql<string>`count(*)`.as('uses'),
        sql<string>`coalesce(sum(r.discount_fils), 0)`.as('given'),
      ])
      .where('p.campaign_id', 'in', ids)
      .groupBy('p.campaign_id')
      .execute();
    const map = new Map<
      string,
      { codes: number; businesses: number; uses: number; given: number }
    >();
    for (const id of ids) map.set(id, { codes: 0, businesses: 0, uses: 0, given: 0 });
    for (const c of codes) {
      const m = map.get(c.campaign_id as string);
      if (m) Object.assign(m, { codes: Number(c.codes), businesses: Number(c.businesses) });
    }
    for (const u of uses) {
      const m = map.get(u.campaign_id as string);
      if (m) Object.assign(m, { uses: Number(u.uses), given: Number(u.given) });
    }
    return map;
  }

  private campaignView(
    row: {
      id: string;
      title: { en: string; ar: string };
      subtitle: { en: string; ar: string };
      mode: 'shop' | 'services' | 'both';
      emirate_codes: string[];
      starts_at: Date;
      ends_at: Date;
      status: 'draft' | 'active' | 'paused' | 'ended';
      created_at: Date;
    },
    s?: { codes: number; businesses: number; uses: number; given: number },
  ) {
    return {
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      mode: row.mode,
      emirateCodes: row.emirate_codes,
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      status: row.status,
      participatingCodes: s?.codes ?? 0,
      participatingBusinesses: s?.businesses ?? 0,
      redemptions: s?.uses ?? 0,
      discountGivenFils: s?.given ?? 0,
      createdAt: row.created_at.toISOString(),
    };
  }

  private readonly CAMPAIGN_COLUMNS = [
    'id',
    'title',
    'subtitle',
    'mode',
    'emirate_codes',
    'starts_at',
    'ends_at',
    'status',
    'created_at',
  ] as const;

  async campaigns() {
    const rows = await this.db
      .selectFrom('campaigns')
      .select(this.CAMPAIGN_COLUMNS)
      .orderBy('starts_at', 'desc')
      .execute();
    const stats = await this.campaignStats(rows.map((r) => r.id));
    return { items: rows.map((r) => this.campaignView(r, stats.get(r.id))) };
  }

  /** Campaigns a business can attach codes to: not ended, not over. */
  async openCampaigns() {
    const rows = await this.db
      .selectFrom('campaigns')
      .select(this.CAMPAIGN_COLUMNS)
      .where('status', 'in', ['draft', 'active'])
      .where('ends_at', '>', this.clock.now())
      .orderBy('starts_at')
      .execute();
    const stats = await this.campaignStats(rows.map((r) => r.id));
    return { items: rows.map((r) => this.campaignView(r, stats.get(r.id))) };
  }

  async createCampaign(adminId: string, input: CampaignInput, meta: RequestMeta) {
    return this.db.transaction().execute(async (trx) => {
      const row = await trx
        .insertInto('campaigns')
        .values({
          title: JSON.stringify(input.title),
          subtitle: JSON.stringify(input.subtitle),
          mode: input.mode,
          emirate_codes: input.emirateCodes,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
          created_by: adminId,
        })
        .returning(this.CAMPAIGN_COLUMNS)
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'campaign.created',
        targetType: 'campaign',
        targetId: row.id,
        diff: { mode: input.mode, startsAt: input.startsAt, endsAt: input.endsAt },
        requestId: meta.requestId,
      });
      return this.campaignView(row);
    });
  }

  async updateCampaign(adminId: string, id: string, input: CampaignInput, meta: RequestMeta) {
    return this.db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom('campaigns')
        .select('status')
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) throw notFound();
      if (current.status === 'ended') {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'CAMPAIGN_ENDED',
          'An ended campaign cannot change.',
        );
      }
      const row = await trx
        .updateTable('campaigns')
        .set({
          title: JSON.stringify(input.title),
          subtitle: JSON.stringify(input.subtitle),
          mode: input.mode,
          emirate_codes: input.emirateCodes,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
        })
        .where('id', '=', id)
        .returning(this.CAMPAIGN_COLUMNS)
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'campaign.updated',
        targetType: 'campaign',
        targetId: id,
        requestId: meta.requestId,
      });
      const stats = await this.campaignStats([id]);
      return this.campaignView(row, stats.get(id));
    });
  }

  async setCampaignStatus(
    adminId: string,
    id: string,
    body: { status: 'draft' | 'active' | 'paused' | 'ended'; reason: string },
    meta: RequestMeta,
  ) {
    return this.db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom('campaigns')
        .select('status')
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) throw notFound();
      if (current.status === 'ended' && body.status !== 'ended') {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'CAMPAIGN_ENDED',
          'An ended campaign cannot restart.',
        );
      }
      const row = await trx
        .updateTable('campaigns')
        .set({ status: body.status })
        .where('id', '=', id)
        .returning(this.CAMPAIGN_COLUMNS)
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: `campaign.${body.status}`,
        targetType: 'campaign',
        targetId: id,
        reason: body.reason,
        requestId: meta.requestId,
      });
      const stats = await this.campaignStats([id]);
      return this.campaignView(row, stats.get(id));
    });
  }

  /** Live campaigns for the customer home, with the participating businesses' usable codes. */
  async publicCampaigns(query: { mode: 'shop' | 'services'; emirate?: string | undefined }) {
    const now = this.clock.now();
    let q = this.db
      .selectFrom('campaigns')
      .select(this.CAMPAIGN_COLUMNS)
      .where('status', '=', 'active')
      .where('starts_at', '<=', now)
      .where('ends_at', '>', now)
      .where('mode', 'in', [query.mode, 'both']);
    if (query.emirate) {
      const emirate = query.emirate;
      q = q.where((eb) =>
        eb.or([
          eb(sql`cardinality(emirate_codes)`, '=', 0),
          eb(sql<boolean>`${emirate} = ANY(emirate_codes)`, '=', true),
        ]),
      );
    }
    const campaigns = await q.orderBy('ends_at').limit(5).execute();
    if (campaigns.length === 0) return { items: [] };
    const codes = await this.db
      .selectFrom('promo_codes as p')
      .innerJoin('businesses as b', 'b.id', 'p.business_id')
      .leftJoin('storefronts as s', 's.business_id', 'b.id')
      .select([
        'p.campaign_id',
        'p.business_id',
        'p.code',
        'p.applies_to',
        'p.discount_type',
        'p.discount_value',
        'p.min_subtotal_fils',
        'b.display_name',
        's.live_name',
      ])
      .where(
        'p.campaign_id',
        'in',
        campaigns.map((c) => c.id),
      )
      .where('p.status', '=', 'active')
      .where('p.starts_at', '<=', now)
      .where('p.ends_at', '>', now)
      .where('b.status', '=', 'approved')
      .where('p.applies_to', 'in', [query.mode === 'shop' ? 'products' : 'services', 'both'])
      .orderBy('p.created_at')
      .execute();
    return {
      items: campaigns.map((c) => ({
        id: c.id,
        title: c.title,
        subtitle: c.subtitle,
        mode: c.mode,
        endsAt: c.ends_at.toISOString(),
        offers: codes
          .filter((p) => p.campaign_id === c.id)
          .slice(0, 20)
          .map((p) => ({
            businessId: p.business_id,
            businessName: (p.live_name as { en: string; ar: string } | null) ?? {
              en: p.display_name,
              ar: p.display_name,
            },
            code: p.code,
            appliesTo: p.applies_to,
            discountType: p.discount_type,
            discountValue: p.discount_value,
            minSubtotalFils: p.min_subtotal_fils,
          })),
      })),
    };
  }
}
