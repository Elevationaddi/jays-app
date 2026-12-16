import { PlatformSettingsService } from '../platform/platform-settings.service.js';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type {
  AddonOptionView,
  BillingInvoiceView,
  BusinessBillingView,
  SubscriptionCheckoutView,
  SubscriptionView,
} from '@jays/contracts';
import type { Db } from '@jays/db';
import {
  annualCancellationRefund,
  changeKind,
  graceDay,
  graceNoticeDays,
  LIVE_AI_APPROVED,
  periodEnd,
  planFitProblems,
  plusDays,
  resolveEntitlements,
  SHOPPER_PLAN_KEY,
  SUBSCRIPTION_CUTOVER_APPROVED,
  unusedShare,
  upgradeCharge,
  type PlanFitProblem,
  type SubscriptionInterval,
} from '@jays/domain';
import { sql } from 'kysely';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';
import { setting } from '../finance/ledger.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/provider.js';
import { loadCatalog } from './catalog.service.js';
import {
  activeItems,
  addonPrice,
  type Actor,
  type AddonLine,
  type Conn,
  currentPeriodInvoice,
  endSubscription,
  type InvoiceRow,
  issueInvoice,
  lockSubscription,
  nextNumber,
  notFound,
  notify,
  openSubscription,
  planOnSale,
  planPrice,
  recordEvent,
  refundNumber,
  releaseDeferred,
  renewalAddonLines,
  rollToRenewal,
  assertAdReviewed,
  settleInvoice,
  type SubRow,
  SYSTEM,
  type Trx,
  vatFor,
  voidInvoice,
} from './subscription-lifecycle.js';

const conflict = (code: string, message: string) =>
  new ApiError(HttpStatus.CONFLICT, code, message);

/** Usage that plan limits apply to (M-10): team accounts and branches in use or invited. */
export async function businessUsage(conn: Conn, businessId: string) {
  const [team, invites, branches, modes] = await Promise.all([
    conn
      .selectFrom('memberships')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('business_id', '=', businessId)
      .where('status', 'in', ['invited', 'active'])
      .executeTakeFirstOrThrow(),
    conn
      .selectFrom('business_invitations')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('business_id', '=', businessId)
      .where('accepted_at', 'is', null)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`)
      .executeTakeFirstOrThrow(),
    conn
      .selectFrom('branches')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('business_id', '=', businessId)
      .where('status', '=', 'active')
      .executeTakeFirstOrThrow(),
    conn
      .selectFrom('business_modes')
      .select('mode')
      .where('business_id', '=', businessId)
      .where('status', '!=', 'rejected')
      .execute(),
  ]);
  return {
    teamAccounts: team.n + invites.n,
    branches: branches.n,
    modes: modes.map((m) => m.mode),
  };
}

/** The plan limits for team accounts and branches (null: unlimited). */
async function planLimits(conn: Conn, planKey: string) {
  const rows = await conn
    .selectFrom('billing_product_features')
    .select(['feature_key', 'limit_value'])
    .where('product_key', '=', planKey)
    .where('feature_key', 'in', ['limit.team_accounts', 'limit.branches'])
    .execute();
  const get = (k: string) => {
    const row = rows.find((r) => r.feature_key === k);
    return row ? row.limit_value : 0;
  };
  return { teamAccounts: get('limit.team_accounts'), branches: get('limit.branches') };
}

/**
 * Team accounts and branches that the subscription's add-ons add to the plan (extra team account,
 * extra branch). With `renewing`, the quantities that renew at the period end.
 */
export async function addonLimits(conn: Conn, subscriptionId: string | null, renewing = false) {
  const out = { teamAccounts: 0, branches: 0 };
  if (!subscriptionId) return out;
  const rows = await conn
    .selectFrom('subscription_items as i')
    .innerJoin('billing_product_features as f', 'f.product_key', 'i.product_key')
    .select(['f.feature_key', 'f.limit_value', 'i.quantity', 'i.next_quantity'])
    .where('i.subscription_id', '=', subscriptionId)
    .where('i.status', '=', 'active')
    .where('f.feature_key', 'in', ['limit.team_accounts', 'limit.branches'])
    .execute();
  for (const r of rows) {
    const units = renewing ? (r.next_quantity ?? r.quantity) : r.quantity;
    const add = (r.limit_value ?? 0) * units;
    if (r.feature_key === 'limit.team_accounts') out.teamAccounts += add;
    else out.branches += add;
  }
  return out;
}

/** Extra team accounts and branches that add-on lines grant (bought at checkout). */
async function limitsOf(conn: Conn, lines: readonly AddonLine[]) {
  const out = { teamAccounts: 0, branches: 0 };
  if (lines.length === 0) return out;
  const rows = await conn
    .selectFrom('billing_product_features')
    .select(['product_key', 'feature_key', 'limit_value'])
    .where(
      'product_key',
      'in',
      lines.map((l) => l.productKey),
    )
    .where('feature_key', 'in', ['limit.team_accounts', 'limit.branches'])
    .execute();
  for (const r of rows) {
    const units = lines.find((l) => l.productKey === r.product_key)?.quantity ?? 0;
    const add = (r.limit_value ?? 0) * units;
    if (r.feature_key === 'limit.team_accounts') out.teamAccounts += add;
    else out.branches += add;
  }
  return out;
}

const plus = (limit: number | null, add: number) => (limit === null ? null : limit + add);

async function fitProblems(
  conn: Conn,
  businessId: string,
  planKey: string,
  modes: string[],
  subscriptionId: string | null = null,
  bought: { teamAccounts: number; branches: number } = { teamAccounts: 0, branches: 0 },
) {
  const [usage, plan, extra] = await Promise.all([
    businessUsage(conn, businessId),
    planLimits(conn, planKey),
    addonLimits(conn, subscriptionId, true),
  ]);
  const limits = {
    teamAccounts: plus(plan.teamAccounts, extra.teamAccounts + bought.teamAccounts),
    branches: plus(plan.branches, extra.branches + bought.branches),
  };
  return planFitProblems({
    planModes: modes,
    businessModes: usage.modes,
    teamAccounts: limits.teamAccounts,
    branches: limits.branches,
    activeTeamAccounts: usage.teamAccounts,
    activeBranches: usage.branches,
  });
}

/**
 * Plan limits on team accounts and branches (M-10), for businesses with a subscription. A
 * business without one (legacy commission, or set up by an admin) is not limited here.
 */
export async function assertPlanLimit(
  conn: Conn,
  businessId: string,
  feature: 'limit.team_accounts' | 'limit.branches',
  adding = 1,
) {
  const sub = await openSubscription(conn, businessId);
  if (!sub || sub.status === 'pending') return;
  const [plan, extra] = await Promise.all([
    planLimits(conn, sub.plan_key),
    addonLimits(conn, sub.id),
  ]);
  const limit =
    feature === 'limit.team_accounts'
      ? plus(plan.teamAccounts, extra.teamAccounts)
      : plus(plan.branches, extra.branches);
  if (limit === null) return;
  const usage = await businessUsage(conn, businessId);
  const used = feature === 'limit.team_accounts' ? usage.teamAccounts : usage.branches;
  if (used + adding > limit) {
    throw new ApiError(
      HttpStatus.PAYMENT_REQUIRED,
      'FEATURE_LIMIT_REACHED',
      feature === 'limit.team_accounts'
        ? `The plan includes ${limit} team accounts. Change plan to add more.`
        : `The plan includes ${limit} branches. Change plan to add more.`,
    );
  }
}

function doesNotFit(problems: PlanFitProblem[]) {
  return new ApiError(
    HttpStatus.CONFLICT,
    'PLAN_DOES_NOT_FIT',
    'This plan does not cover what the business uses today. Remove team members or branches, or choose a plan that covers every mode you run.',
    { planKey: problems },
  );
}

/**
 * Business subscriptions (ADR-0049 section 4; M-01 option B, M-08, M-09, M-10): checkout,
 * activation, renewal, upgrades and downgrades, cancellation and refunds, grace and suspension,
 * and the admin console's view. Payments are simulated on staging; production refuses checkout
 * until the founder approves the cutover.
 */
@Injectable()
export class SubscriptionsService {
  private readonly log = new Logger(SubscriptionsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(PlatformSettingsService) private readonly settings: PlatformSettingsService,
  ) {}

  private checkoutAvailable() {
    return this.env.APP_ENV !== 'production' || SUBSCRIPTION_CUTOVER_APPROVED;
  }

  private refuseInProduction() {
    if (!this.checkoutAvailable()) {
      throw conflict(
        'CUTOVER_NOT_APPROVED',
        'Subscriptions are not available in production until the founder approves the switch from commission.',
      );
    }
  }

  // Views -------------------------------------------------------------------------------------

  private async planNames(conn: Conn, keys: string[]) {
    if (keys.length === 0) return new Map<string, { en: string; ar: string }>();
    const rows = await conn
      .selectFrom('billing_products')
      .select(['key', 'name_en', 'name_ar'])
      .where('key', 'in', [...new Set(keys)])
      .execute();
    return new Map(rows.map((r) => [r.key, { en: r.name_en, ar: r.name_ar }]));
  }

  async subscriptionView(conn: Conn, sub: SubRow): Promise<SubscriptionView> {
    const names = await this.planNames(
      conn,
      [sub.plan_key, sub.next_plan_key].filter((k): k is string => !!k),
    );
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    return {
      id: sub.id,
      planKey: sub.plan_key,
      planName: names.get(sub.plan_key) ?? { en: sub.plan_key, ar: sub.plan_key },
      interval: sub.billing_interval,
      status: sub.status,
      currentPeriodStart: iso(sub.current_period_start),
      currentPeriodEnd: iso(sub.current_period_end),
      cancelAtPeriodEnd: sub.cancel_at_period_end,
      nextChange:
        sub.next_plan_key && sub.next_interval
          ? {
              planKey: sub.next_plan_key,
              planName: names.get(sub.next_plan_key) ?? {
                en: sub.next_plan_key,
                ar: sub.next_plan_key,
              },
              interval: sub.next_interval,
            }
          : null,
      pastDueSince: iso(sub.past_due_since),
      graceEndsAt: iso(sub.grace_ends_at),
      foundingOffer: sub.founding_offer,
      startedAt: iso(sub.started_at),
      endedAt: iso(sub.ended_at),
    };
  }

  async invoiceViews(conn: Conn, invoices: InvoiceRow[]): Promise<BillingInvoiceView[]> {
    if (invoices.length === 0) return [];
    const ids = invoices.map((i) => i.id);
    const [lines, pending, names] = await Promise.all([
      conn
        .selectFrom('billing_invoice_lines')
        .selectAll()
        .where('invoice_id', 'in', ids)
        .orderBy('line_no')
        .execute(),
      conn
        .selectFrom('billing_bank_transfers')
        .select('invoice_id')
        .where('invoice_id', 'in', ids)
        .where('status', '=', 'pending_approval')
        .execute(),
      this.planNames(
        conn,
        invoices.map((i) => i.plan_key),
      ),
    ]);
    const pendingIds = new Set(pending.map((p) => p.invoice_id));
    return invoices.map((i) => ({
      id: i.id,
      number: i.number,
      kind: i.kind,
      status: i.status,
      planKey: i.plan_key,
      planName: names.get(i.plan_key) ?? { en: i.plan_key, ar: i.plan_key },
      interval: i.billing_interval,
      periodStart: i.period_start.toISOString(),
      periodEnd: i.period_end.toISOString(),
      subtotalFils: i.subtotal_fils,
      creditFils: i.credit_fils,
      netFils: i.net_fils,
      vatBps: i.vat_bps,
      vatFils: i.vat_fils,
      totalFils: i.total_fils,
      refundedFils: i.refunded_fils,
      currency: i.currency.trim(),
      draft: i.draft,
      dueAt: i.due_at.toISOString(),
      issuedAt: i.issued_at.toISOString(),
      paidAt: i.paid_at ? i.paid_at.toISOString() : null,
      paidVia: i.paid_via,
      voidedAt: i.voided_at ? i.voided_at.toISOString() : null,
      lines: lines
        .filter((l) => l.invoice_id === i.id)
        .map((l) => ({
          kind: l.kind,
          productKey: l.product_key,
          description: { en: l.description_en, ar: l.description_ar },
          quantity: l.quantity,
          amountFils: l.amount_fils,
        })),
      bankTransferPending: pendingIds.has(i.id),
    }));
  }

  /** The founding-business offer (M-09): approved pilot businesses that never subscribed. */
  private async foundingOfferEligible(conn: Conn, businessId: string) {
    const [pilot, before] = await Promise.all([
      conn
        .selectFrom('pilot_promotions')
        .select('id')
        .where('business_id', '=', businessId)
        .where('cancelled_at', 'is', null)
        .executeTakeFirst(),
      conn
        .selectFrom('business_subscriptions')
        .select('id')
        .where('business_id', '=', businessId)
        .where('started_at', 'is not', null)
        .executeTakeFirst(),
    ]);
    return !!pilot && !before;
  }

  /** Entitlements from the business's subscription; null when it has none (legacy). */
  async entitlements(conn: Conn, businessId: string) {
    const sub = await openSubscription(conn, businessId);
    if (!sub) return null;
    const catalog = await loadCatalog(this.db);
    const entitled = sub.status === 'active' || sub.status === 'past_due';
    const items = entitled ? await activeItems(conn, sub.id) : [];
    return {
      sub,
      entitled,
      features: resolveEntitlements({
        products: catalog.products,
        features: catalog.features,
        sources: entitled
          ? [
              { productKey: sub.plan_key, quantity: 1 },
              ...items.map((i) => ({ productKey: i.product_key, quantity: i.quantity })),
            ]
          : [],
        liveAiApproved: LIVE_AI_APPROVED,
      }),
      catalog,
    };
  }

  async billing(businessId: string): Promise<BusinessBillingView> {
    const now = this.clock.now();
    const [sub, usage, pricing, plans, eligible, offerDays] = await Promise.all([
      this.db
        .selectFrom('business_subscriptions')
        .selectAll()
        .where('business_id', '=', businessId)
        .orderBy('created_at', 'desc')
        .limit(1)
        .executeTakeFirst(),
      businessUsage(this.db, businessId),
      this.db
        .selectFrom('business_pricing_models')
        .select('model')
        .where('business_id', '=', businessId)
        .where('effective_at', '<=', now)
        .orderBy('effective_at', 'desc')
        .limit(1)
        .executeTakeFirst(),
      this.db
        .selectFrom('billing_products')
        .select(['key', 'name_en', 'name_ar', 'modes', 'status'])
        .where('kind', '=', 'plan')
        .where('audience', '=', 'business')
        .where('status', 'in', ['live', 'coming_soon'])
        .orderBy('sort_order')
        .execute(),
      this.foundingOfferEligible(this.db, businessId),
      setting(this.db, 'founding_offer_days', now),
    ]);
    const open = sub
      ? await this.db
          .selectFrom('billing_invoices')
          .selectAll()
          .where('subscription_id', '=', sub.id)
          .where('kind', '!=', 'ad')
          .where('status', '=', 'open')
          .executeTakeFirst()
      : undefined;
    const ent = await this.entitlements(this.db, businessId);
    const live = sub && !['canceled', 'expired'].includes(sub.status) ? sub : null;
    const extra = await addonLimits(this.db, live?.id ?? null, true);
    const options = await Promise.all(
      plans.map(async (p) => {
        const [month, year, limits] = await Promise.all([
          planPrice(this.db, p.key, 'month', now),
          planPrice(this.db, p.key, 'year', now),
          planLimits(this.db, p.key),
        ]);
        // A coming-soon plan (Enterprise) is shown without a price and cannot be bought.
        const soon = p.status !== 'live';
        return {
          planKey: p.key,
          name: { en: p.name_en, ar: p.name_ar },
          modes: p.modes as ('shop' | 'services')[],
          comingSoon: soon,
          monthFils: soon ? null : (month?.amountFils ?? null),
          yearFils: soon ? null : (year?.amountFils ?? null),
          teamAccounts: limits.teamAccounts,
          branches: limits.branches,
          problems: planFitProblems({
            planModes: p.modes,
            businessModes: usage.modes,
            teamAccounts: plus(limits.teamAccounts, extra.teamAccounts),
            branches: plus(limits.branches, extra.branches),
            activeTeamAccounts: usage.teamAccounts,
            activeBranches: usage.branches,
          }),
        };
      }),
    );
    return {
      subscription: sub ? await this.subscriptionView(this.db, sub) : null,
      openInvoice: open ? ((await this.invoiceViews(this.db, [open]))[0] ?? null) : null,
      pricingModel: pricing?.model ?? 'legacy_commission',
      entitlements: ent
        ? [...ent.features.values()].map((e) => {
            const f = ent.catalog.features.get(e.feature);
            return {
              feature: e.feature,
              name: f?.name ?? { en: e.feature, ar: e.feature },
              limit: e.limit,
              limitPeriod: e.limitPeriod,
            };
          })
        : [],
      usage: { teamAccounts: usage.teamAccounts, branches: usage.branches },
      plans: options,
      addons: await this.addonOptions(live, ent),
      addonsAvailable:
        !!live &&
        live.status === 'active' &&
        live.billing_interval === 'month' &&
        live.next_interval !== 'year',
      foundingOfferEligible: eligible,
      foundingOfferDays: offerDays,
      checkoutAvailable: this.checkoutAvailable(),
    };
  }

  /** Live add-ons for the plan's modes, with what the business holds of each. */
  private async addonOptions(
    sub: SubRow | null,
    ent: Awaited<ReturnType<SubscriptionsService['entitlements']>>,
  ) {
    const now = this.clock.now();
    const catalog = ent?.catalog ?? (await loadCatalog(this.db));
    const planModes = sub ? (catalog.products.get(sub.plan_key)?.modes ?? []) : [];
    const items = sub ? await activeItems(this.db, sub.id) : [];
    const out: AddonOptionView[] = [];
    for (const product of catalog.products.values()) {
      if (product.kind !== 'addon' || product.audience !== 'business') continue;
      if (product.group === 'advertising') continue;
      const held = items.find((i) => i.product_key === product.key);
      if (product.status !== 'live' && !held) continue;
      if (product.modes.length > 0 && !product.modes.some((m) => planModes.includes(m)) && !held) {
        continue;
      }
      const price = await addonPrice(this.db, product.key, now);
      if (!price) continue;
      const stackable = product.grants.some(
        (g) => catalog.features.get(g.feature)?.kind === 'quantity',
      );
      const included =
        !stackable &&
        product.grants.length > 0 &&
        product.grants.every((g) => ent?.features.has(g.feature) ?? false) &&
        !held;
      out.push({
        productKey: product.key,
        name: product.name,
        group: product.group,
        unitFils: price.unitFils,
        unit: price.unit,
        stackable,
        quantity: held?.quantity ?? 0,
        nextQuantity: held ? (held.next_quantity ?? held.quantity) : 0,
        included,
      });
    }
    return out;
  }

  async invoices(businessId: string): Promise<BillingInvoiceView[]> {
    const rows = await this.db
      .selectFrom('billing_invoices')
      .selectAll()
      .where('business_id', '=', businessId)
      .orderBy('issued_at', 'desc')
      .limit(200)
      .execute();
    return this.invoiceViews(this.db, rows);
  }

  async history(businessId: string) {
    return this.events(this.db, { businessId });
  }

  async events(conn: Conn, where: { businessId?: string; subscriptionId?: string }) {
    let q = conn
      .selectFrom('subscription_events as e')
      .leftJoin('billing_invoices as i', 'i.id', 'e.invoice_id')
      .leftJoin('admin_accounts as a', 'a.id', 'e.actor_id')
      .leftJoin('users as u', 'u.id', 'e.actor_id')
      .leftJoin('billing_products as p', 'p.key', 'e.product_key')
      .select([
        'e.product_key',
        'e.quantity',
        'p.name_en as product_en',
        'p.name_ar as product_ar',
        'e.id',
        'e.kind',
        'e.from_status',
        'e.to_status',
        'e.plan_key',
        'e.billing_interval',
        'i.number as invoice_number',
        'e.actor_type',
        'a.display_name as admin_name',
        'u.display_name as user_name',
        'e.reason',
        'e.occurred_at',
      ])
      .orderBy('e.occurred_at', 'desc')
      .orderBy('e.created_at', 'desc')
      .limit(500);
    if (where.businessId) q = q.where('e.business_id', '=', where.businessId);
    if (where.subscriptionId) q = q.where('e.subscription_id', '=', where.subscriptionId);
    const rows = await q.execute();
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      fromStatus: r.from_status,
      toStatus: r.to_status,
      planKey: r.plan_key,
      interval: r.billing_interval,
      invoiceNumber: r.invoice_number,
      productKey: r.product_key,
      productName: r.product_en && r.product_ar ? { en: r.product_en, ar: r.product_ar } : null,
      quantity: r.quantity,
      actorType: r.actor_type,
      actorName:
        r.actor_type === 'admin'
          ? (r.admin_name ?? null)
          : r.actor_type === 'business_user'
            ? (r.user_name ?? null)
            : null,
      reason: r.reason,
      occurredAt: r.occurred_at.toISOString(),
    }));
  }

  // Business actions --------------------------------------------------------------------------

  private async lockBusiness(trx: Trx, businessId: string) {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${businessId}`}))`.execute(trx);
  }

  /**
   * Chooses a plan: creates a pending subscription and its first invoice. A pending checkout is
   * replaced. The founding-business offer makes the first period free (M-09), so it activates at
   * once; otherwise the business pays the invoice (simulated) and it activates by webhook.
   */
  async subscribe(
    userId: string,
    businessId: string,
    input: {
      planKey: string;
      interval: SubscriptionInterval;
      addons?: { productKey: string; quantity: number }[];
    },
    meta: RequestMeta,
  ): Promise<SubscriptionCheckoutView> {
    this.refuseInProduction();
    const now = this.clock.now();
    const actor: Actor = { type: 'business_user', id: userId };
    const result = await this.db.transaction().execute(async (trx) => {
      await this.lockBusiness(trx, businessId);
      const business = await trx
        .selectFrom('businesses')
        .select('status')
        .where('id', '=', businessId)
        .executeTakeFirstOrThrow();
      if (business.status !== 'approved') {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'BUSINESS_NOT_APPROVED',
          'A plan can be chosen once the business is approved.',
        );
      }
      // The Personal Shopper plan is not in the catalogue's sale list: it is sold only to an
      // approved shopper while the personal_shopper switch is on (staging until launch).
      const shopperPlan = input.planKey === SHOPPER_PLAN_KEY;
      const price = shopperPlan
        ? await this.shopperPlanPrice(trx, businessId, input.interval, now)
        : await this.purchasablePrice(trx, input.planKey, input.interval, now);
      const addons = shopperPlan ? [] : await this.checkoutAddons(trx, input, price.modes, now);
      const problems = shopperPlan
        ? []
        : await fitProblems(
            trx,
            businessId,
            input.planKey,
            price.modes,
            null,
            await limitsOf(trx, addons),
          );
      if (problems.length > 0) throw doesNotFit(problems);
      const existing = await openSubscription(trx, businessId);
      if (existing && existing.status !== 'pending') {
        throw conflict(
          'SUBSCRIPTION_EXISTS',
          'The business already has a plan. Change or cancel it instead.',
        );
      }
      if (existing) {
        const locked = await lockSubscription(trx, existing.id);
        await endSubscription(trx, locked, 'expired', 'Replaced by a new checkout', actor, now);
      }
      const founding = await this.foundingOfferEligible(trx, businessId);
      const sub = await trx
        .insertInto('business_subscriptions')
        .values({
          business_id: businessId,
          plan_key: input.planKey,
          billing_interval: input.interval,
          founding_offer: founding,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      const offerDays = await setting(trx, 'founding_offer_days', now);
      const end =
        founding && offerDays > 0 ? plusDays(now, offerDays) : periodEnd(now, input.interval);
      const invoice = await issueInvoice(trx, {
        sub,
        kind: 'initial',
        price,
        periodStart: now,
        periodEnd: end,
        foundingOffer: founding && offerDays > 0,
        addons,
        dueAt: now,
        at: now,
      });
      await recordEvent(trx, sub, 'checkout_started', {
        at: now,
        actor,
        to: 'pending',
        planKey: input.planKey,
        interval: input.interval,
        invoiceId: invoice.id,
      });
      if (invoice.total_fils === 0) await settleInvoice(trx, invoice.id, 'none', actor, now);
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'billing.subscription_checkout',
        targetType: 'business_subscription',
        targetId: sub.id,
        businessId,
        diff: { planKey: input.planKey, interval: input.interval, foundingOffer: founding },
        requestId: meta.requestId,
      });
      return { subId: sub.id, invoiceId: invoice.id };
    });
    return this.checkoutView(businessId, result.subId, result.invoiceId);
  }

  /** Add-on lines bought with a first plan: live, for the plan's modes, monthly plans only. */
  private async checkoutAddons(
    conn: Conn,
    input: { interval: SubscriptionInterval; addons?: { productKey: string; quantity: number }[] },
    planModes: string[],
    at: Date,
  ): Promise<AddonLine[]> {
    const wanted = input.addons ?? [];
    if (wanted.length === 0) return [];
    if (input.interval !== 'month') {
      throw conflict(
        'ADDONS_MONTHLY_ONLY',
        'Add-ons are billed monthly and can be added to monthly plans only.',
      );
    }
    if (new Set(wanted.map((a) => a.productKey)).size !== wanted.length) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'VALIDATION_FAILED',
        'List each add-on once.',
      );
    }
    const lines: AddonLine[] = [];
    for (const a of wanted) {
      const price = await addonPrice(conn, a.productKey, at);
      if (!price || price.status !== 'live') {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'ADDON_NOT_AVAILABLE',
          'This add-on is not on sale.',
        );
      }
      if (price.modes.length > 0 && !price.modes.some((m) => planModes.includes(m))) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'ADDON_NOT_FOR_PLAN',
          'This add-on is for a mode the plan does not cover.',
        );
      }
      lines.push({
        productKey: a.productKey,
        name: price.name,
        quantity: a.quantity,
        amountFils: price.unitFils * a.quantity,
      });
    }
    return lines;
  }

  /** The Personal Shopper plan's price, for an approved shopper while the switch is on. */
  private async shopperPlanPrice(
    conn: Conn,
    businessId: string,
    interval: SubscriptionInterval,
    at: Date,
  ) {
    await this.settings.assertEnabled('personal_shopper');
    const profile = await conn
      .selectFrom('shopper_profiles')
      .select('status')
      .where('business_id', '=', businessId)
      .executeTakeFirst();
    if (profile?.status !== 'approved') {
      throw new ApiError(
        HttpStatus.FORBIDDEN,
        'SHOPPER_NOT_APPROVED',
        'The Personal Shopper plan is for approved shoppers.',
      );
    }
    const price = await planPrice(conn, SHOPPER_PLAN_KEY, interval, at);
    if (!price) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'PLAN_NOT_AVAILABLE',
        'This plan cannot be bought for that billing interval.',
      );
    }
    return price;
  }

  private async purchasablePrice(
    conn: Conn,
    planKey: string,
    interval: SubscriptionInterval,
    at: Date,
  ) {
    const price = (await planOnSale(conn, planKey))
      ? await planPrice(conn, planKey, interval, at)
      : null;
    if (!price) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'PLAN_NOT_AVAILABLE',
        'This plan cannot be bought for that billing interval.',
      );
    }
    return price;
  }

  private async checkoutView(
    businessId: string,
    subId: string,
    invoiceId: string,
  ): Promise<SubscriptionCheckoutView> {
    const [sub, inv] = await Promise.all([
      this.db
        .selectFrom('business_subscriptions')
        .selectAll()
        .where('id', '=', subId)
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('billing_invoices')
        .selectAll()
        .where('id', '=', invoiceId)
        .executeTakeFirstOrThrow(),
    ]);
    const payment = inv.status === 'open' ? await this.payInvoice(businessId, inv.id) : null;
    const fresh = await this.db
      .selectFrom('billing_invoices')
      .selectAll()
      .where('id', '=', invoiceId)
      .executeTakeFirstOrThrow();
    return {
      subscription: await this.subscriptionView(this.db, sub),
      invoice: (await this.invoiceViews(this.db, [fresh]))[0]!,
      payment,
    };
  }

  /**
   * A payment for an open invoice through the simulated payment system. Safe to retry: the same
   * attempt returns the same payment; after a failed attempt a new one is created.
   */
  async payInvoice(businessId: string, invoiceId: string) {
    this.refuseInProduction();
    const inv = await this.db
      .selectFrom('billing_invoices')
      .selectAll()
      .where('id', '=', invoiceId)
      .where('business_id', '=', businessId)
      .executeTakeFirst();
    if (!inv) throw notFound();
    if (inv.status !== 'open') throw conflict('INVOICE_NOT_OPEN', 'This invoice is not open.');
    if (inv.total_fils === 0) throw conflict('NOTHING_TO_PAY', 'This invoice has nothing to pay.');
    await assertAdReviewed(this.db, inv.id);
    const pendingTransfer = await this.db
      .selectFrom('billing_bank_transfers')
      .select('id')
      .where('invoice_id', '=', inv.id)
      .where('status', '=', 'pending_approval')
      .executeTakeFirst();
    if (pendingTransfer) {
      throw conflict(
        'BANK_TRANSFER_PENDING',
        'A bank transfer for this invoice is waiting for approval.',
      );
    }
    const attempts = await this.db
      .selectFrom('subscription_events')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('invoice_id', '=', inv.id)
      .where('kind', '=', 'payment_failed')
      .executeTakeFirstOrThrow();
    let intent;
    try {
      intent = await this.provider.createIntent({
        amountFils: inv.total_fils,
        currency: 'AED',
        idempotencyKey: `billing-invoice-${inv.id}-${attempts.n}`,
        metadata: { billingInvoiceId: inv.id },
      });
    } catch (error) {
      this.log.warn({ err: error, invoiceId }, 'billing payment intent creation failed');
      throw new ApiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'PAYMENT_PROVIDER_UNAVAILABLE',
        'Payment is unavailable right now. Try again in a moment.',
      );
    }
    await this.db
      .updateTable('billing_invoices')
      .set({ provider: this.provider.name, provider_intent_id: intent.intentId })
      .where('id', '=', inv.id)
      .where('status', '=', 'open')
      .where((eb) =>
        eb.or([
          eb('provider_intent_id', 'is', null),
          eb('provider_intent_id', '=', intent.intentId),
        ]),
      )
      .execute();
    return {
      intentId: intent.intentId,
      clientSecret: intent.clientSecret,
      amountFils: inv.total_fils,
    };
  }

  private async activeSubscription(trx: Trx, businessId: string) {
    const open = await openSubscription(trx, businessId);
    if (!open) throw notFound();
    return lockSubscription(trx, open.id);
  }

  /**
   * M-08: an upgrade starts at once when its invoice (less the unused part of the current period)
   * is paid; a downgrade or a move to monthly waits for the period end. Choosing the current
   * plan again cancels a scheduled change.
   */
  async changePlan(
    userId: string,
    businessId: string,
    input: { planKey: string; interval: SubscriptionInterval },
    meta: RequestMeta,
  ): Promise<
    SubscriptionCheckoutView | { subscription: SubscriptionView; invoice: null; payment: null }
  > {
    this.refuseInProduction();
    const now = this.clock.now();
    const actor: Actor = { type: 'business_user', id: userId };
    const outcome = await this.db.transaction().execute(async (trx) => {
      await this.lockBusiness(trx, businessId);
      const sub = await this.activeSubscription(trx, businessId);
      if (sub.status !== 'active' || !sub.current_period_start || !sub.current_period_end) {
        throw conflict(
          'SUBSCRIPTION_NOT_ACTIVE',
          'The plan can be changed while the subscription is active and paid up.',
        );
      }
      const current = await planPrice(trx, sub.plan_key, sub.billing_interval, now);
      const next = await this.purchasablePrice(trx, input.planKey, input.interval, now);
      const kind = changeKind(
        {
          planKey: sub.plan_key,
          interval: sub.billing_interval,
          amountFils: current?.amountFils ?? sub.period_paid_fils,
        },
        { planKey: next.planKey, interval: next.interval, amountFils: next.amountFils },
      );
      const open = await trx
        .selectFrom('billing_invoices')
        .selectAll()
        .where('subscription_id', '=', sub.id)
        .where('kind', '!=', 'ad')
        .where('status', '=', 'open')
        .executeTakeFirst();
      if (kind === 'same') {
        if (!sub.next_plan_key) throw conflict('NO_CHANGE', 'This is already the current plan.');
        await trx
          .updateTable('business_subscriptions')
          .set({ next_plan_key: null, next_interval: null })
          .where('id', '=', sub.id)
          .execute();
        if (open?.kind === 'renewal') {
          await voidInvoice(trx, open, 'Scheduled change canceled; reissued', actor, now);
        }
        await recordEvent(trx, sub, 'change_canceled', {
          at: now,
          actor,
          from: sub.status,
          to: sub.status,
          planKey: sub.plan_key,
          interval: sub.billing_interval,
        });
        return { subId: sub.id, invoiceId: null };
      }
      if (next.interval === 'year' && (await activeItems(trx, sub.id)).length > 0) {
        throw conflict(
          'ADDONS_MONTHLY_ONLY',
          'Add-ons are billed monthly. Remove them before moving to an annual plan.',
        );
      }
      const problems = await fitProblems(trx, businessId, next.planKey, next.modes, sub.id);
      if (problems.length > 0) throw doesNotFit(problems);
      if (open) await voidInvoice(trx, open, 'Superseded by a plan change', actor, now);
      if (kind === 'downgrade') {
        await trx
          .updateTable('business_subscriptions')
          .set({ next_plan_key: next.planKey, next_interval: next.interval })
          .where('id', '=', sub.id)
          .execute();
        await recordEvent(trx, sub, 'change_scheduled', {
          at: now,
          actor,
          from: sub.status,
          to: sub.status,
          planKey: next.planKey,
          interval: next.interval,
        });
        await this.auditChange(trx, userId, businessId, sub.id, kind, next, meta);
        return { subId: sub.id, invoiceId: null };
      }
      const charge = upgradeCharge({
        newAmountFils: next.amountFils,
        paidForPeriodFils: sub.period_paid_fils,
        periodStart: sub.current_period_start,
        periodEnd: sub.current_period_end,
        at: now,
      });
      const invoice = await issueInvoice(trx, {
        sub,
        kind: 'upgrade',
        price: next,
        periodStart: now,
        periodEnd: periodEnd(now, next.interval),
        creditFils: charge.creditFils,
        dueAt: now,
        at: now,
      });
      await recordEvent(trx, sub, 'upgrade_started', {
        at: now,
        actor,
        from: sub.status,
        to: sub.status,
        planKey: next.planKey,
        interval: next.interval,
        invoiceId: invoice.id,
      });
      if (invoice.total_fils === 0) await settleInvoice(trx, invoice.id, 'none', actor, now);
      await this.auditChange(trx, userId, businessId, sub.id, kind, next, meta);
      return { subId: sub.id, invoiceId: invoice.id };
    });
    if (outcome.invoiceId) return this.checkoutView(businessId, outcome.subId, outcome.invoiceId);
    const sub = await this.db
      .selectFrom('business_subscriptions')
      .selectAll()
      .where('id', '=', outcome.subId)
      .executeTakeFirstOrThrow();
    return {
      subscription: await this.subscriptionView(this.db, sub),
      invoice: null,
      payment: null,
    };
  }

  private async auditChange(
    trx: Trx,
    userId: string,
    businessId: string,
    subId: string,
    kind: string,
    next: { planKey: string; interval: string },
    meta: RequestMeta,
  ) {
    await writeAudit(trx, {
      actorType: 'user',
      actorId: userId,
      action: 'billing.subscription_change',
      targetType: 'business_subscription',
      targetId: subId,
      businessId,
      diff: { kind, planKey: next.planKey, interval: next.interval },
      requestId: meta.requestId,
    });
  }

  /**
   * Cancels: at the end of the paid period (M-08), except an annual plan inside the refund
   * window, which ends now with the unused part refunded, and a subscription that is past due or
   * suspended, which ends now. A pending checkout simply expires.
   */
  async cancel(
    actor: Actor,
    businessId: string,
    reason: string | null,
    meta: RequestMeta,
    immediately = false,
  ) {
    const now = this.clock.now();
    const done = await this.db.transaction().execute(async (trx) => {
      await this.lockBusiness(trx, businessId);
      const sub = await this.activeSubscription(trx, businessId);
      let refundId: string | null = null;
      if (sub.status === 'pending') {
        await endSubscription(trx, sub, 'expired', reason ?? 'Checkout canceled', actor, now);
      } else if (sub.status === 'past_due' || sub.status === 'suspended') {
        await endSubscription(trx, sub, 'canceled', reason, actor, now);
      } else {
        refundId = await this.refundIfInWindow(trx, sub, reason, now);
        if (refundId || immediately) {
          await endSubscription(trx, sub, 'canceled', reason, actor, now);
        } else {
          if (sub.cancel_at_period_end) {
            throw conflict('ALREADY_CANCELED', 'The plan already ends at the period end.');
          }
          await trx
            .updateTable('business_subscriptions')
            .set({ cancel_at_period_end: true, next_plan_key: null, next_interval: null })
            .where('id', '=', sub.id)
            .execute();
          const open = await trx
            .selectFrom('billing_invoices')
            .select(['id', 'subscription_id', 'status', 'kind'])
            .where('subscription_id', '=', sub.id)
            .where('kind', '!=', 'ad')
            .where('status', '=', 'open')
            .executeTakeFirst();
          if (open) await voidInvoice(trx, open, 'Subscription canceled', actor, now);
          await recordEvent(trx, sub, 'cancel_scheduled', {
            at: now,
            actor,
            from: sub.status,
            to: sub.status,
            reason,
          });
        }
      }
      await writeAudit(trx, {
        actorType: actor.type === 'admin' ? 'admin' : 'user',
        actorId: actor.id,
        action: 'billing.subscription_cancel',
        targetType: 'business_subscription',
        targetId: sub.id,
        businessId,
        reason,
        diff: { immediately, refund: !!refundId },
        requestId: meta.requestId,
      });
      return { subId: sub.id, refundId };
    });
    if (done.refundId) await this.sendRefund(done.refundId);
    const sub = await this.db
      .selectFrom('business_subscriptions')
      .selectAll()
      .where('id', '=', done.subId)
      .executeTakeFirstOrThrow();
    const refund = done.refundId
      ? await this.db
          .selectFrom('billing_refunds')
          .select(['number', 'amount_fils', 'method', 'status'])
          .where('id', '=', done.refundId)
          .executeTakeFirstOrThrow()
      : null;
    return {
      subscription: await this.subscriptionView(this.db, sub),
      refund: refund
        ? {
            number: refund.number,
            amountFils: refund.amount_fils,
            method: refund.method,
            status: refund.status,
          }
        : null,
    };
  }

  /** M-08: the annual refund, recorded pending; paid back after the transaction commits. */
  private async refundIfInWindow(trx: Trx, sub: SubRow, reason: string | null, now: Date) {
    if (!sub.current_period_start || !sub.current_period_end) return null;
    const inv = await currentPeriodInvoice(trx, sub);
    if (!inv || inv.paid_via === 'none' || !inv.paid_via) return null;
    const windowDays = await setting(trx, 'annual_refund_window_days', now);
    const share = annualCancellationRefund({
      interval: sub.billing_interval,
      paidFils: sub.period_paid_fils,
      periodStart: sub.current_period_start,
      periodEnd: sub.current_period_end,
      at: now,
      windowDays,
    });
    if (!share) return null;
    const refundedNet =
      inv.total_fils > 0 ? Math.round((inv.refunded_fils * inv.net_fils) / inv.total_fils) : 0;
    const net = Math.min(share, inv.net_fils - refundedNet);
    if (net <= 0) return null;
    const vat =
      inv.net_fils > 0
        ? Math.floor((inv.vat_fils * net * 2 + inv.net_fils) / (inv.net_fils * 2))
        : 0;
    const refund = await trx
      .insertInto('billing_refunds')
      .values({
        number: await refundNumber(trx, now),
        invoice_id: inv.id,
        business_id: sub.business_id,
        net_fils: net,
        vat_fils: vat,
        amount_fils: net + vat,
        method: inv.paid_via === 'simulated' ? 'simulated' : 'bank_transfer',
        reason:
          reason && reason.trim().length >= 3
            ? reason
            : 'Annual plan canceled within the refund window',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .updateTable('billing_invoices')
      .set({ refunded_fils: sql`refunded_fils + ${net + vat}` })
      .where('id', '=', inv.id)
      .execute();
    return refund.id;
  }

  /** Sends a simulated refund to the provider; bank refunds wait for finance to confirm. */
  private async sendRefund(refundId: string) {
    const r = await this.db
      .selectFrom('billing_refunds as r')
      .innerJoin('billing_invoices as i', 'i.id', 'r.invoice_id')
      .select(['r.id', 'r.method', 'r.amount_fils', 'i.provider_intent_id'])
      .where('r.id', '=', refundId)
      .executeTakeFirstOrThrow();
    if (r.method !== 'simulated' || !r.provider_intent_id) return;
    try {
      const out = await this.provider.refund({
        intentId: r.provider_intent_id,
        amountFils: r.amount_fils,
        idempotencyKey: `billing-refund-${r.id}`,
        reference: r.id,
      });
      await this.db
        .updateTable('billing_refunds')
        .set({ provider_ref: out.refundId })
        .where('id', '=', r.id)
        .where('provider_ref', 'is', null)
        .execute();
    } catch (error) {
      // Stays pending: finance sees it in the console and can settle it by bank transfer.
      this.log.error({ err: error, refundId }, 'billing refund could not be sent');
    }
  }

  /** Undo a scheduled cancellation before the period ends. */
  async resume(userId: string, businessId: string, meta: RequestMeta) {
    const now = this.clock.now();
    const subId = await this.db.transaction().execute(async (trx) => {
      await this.lockBusiness(trx, businessId);
      const sub = await this.activeSubscription(trx, businessId);
      if (!sub.cancel_at_period_end || sub.status !== 'active') {
        throw conflict('NOT_CANCELED', 'The plan is not set to end.');
      }
      await trx
        .updateTable('business_subscriptions')
        .set({ cancel_at_period_end: false })
        .where('id', '=', sub.id)
        .execute();
      const actor: Actor = { type: 'business_user', id: userId };
      await recordEvent(trx, sub, 'cancel_reverted', {
        at: now,
        actor,
        from: sub.status,
        to: sub.status,
      });
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'billing.subscription_resume',
        targetType: 'business_subscription',
        targetId: sub.id,
        businessId,
        requestId: meta.requestId,
      });
      return sub.id;
    });
    const sub = await this.db
      .selectFrom('business_subscriptions')
      .selectAll()
      .where('id', '=', subId)
      .executeTakeFirstOrThrow();
    return this.subscriptionView(this.db, sub);
  }

  // Scheduler ---------------------------------------------------------------------------------

  /**
   * The hourly billing run (ADR-0049 4.1). Each step works one subscription per transaction and
   * re-checks it under its lock, so overlapping runs and API instances are safe.
   */
  // Add-ons ---------------------------------------------------------------------------------

  /**
   * Adds units of an add-on (ADR-0049 2.3, M-08): invoiced now for the rest of the current
   * monthly period at its monthly price, applied when paid, then renewed with the plan. Only
   * live add-ons whose mode the plan covers; an add-on that grants nothing new is refused.
   */
  async buyAddon(
    userId: string,
    businessId: string,
    input: { productKey: string; quantity: number },
    meta: RequestMeta,
  ): Promise<SubscriptionCheckoutView> {
    this.refuseInProduction();
    const now = this.clock.now();
    const actor: Actor = { type: 'business_user', id: userId };
    const result = await this.db.transaction().execute(async (trx) => {
      await this.lockBusiness(trx, businessId);
      const sub = await this.activeSubscription(trx, businessId);
      if (sub.status !== 'active' || !sub.current_period_start || !sub.current_period_end) {
        throw conflict(
          'SUBSCRIPTION_NOT_ACTIVE',
          'Add-ons can be added while the subscription is active and paid up.',
        );
      }
      if (sub.billing_interval !== 'month' || sub.next_interval === 'year') {
        throw conflict(
          'ADDONS_MONTHLY_ONLY',
          'Add-ons are billed monthly and can be added to monthly plans only.',
        );
      }
      const price = await addonPrice(trx, input.productKey, now);
      if (!price || price.status !== 'live') {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'ADDON_NOT_AVAILABLE',
          'This add-on is not on sale.',
        );
      }
      const plan = await planPrice(trx, sub.plan_key, sub.billing_interval, now);
      if (price.modes.length > 0 && !price.modes.some((m) => plan?.modes.includes(m))) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'ADDON_NOT_FOR_PLAN',
          'This add-on is for a mode the plan does not cover.',
        );
      }
      const ent = await this.entitlements(trx, businessId);
      const product = ent?.catalog.products.get(input.productKey);
      const grants = product?.grants ?? [];
      const redundant =
        grants.length > 0 &&
        grants.every(
          (g) =>
            ent?.catalog.features.get(g.feature)?.kind === 'access' && ent.features.has(g.feature),
        );
      if (redundant) {
        throw conflict('ALREADY_INCLUDED', 'The plan or another add-on already includes this.');
      }
      const held = (await activeItems(trx, sub.id)).find((i) => i.product_key === input.productKey);
      if ((held?.quantity ?? 0) + input.quantity > 100) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'VALIDATION_FAILED',
          'At most 100 units of an add-on.',
        );
      }
      const open = await trx
        .selectFrom('billing_invoices')
        .select('id')
        .where('subscription_id', '=', sub.id)
        .where('kind', '!=', 'ad')
        .where((eb) =>
          eb.or([
            eb('status', '=', 'open'),
            eb.and([eb('status', '=', 'paid'), eb('period_start', '=', sub.current_period_end!)]),
          ]),
        )
        .executeTakeFirst();
      if (open) {
        throw conflict(
          'INVOICE_OPEN',
          'Pay the open invoice first. Once the renewal is invoiced, add-ons can be added again from the next period.',
        );
      }
      const amount = unusedShare(
        price.unitFils * input.quantity,
        sub.current_period_start,
        sub.current_period_end,
        now,
      );
      const number = await nextNumber(trx, 'JSI', now);
      const { vatBps, vatFils } = await vatFor(trx, amount, now);
      const invoice = await trx
        .insertInto('billing_invoices')
        .values({
          number,
          business_id: businessId,
          subscription_id: sub.id,
          kind: 'addon',
          plan_key: sub.plan_key,
          billing_interval: 'month',
          price_id: null,
          period_start: now,
          period_end: sub.current_period_end,
          subtotal_fils: amount,
          credit_fils: 0,
          net_fils: amount,
          vat_bps: vatBps,
          vat_fils: vatFils,
          total_fils: amount + vatFils,
          due_at: now,
          issued_at: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('billing_invoice_lines')
        .values({
          invoice_id: invoice.id,
          line_no: 1,
          kind: 'addon',
          product_key: input.productKey,
          description_en: `${price.name.en}${input.quantity > 1 ? ` × ${input.quantity}` : ''}, rest of the current month`,
          description_ar: `${price.name.ar}${input.quantity > 1 ? ` × ${input.quantity}` : ''}، لبقية الشهر الحالي`,
          quantity: input.quantity,
          amount_fils: amount,
        })
        .execute();
      await recordEvent(trx, sub, 'addon_invoiced', {
        at: now,
        actor,
        from: sub.status,
        to: sub.status,
        invoiceId: invoice.id,
        productKey: input.productKey,
        quantity: input.quantity,
      });
      if (invoice.total_fils === 0) await settleInvoice(trx, invoice.id, 'none', actor, now);
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'billing.addon_buy',
        targetType: 'business_subscription',
        targetId: sub.id,
        businessId,
        diff: { productKey: input.productKey, quantity: input.quantity, invoice: invoice.number },
        requestId: meta.requestId,
      });
      return { subId: sub.id, invoiceId: invoice.id };
    });
    return this.checkoutView(businessId, result.subId, result.invoiceId);
  }

  /**
   * Sets how many units of an add-on renew at the period end (M-08: fewer units and removal wait
   * for the period end; more units are bought with buyAddon). The current quantity cancels a
   * scheduled change. An open renewal invoice is reissued on the next run.
   */
  async scheduleAddon(
    userId: string,
    businessId: string,
    productKey: string,
    quantity: number,
    meta: RequestMeta,
  ) {
    const now = this.clock.now();
    const actor: Actor = { type: 'business_user', id: userId };
    await this.db.transaction().execute(async (trx) => {
      await this.lockBusiness(trx, businessId);
      const sub = await this.activeSubscription(trx, businessId);
      if (sub.status !== 'active' || !sub.current_period_end) {
        throw conflict(
          'SUBSCRIPTION_NOT_ACTIVE',
          'Add-ons can be changed while the subscription is active and paid up.',
        );
      }
      const item = (await activeItems(trx, sub.id)).find((i) => i.product_key === productKey);
      if (!item) throw notFound();
      if (quantity > item.quantity) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'VALIDATION_FAILED',
          'To add units, buy them: they are invoiced for the rest of the period.',
        );
      }
      const next = quantity === item.quantity ? null : quantity;
      if (next === item.next_quantity) throw conflict('NO_CHANGE', 'Nothing to change.');
      const renewal = await trx
        .selectFrom('billing_invoices')
        .selectAll()
        .where('subscription_id', '=', sub.id)
        .where('kind', '!=', 'ad')
        .where('period_start', '=', sub.current_period_end)
        .where('status', 'in', ['open', 'paid'])
        .executeTakeFirst();
      if (renewal?.status === 'paid') {
        throw conflict(
          'RENEWAL_PAID',
          'The next period is already paid with these add-ons. Change them during the next period.',
        );
      }
      if (next !== null && next < item.quantity) {
        const usage = await businessUsage(trx, businessId);
        const fit = await this.fitAfter(trx, sub, productKey, next, usage);
        if (fit.length > 0) throw doesNotFit(fit);
      }
      await trx
        .updateTable('subscription_items')
        .set({ next_quantity: next })
        .where('id', '=', item.id)
        .execute();
      if (renewal) {
        await voidInvoice(trx, renewal, 'Add-ons changed; reissued', actor, now);
      }
      await recordEvent(
        trx,
        sub,
        next === null ? 'addon_change_canceled' : 'addon_change_scheduled',
        {
          at: now,
          actor,
          from: sub.status,
          to: sub.status,
          productKey,
          quantity: next ?? item.quantity,
        },
      );
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'billing.addon_schedule',
        targetType: 'business_subscription',
        targetId: sub.id,
        businessId,
        diff: { productKey, from: item.quantity, next },
        requestId: meta.requestId,
      });
    });
    return this.billing(businessId);
  }

  /** Whether the business still fits its plan once an add-on renews with fewer units. */
  private async fitAfter(
    trx: Trx,
    sub: SubRow,
    productKey: string,
    quantity: number,
    usage: { teamAccounts: number; branches: number },
  ) {
    const [plan, extra, grants] = await Promise.all([
      planLimits(trx, sub.next_plan_key ?? sub.plan_key),
      addonLimits(trx, sub.id, true),
      trx
        .selectFrom('billing_product_features')
        .select(['feature_key', 'limit_value'])
        .where('product_key', '=', productKey)
        .execute(),
    ]);
    const item = (await activeItems(trx, sub.id)).find((i) => i.product_key === productKey)!;
    const before = item.next_quantity ?? item.quantity;
    const problems: PlanFitProblem[] = [];
    for (const g of grants) {
      const delta = (g.limit_value ?? 0) * (before - quantity);
      if (g.feature_key === 'limit.team_accounts') {
        const limit = plus(plan.teamAccounts, extra.teamAccounts - delta);
        if (limit !== null && usage.teamAccounts > limit) problems.push('too_many_team_accounts');
      }
      if (g.feature_key === 'limit.branches') {
        const limit = plus(plan.branches, extra.branches - delta);
        if (limit !== null && usage.branches > limit) problems.push('too_many_branches');
      }
    }
    return problems;
  }

  async runSchedule(now = this.clock.now()) {
    const counts = {
      invoiced: 0,
      reminded: 0,
      renewed: 0,
      ended: 0,
      pastDue: 0,
      graceNotices: 0,
      suspended: 0,
      released: 0,
    };
    const lead = await setting(this.db, 'subscription_invoice_lead_days', now);
    const graceDays = await setting(this.db, 'subscription_grace_days', now);

    // 1. Period ends: cancel, renew, or start grace.
    const ending = await this.db
      .selectFrom('business_subscriptions')
      .select('id')
      .where('status', '=', 'active')
      .where('current_period_end', '<=', now)
      .execute();
    for (const { id } of ending) {
      const r = await this.db
        .transaction()
        .execute((trx) => this.endOfPeriod(trx, id, graceDays, now));
      if (r) counts[r] += 1;
    }

    // 2. Renewal invoices, `lead` days before the period ends.
    const due = await this.db
      .selectFrom('business_subscriptions as s')
      .select('s.id')
      .where('s.status', '=', 'active')
      .where('s.cancel_at_period_end', '=', false)
      .where('s.current_period_end', '<=', plusDays(now, lead))
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('billing_invoices as i')
              .select('i.id')
              .whereRef('i.subscription_id', '=', 's.id')
              .where('i.kind', '!=', 'ad')
              .where((x) =>
                x.or([
                  x('i.status', '=', 'open'),
                  x.and([
                    x('i.status', '=', 'paid'),
                    x('i.period_start', '=', x.ref('s.current_period_end')),
                  ]),
                ]),
              ),
          ),
        ),
      )
      .execute();
    for (const { id } of due) {
      const ok = await this.db.transaction().execute((trx) => this.invoiceRenewal(trx, id, now));
      if (ok) counts.invoiced += 1;
    }

    // 3. Reminder one day before an open renewal invoice is due.
    const remind = await this.db
      .selectFrom('billing_invoices as i')
      .innerJoin('business_subscriptions as s', 's.id', 'i.subscription_id')
      .select(['i.id', 'i.subscription_id', 'i.due_at', 's.business_id', 's.plan_key'])
      .where('i.status', '=', 'open')
      .where('i.kind', '=', 'renewal')
      .where('s.status', '=', 'active')
      .where('i.due_at', '>', now)
      .where('i.due_at', '<=', plusDays(now, 1))
      .execute();
    for (const r of remind) {
      const sent = await this.db.transaction().execute(async (trx) => {
        const claimed = await trx
          .insertInto('subscription_notices')
          .values({
            subscription_id: r.subscription_id,
            notice_key: `reminder:${r.id}`,
            sent_at: now,
          })
          .onConflict((oc) => oc.doNothing())
          .returning('notice_key')
          .executeTakeFirst();
        if (!claimed) return false;
        await notify(
          trx,
          'subscription.renewal_reminder',
          { id: r.subscription_id, business_id: r.business_id, plan_key: r.plan_key },
          { when: r.due_at, invoiceId: r.id, at: now },
        );
        return true;
      });
      if (sent) counts.reminded += 1;
    }

    // 4. Grace notices and suspension.
    const late = await this.db
      .selectFrom('business_subscriptions')
      .select('id')
      .where('status', '=', 'past_due')
      .execute();
    for (const { id } of late) {
      const r = await this.db.transaction().execute((trx) => this.grace(trx, id, graceDays, now));
      counts.graceNotices += r.notices;
      if (r.suspended) counts.suspended += 1;
    }

    // 5. Annual prepayments: release each month that has passed.
    const annual = await this.db
      .selectFrom('billing_invoices')
      .select('id')
      .where('status', '=', 'paid')
      .where('billing_interval', '=', 'year')
      .where('paid_via', '!=', 'none')
      .where(sql<boolean>`released_fils < net_fils`)
      .execute();
    for (const { id } of annual) {
      const amount = await this.db.transaction().execute((trx) => releaseDeferred(trx, id, now));
      if (amount > 0) counts.released += 1;
    }
    return counts;
  }

  private async endOfPeriod(
    trx: Trx,
    id: string,
    graceDays: number,
    now: Date,
  ): Promise<'ended' | 'renewed' | 'pastDue' | null> {
    const sub = await lockSubscription(trx, id);
    if (sub.status !== 'active' || !sub.current_period_end) return null;
    if (sub.current_period_end.getTime() > now.getTime()) return null;
    const open = await trx
      .selectFrom('billing_invoices')
      .selectAll()
      .where('subscription_id', '=', sub.id)
      .where('kind', '!=', 'ad')
      .where('status', '=', 'open')
      .executeTakeFirst();
    if (open?.kind === 'upgrade' || open?.kind === 'addon') {
      await voidInvoice(
        trx,
        open,
        `The period ended before the ${open.kind} was paid`,
        SYSTEM,
        now,
      );
    }
    if (sub.cancel_at_period_end) {
      await endSubscription(
        trx,
        sub,
        'canceled',
        'Canceled at the period end',
        SYSTEM,
        sub.current_period_end,
      );
      return 'ended';
    }
    const paid = await trx
      .selectFrom('billing_invoices')
      .selectAll()
      .where('subscription_id', '=', sub.id)
      .where('kind', '!=', 'ad')
      .where('status', '=', 'paid')
      .where('kind', '=', 'renewal')
      .where('period_start', '=', sub.current_period_end)
      .executeTakeFirst();
    if (paid) {
      await rollToRenewal(trx, sub, paid, now, SYSTEM);
      return 'renewed';
    }
    if (!open || open.kind !== 'renewal') await this.invoiceRenewal(trx, sub.id, now);
    const graceEnds = plusDays(sub.current_period_end, graceDays);
    await trx
      .updateTable('business_subscriptions')
      .set({ status: 'past_due', past_due_since: sub.current_period_end, grace_ends_at: graceEnds })
      .where('id', '=', sub.id)
      .execute();
    await recordEvent(trx, sub, 'past_due', {
      at: now,
      actor: SYSTEM,
      from: 'active',
      to: 'past_due',
      reason: 'Renewal invoice not paid by the period end',
    });
    return 'pastDue';
  }

  /** Issues the next period's invoice: the scheduled plan if any, at the price in force then. */
  private async invoiceRenewal(trx: Trx, id: string, now: Date) {
    const sub = await lockSubscription(trx, id);
    if (!sub.current_period_end || sub.cancel_at_period_end) return false;
    if (!['active', 'past_due'].includes(sub.status)) return false;
    // An unpaid add-on invoice gives way to the renewal (its units were for this period only).
    const addonOpen = await trx
      .selectFrom('billing_invoices')
      .select(['id', 'subscription_id', 'status', 'kind'])
      .where('subscription_id', '=', sub.id)
      .where('kind', '!=', 'ad')
      .where('status', '=', 'open')
      .where('kind', '=', 'addon')
      .executeTakeFirst();
    if (addonOpen) {
      await voidInvoice(
        trx,
        addonOpen,
        'Unpaid add-on replaced by the renewal invoice',
        SYSTEM,
        now,
      );
    }
    const existing = await trx
      .selectFrom('billing_invoices')
      .select('id')
      .where('subscription_id', '=', sub.id)
      .where('kind', '!=', 'ad')
      .where((eb) =>
        eb.or([
          eb('status', '=', 'open'),
          eb.and([eb('status', '=', 'paid'), eb('period_start', '=', sub.current_period_end!)]),
        ]),
      )
      .executeTakeFirst();
    if (existing) return false;
    const planKey = sub.next_plan_key ?? sub.plan_key;
    const interval = sub.next_interval ?? sub.billing_interval;
    const price = await planPrice(trx, planKey, interval, sub.current_period_end);
    if (!price) {
      this.log.error({ subscriptionId: sub.id, planKey, interval }, 'no price for the renewal');
      return false;
    }
    // Add-ons are monthly (an annual add-on price is not approved): they renew with monthly plans.
    const addons =
      interval === 'month' ? await renewalAddonLines(trx, sub.id, sub.current_period_end) : [];
    const invoice = await issueInvoice(trx, {
      sub,
      kind: 'renewal',
      price,
      addons,
      periodStart: sub.current_period_end,
      periodEnd: periodEnd(sub.current_period_end, interval),
      dueAt: sub.current_period_end,
      at: now,
    });
    await recordEvent(trx, sub, 'renewal_invoiced', {
      at: now,
      actor: SYSTEM,
      from: sub.status,
      to: sub.status,
      planKey,
      interval,
      invoiceId: invoice.id,
    });
    await notify(trx, 'subscription.invoice_issued', sub, {
      when: sub.current_period_end,
      invoiceId: invoice.id,
      planKey,
      at: now,
    });
    return true;
  }

  private async grace(trx: Trx, id: string, graceDays: number, now: Date) {
    const sub = await lockSubscription(trx, id);
    if (sub.status !== 'past_due' || !sub.past_due_since || !sub.grace_ends_at) {
      return { notices: 0, suspended: false };
    }
    const open = await trx
      .selectFrom('billing_invoices')
      .select('id')
      .where('subscription_id', '=', sub.id)
      .where('kind', '!=', 'ad')
      .where('status', '=', 'open')
      .executeTakeFirst();
    if (sub.grace_ends_at.getTime() <= now.getTime()) {
      await trx
        .updateTable('business_subscriptions')
        .set({ status: 'suspended' })
        .where('id', '=', sub.id)
        .execute();
      await recordEvent(trx, sub, 'suspended', {
        at: now,
        actor: SYSTEM,
        from: 'past_due',
        to: 'suspended',
        reason: 'Grace period ended unpaid',
        invoiceId: open?.id ?? null,
      });
      await notify(trx, 'subscription.suspended', sub, { when: now, invoiceId: open?.id, at: now });
      return { notices: 0, suspended: true };
    }
    const day = graceDay(sub.past_due_since, now);
    const days = graceNoticeDays(graceDays).filter((d) => d <= day);
    const latest = days[days.length - 1];
    if (latest === undefined) return { notices: 0, suspended: false };
    const claimed = await trx
      .insertInto('subscription_notices')
      .values({
        subscription_id: sub.id,
        notice_key: `grace:${sub.past_due_since.toISOString()}:${latest}`,
        sent_at: now,
      })
      .onConflict((oc) => oc.doNothing())
      .returning('notice_key')
      .executeTakeFirst();
    if (!claimed) return { notices: 0, suspended: false };
    await notify(trx, 'subscription.grace_notice', sub, {
      when: sub.grace_ends_at,
      invoiceId: open?.id,
      at: now,
    });
    return { notices: 1, suspended: false };
  }
}
