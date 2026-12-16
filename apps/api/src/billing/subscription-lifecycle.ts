import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import type { Database, Db, SubscriptionEventKind } from '@jays/db';
import {
  periodEnd,
  postings,
  releasedAfter,
  monthsElapsed,
  vatOnNet,
  type SubscriptionInterval,
} from '@jays/domain';
import { type Selectable, sql, type Transaction } from 'kysely';
import { ApiError } from '../common/error.filter.js';
import { post, setting } from '../finance/ledger.js';
import { hasAdReviewColumns } from './ad-schema.js';

/**
 * The subscription state machine and invoice settlement (ADR-0049 section 4). Every function
 * runs inside the caller's transaction, so a webhook, a bank transfer approval or the scheduler
 * changes the subscription, the invoice, the ledger and the history together or not at all.
 * Lock order: the subscription row first, then its invoice.
 */

export type Trx = Transaction<Database>;
export type Conn = Db | Trx;
export type SubRow = Selectable<Database['business_subscriptions']>;
export type InvoiceRow = Selectable<Database['billing_invoices']>;

export interface Actor {
  type: 'business_user' | 'admin' | 'system' | 'provider';
  id: string | null;
}
export const SYSTEM: Actor = { type: 'system', id: null };

export interface PlanPrice {
  priceId: string;
  amountFils: number;
  planKey: string;
  interval: SubscriptionInterval;
  name: { en: string; ar: string };
  modes: string[];
}

/** The live plan's price for an interval in force at `at`. Null: not sold (or "from" pricing). */
export async function planPrice(
  conn: Conn,
  planKey: string,
  interval: SubscriptionInterval,
  at: Date,
): Promise<PlanPrice | null> {
  const product = await conn
    .selectFrom('billing_products')
    .select(['key', 'kind', 'audience', 'status', 'name_en', 'name_ar', 'modes'])
    .where('key', '=', planKey)
    .executeTakeFirst();
  if (
    !product ||
    product.kind !== 'plan' ||
    (product.audience !== 'business' && product.audience !== 'shopper')
  )
    return null;
  const price = await conn
    .selectFrom('billing_prices')
    .select(['id', 'amount_fils', 'from_price', 'unit'])
    .where('product_key', '=', planKey)
    .where('billing_interval', '=', interval)
    .where('effective_at', '<=', at)
    .orderBy('effective_at', 'desc')
    .limit(1)
    .executeTakeFirst();
  if (!price || price.from_price || price.unit !== 'business') return null;
  return {
    priceId: price.id,
    amountFils: price.amount_fils,
    planKey,
    interval,
    name: { en: product.name_en, ar: product.name_ar },
    modes: product.modes,
  };
}

/** True when the plan can be bought now: live in the catalogue and priced. */
export async function planOnSale(conn: Conn, planKey: string) {
  const product = await conn
    .selectFrom('billing_products')
    .select('status')
    .where('key', '=', planKey)
    .executeTakeFirst();
  return product?.status === 'live';
}

export async function lockSubscription(trx: Trx, id: string): Promise<SubRow> {
  return trx
    .selectFrom('business_subscriptions')
    .selectAll()
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirstOrThrow();
}

/** The business's subscription that has not ended, if any. */
export async function openSubscription(conn: Conn, businessId: string) {
  return conn
    .selectFrom('business_subscriptions')
    .selectAll()
    .where('business_id', '=', businessId)
    .where('status', 'not in', ['canceled', 'expired'])
    .executeTakeFirst();
}

export async function nextNumber(trx: Trx, prefix: 'JSI' | 'JSR', at: Date) {
  const year = new Date(at.getTime() + 4 * 3_600_000).getUTCFullYear();
  const row = await trx
    .insertInto('document_sequences')
    .values({ issuer_key: 'platform-billing', prefix, year, last_number: 1 })
    .onConflict((oc) =>
      oc
        .columns(['issuer_key', 'prefix', 'year'])
        .doUpdateSet({ last_number: sql`document_sequences.last_number + 1` }),
    )
    .returning('last_number')
    .executeTakeFirstOrThrow();
  return `${prefix}-${year}-${String(row.last_number).padStart(6, '0')}`;
}

export async function refundNumber(trx: Trx, at: Date) {
  return nextNumber(trx, 'JSR', at);
}

/** VAT on JOIE's own fees: only once the platform is registered (M-05, prices exclude VAT). */
export async function vatFor(conn: Conn, netFils: number, at: Date) {
  const registered = (await setting(conn, 'platform_vat_registered', at)) === 1;
  const bps = await setting(conn, 'commission_vat_bps', at);
  return { vatBps: registered ? bps : 0, vatFils: vatOnNet(netFils, bps, registered) };
}

export async function recordEvent(
  trx: Trx,
  sub: Pick<SubRow, 'id' | 'business_id'>,
  kind: SubscriptionEventKind,
  e: {
    at: Date;
    actor: Actor;
    from?: string | null;
    to?: string | null;
    planKey?: string | null;
    interval?: SubscriptionInterval | null;
    invoiceId?: string | null;
    reason?: string | null;
    productKey?: string | null;
    quantity?: number | null;
  },
) {
  await trx
    .insertInto('subscription_events')
    .values({
      subscription_id: sub.id,
      business_id: sub.business_id,
      kind,
      from_status: e.from ?? null,
      to_status: e.to ?? null,
      plan_key: e.planKey ?? null,
      billing_interval: e.interval ?? null,
      invoice_id: e.invoiceId ?? null,
      actor_type: e.actor.type,
      actor_id: e.actor.id,
      reason: e.reason ?? null,
      occurred_at: e.at,
      product_key: e.productKey ?? null,
      quantity: e.quantity ?? null,
    })
    .execute();
}

/** Queues an in-app notice to the business's owner and finance members (templates in 0034). */
export async function notify(
  trx: Trx,
  eventType:
    | 'subscription.activated'
    | 'subscription.invoice_issued'
    | 'subscription.renewal_reminder'
    | 'subscription.payment_failed'
    | 'subscription.grace_notice'
    | 'subscription.suspended'
    | 'subscription.reactivated'
    | 'subscription.plan_changed'
    | 'subscription.ended',
  sub: Pick<SubRow, 'id' | 'business_id' | 'plan_key'>,
  p: { when: Date; invoiceId?: string | null; planKey?: string; at: Date },
) {
  await trx
    .insertInto('outbox')
    .values({
      event_type: eventType,
      payload: JSON.stringify({
        subscriptionId: sub.id,
        businessId: sub.business_id,
        planKey: p.planKey ?? sub.plan_key,
        invoiceId: p.invoiceId ?? null,
        when: p.when.toISOString(),
      }),
      available_at: p.at,
    })
    .execute();
}

/** One add-on on an invoice: its price for the quantity, before VAT. */
export interface AddonLine {
  productKey: string;
  name: { en: string; ar: string };
  quantity: number;
  amountFils: number;
}

/**
 * Issues an invoice from JOIE to the business. The plan line is the price version in force; an
 * upgrade credit and the founding-business offer are negative lines. Amounts before VAT.
 */
export async function issueInvoice(
  trx: Trx,
  input: {
    sub: Pick<SubRow, 'id' | 'business_id'>;
    kind: 'initial' | 'renewal' | 'upgrade';
    price: PlanPrice;
    periodStart: Date;
    periodEnd: Date;
    creditFils?: number;
    foundingOffer?: boolean;
    /** Add-ons renewing with the plan, or bought with a first plan. */
    addons?: readonly AddonLine[];
    dueAt: Date;
    at: Date;
  },
): Promise<InvoiceRow> {
  const addons = input.addons ?? [];
  const subtotal = input.price.amountFils + addons.reduce((sum, a) => sum + a.amountFils, 0);
  const credit = Math.min(input.creditFils ?? 0, subtotal);
  const offer = input.foundingOffer ? subtotal - credit : 0;
  const net = subtotal - credit - offer;
  const { vatBps, vatFils } = await vatFor(trx, net, input.at);
  const invoice = await trx
    .insertInto('billing_invoices')
    .values({
      number: await nextNumber(trx, 'JSI', input.at),
      business_id: input.sub.business_id,
      subscription_id: input.sub.id,
      kind: input.kind,
      plan_key: input.price.planKey,
      billing_interval: input.price.interval,
      price_id: input.price.priceId,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      subtotal_fils: subtotal,
      credit_fils: credit + offer,
      net_fils: net,
      vat_bps: vatBps,
      vat_fils: vatFils,
      total_fils: net + vatFils,
      due_at: input.dueAt,
      issued_at: input.at,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  const intervalEn = input.price.interval === 'year' ? 'annual' : 'monthly';
  const intervalAr = input.price.interval === 'year' ? 'سنوي' : 'شهري';
  const lines = [
    {
      kind: 'plan' as const,
      product_key: input.price.planKey,
      description_en: `${input.price.name.en}, ${intervalEn}`,
      description_ar: `${input.price.name.ar}، ${intervalAr}`,
      amount_fils: input.price.amountFils,
    },
    ...addons.map((a) => ({
      kind: 'addon' as const,
      product_key: a.productKey,
      description_en:
        a.quantity > 1 ? `${a.name.en} × ${a.quantity}, monthly` : `${a.name.en}, monthly`,
      description_ar: a.quantity > 1 ? `${a.name.ar} × ${a.quantity}، شهري` : `${a.name.ar}، شهري`,
      quantity: a.quantity,
      amount_fils: a.amountFils,
    })),
    ...(credit > 0
      ? [
          {
            kind: 'upgrade_credit' as const,
            product_key: null,
            description_en: 'Credit for the unused part of the previous plan',
            description_ar: 'رصيد عن الجزء غير المستخدم من الخطة السابقة',
            amount_fils: -credit,
          },
        ]
      : []),
    ...(offer > 0
      ? [
          {
            kind: 'founding_offer' as const,
            product_key: null,
            description_en: 'Founding-business offer: first period free',
            description_ar: 'عرض الأعمال المؤسسة: الفترة الأولى مجاناً',
            amount_fils: -offer,
          },
        ]
      : []),
  ];
  await trx
    .insertInto('billing_invoice_lines')
    .values(lines.map((l, i) => ({ ...l, invoice_id: invoice.id, line_no: i + 1 })))
    .execute();
  return invoice;
}

/** Records the business's pricing model from now on (ADR-0049 3.5): history is never edited. */
async function setPricingModel(trx: Trx, businessId: string, planKey: string, at: Date) {
  const current = await trx
    .selectFrom('business_pricing_models')
    .select(['model', 'plan_key', 'effective_at'])
    .where('business_id', '=', businessId)
    .where('effective_at', '<=', at)
    .orderBy('effective_at', 'desc')
    .limit(1)
    .executeTakeFirst();
  if (current?.model === 'subscription' && current.plan_key === planKey) return;
  await trx
    .insertInto('business_pricing_models')
    .values({
      business_id: businessId,
      model: 'subscription',
      plan_key: planKey,
      effective_at: at,
      reason: `Subscription to ${planKey}`,
      created_by: null,
    })
    .onConflict((oc) => oc.columns(['business_id', 'effective_at']).doNothing())
    .execute();
}

/** Value received for a period before VAT: what upgrade credit and refunds are based on. */
async function periodValue(trx: Trx, invoice: InvoiceRow) {
  // The plan line less the founding offer: add-ons on a renewal are not part of the plan's value.
  const value = await trx
    .selectFrom('billing_invoice_lines')
    .select(sql<number>`coalesce(sum(amount_fils), 0)::int`.as('fils'))
    .where('invoice_id', '=', invoice.id)
    .where('kind', 'in', ['plan', 'founding_offer'])
    .executeTakeFirstOrThrow();
  return value.fils;
}

/** A deterministic id for one month's release of an annual invoice (ledger idempotency). */
function releaseId(invoiceId: string, month: number) {
  const h = createHash('md5').update(`${invoiceId}:release:${month}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/**
 * Moves an annual invoice's prepayment from deferred to earned revenue, month by month, up to
 * `at`. With `all`, releases what is left at once (the period was replaced by an upgrade).
 */
export async function releaseDeferred(trx: Trx, invoiceId: string, at: Date, all = false) {
  const inv = await trx
    .selectFrom('billing_invoices')
    .selectAll()
    .where('id', '=', invoiceId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (inv.billing_interval !== 'year' || inv.status !== 'paid' || inv.paid_via === 'none') return 0;
  const months = 12;
  const elapsed = all ? months : monthsElapsed(inv.period_start, at, months);
  const target = releasedAfter(inv.net_fils, months, elapsed);
  const amount = target - inv.released_fils;
  if (amount <= 0) return 0;
  await post(
    trx,
    {
      kind: 'subscription_release',
      sourceType: 'billing_release',
      sourceId: releaseId(inv.id, all ? 99 : elapsed),
      businessId: inv.business_id,
      occurredAt: at,
      memo: `${inv.number}: ${all ? 'remaining' : `month ${elapsed}`} of annual plan`,
    },
    postings.subscriptionRelease(amount),
  );
  await trx
    .updateTable('billing_invoices')
    .set({ released_fils: target })
    .where('id', '=', inv.id)
    .execute();
  return amount;
}

/** The paid invoice that bought the subscription's current period. */
export async function currentPeriodInvoice(trx: Conn, sub: SubRow) {
  if (!sub.current_period_start) return undefined;
  return trx
    .selectFrom('billing_invoices')
    .selectAll()
    .where('subscription_id', '=', sub.id)
    .where('kind', '!=', 'ad')
    .where('status', '=', 'paid')
    .where('period_start', '=', sub.current_period_start)
    .orderBy('paid_at', 'desc')
    .limit(1)
    .executeTakeFirst();
}

/**
 * Starts the period an invoice paid for: the plan and interval on the invoice, history and
 * pricing model updated, any scheduled change and grace cleared.
 */
async function startPeriod(
  trx: Trx,
  sub: SubRow,
  inv: InvoiceRow,
  start: Date,
  end: Date,
  at: Date,
  actor: Actor,
) {
  const value = await periodValue(trx, inv);
  await trx
    .updateTable('business_subscriptions')
    .set({
      status: 'active',
      plan_key: inv.plan_key,
      billing_interval: inv.billing_interval,
      current_period_start: start,
      current_period_end: end,
      period_paid_fils: value,
      next_plan_key: null,
      next_interval: null,
      past_due_since: null,
      grace_ends_at: null,
      started_at: sub.started_at ?? at,
    })
    .where('id', '=', sub.id)
    .execute();
  if (sub.plan_key !== inv.plan_key || sub.status === 'pending') {
    await setPricingModel(trx, sub.business_id, inv.plan_key, at);
  }
  void actor;
}

/**
 * Marks an open invoice paid and applies it: activates a new subscription, switches plan on an
 * upgrade, or starts the renewed period once the current one has ended. Idempotent: a paid or
 * void invoice is left alone. Returns what happened.
 */
export async function settleInvoice(
  trx: Trx,
  invoiceId: string,
  via: 'simulated' | 'bank_transfer' | 'none',
  actor: Actor,
  at: Date,
): Promise<'paid' | 'not_open'> {
  const peek = await trx
    .selectFrom('billing_invoices')
    .select('subscription_id')
    .where('id', '=', invoiceId)
    .executeTakeFirstOrThrow();
  const sub = await lockSubscription(trx, peek.subscription_id);
  const inv = await trx
    .selectFrom('billing_invoices')
    .selectAll()
    .where('id', '=', invoiceId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (inv.status !== 'open') return 'not_open';
  await trx
    .updateTable('billing_invoices')
    .set({ status: 'paid', paid_at: at, paid_via: via })
    .where('id', '=', inv.id)
    .execute();
  const paid = { ...inv, status: 'paid' as const, paid_at: at, paid_via: via };
  if (inv.total_fils > 0 && via !== 'none') {
    await post(
      trx,
      {
        kind: 'subscription_payment',
        sourceType: 'billing_invoice',
        sourceId: inv.id,
        businessId: inv.business_id,
        occurredAt: at,
        memo: inv.number,
      },
      postings.subscriptionPayment({
        via: via === 'simulated' ? 'psp' : 'bank',
        netFils: inv.net_fils,
        vatFils: inv.vat_fils,
        // Annual plans and placements are paid ahead: earned month by month, or when the
        // placement starts.
        deferred: inv.billing_interval === 'year' || inv.kind === 'ad',
      }),
    );
  }

  if (inv.kind === 'initial') {
    if (sub.status !== 'pending') return 'paid';
    // The period starts when the business pays; the founding offer keeps its own length.
    const length = inv.period_end.getTime() - inv.period_start.getTime();
    const end =
      inv.credit_fils === inv.subtotal_fils && sub.founding_offer
        ? new Date(at.getTime() + length)
        : periodEnd(at, inv.billing_interval);
    await trx
      .updateTable('billing_invoices')
      .set({ period_start: at, period_end: end })
      .where('id', '=', inv.id)
      .execute();
    await startPeriod(trx, sub, { ...paid, period_start: at, period_end: end }, at, end, at, actor);
    // Add-ons bought with the plan start with it.
    await applyAddonInvoice(trx, { ...sub, status: 'active' }, paid, actor, at);
    await recordEvent(trx, sub, 'activated', {
      at,
      actor,
      from: sub.status,
      to: 'active',
      planKey: inv.plan_key,
      interval: inv.billing_interval,
      invoiceId: inv.id,
    });
    await notify(trx, 'subscription.activated', sub, {
      when: end,
      invoiceId: inv.id,
      planKey: inv.plan_key,
      at,
    });
    return 'paid';
  }

  if (inv.kind === 'addon') {
    await applyAddonInvoice(trx, sub, paid, actor, at);
    return 'paid';
  }

  if (inv.kind === 'ad') {
    await trx
      .updateTable('ad_bookings')
      .set({ status: 'booked' })
      .where('invoice_id', '=', inv.id)
      .where('status', '=', 'pending')
      .execute();
    return 'paid';
  }

  if (inv.kind === 'upgrade') {
    if (sub.status !== 'active') return 'paid';
    const previous = await currentPeriodInvoice(trx, sub);
    const end = periodEnd(at, inv.billing_interval);
    await trx
      .updateTable('billing_invoices')
      .set({ period_start: at, period_end: end })
      .where('id', '=', inv.id)
      .execute();
    await startPeriod(trx, sub, { ...paid, period_start: at, period_end: end }, at, end, at, actor);
    // The old annual prepayment was used as credit: it is earned now.
    if (previous) await releaseDeferred(trx, previous.id, at, true);
    await recordEvent(trx, sub, 'upgraded', {
      at,
      actor,
      from: sub.status,
      to: 'active',
      planKey: inv.plan_key,
      interval: inv.billing_interval,
      invoiceId: inv.id,
    });
    await notify(trx, 'subscription.plan_changed', sub, {
      when: end,
      invoiceId: inv.id,
      planKey: inv.plan_key,
      at,
    });
    return 'paid';
  }

  // Renewal: the new period starts when the current one ends (now, if it already has).
  const ended = sub.current_period_end && sub.current_period_end.getTime() <= at.getTime();
  if (ended || sub.status === 'past_due' || sub.status === 'suspended') {
    await rollToRenewal(trx, sub, paid, at, actor);
  }
  return 'paid';
}

/** Starts the period a paid renewal invoice covers. */
export async function rollToRenewal(
  trx: Trx,
  sub: SubRow,
  inv: InvoiceRow,
  at: Date,
  actor: Actor,
) {
  await startPeriod(trx, sub, inv, inv.period_start, inv.period_end, at, actor);
  await renewItems(trx, sub, inv, at);
  const late = sub.status === 'past_due' || sub.status === 'suspended';
  if (sub.plan_key !== inv.plan_key || sub.billing_interval !== inv.billing_interval) {
    await recordEvent(trx, sub, 'changed', {
      at,
      actor,
      from: sub.status,
      to: 'active',
      planKey: inv.plan_key,
      interval: inv.billing_interval,
      invoiceId: inv.id,
    });
    await notify(trx, 'subscription.plan_changed', sub, {
      when: inv.period_end,
      invoiceId: inv.id,
      planKey: inv.plan_key,
      at,
    });
  }
  await recordEvent(trx, sub, late ? 'reactivated' : 'renewed', {
    at,
    actor,
    from: sub.status,
    to: 'active',
    planKey: inv.plan_key,
    interval: inv.billing_interval,
    invoiceId: inv.id,
  });
  if (late) {
    await notify(trx, 'subscription.reactivated', sub, {
      when: inv.period_end,
      invoiceId: inv.id,
      planKey: inv.plan_key,
      at,
    });
  }
}

/** A failed online payment: the invoice stays open for another try with a new payment. */
export async function failInvoicePayment(trx: Trx, invoiceId: string, at: Date) {
  const inv = await trx
    .selectFrom('billing_invoices')
    .selectAll()
    .where('id', '=', invoiceId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (inv.status !== 'open') return 'not_open';
  await trx
    .updateTable('billing_invoices')
    .set({ provider: null, provider_intent_id: null })
    .where('id', '=', inv.id)
    .execute();
  const sub = await trx
    .selectFrom('business_subscriptions')
    .selectAll()
    .where('id', '=', inv.subscription_id)
    .executeTakeFirstOrThrow();
  await recordEvent(trx, sub, 'payment_failed', {
    at,
    actor: { type: 'provider', id: null },
    from: sub.status,
    to: sub.status,
    invoiceId: inv.id,
  });
  await notify(trx, 'subscription.payment_failed', sub, { when: at, invoiceId: inv.id, at });
  return 'failed';
}

/**
 * A Custom Homepage Banner's invoice can be paid only once operations approved its words
 * (migration 0040). Every other invoice passes.
 */
export async function assertAdReviewed(conn: Conn, invoiceId: string) {
  // Before migration 0040 there are no banners to review.
  if (!(await hasAdReviewColumns(conn))) return;
  const b = await conn
    .selectFrom('ad_bookings')
    .select('review_status')
    .where('invoice_id', '=', invoiceId)
    .executeTakeFirst();
  if (b && (b.review_status === 'awaiting' || b.review_status === 'rejected')) {
    throw new ApiError(
      HttpStatus.CONFLICT,
      'AD_AWAITING_REVIEW',
      'The banner is waiting for review. You can pay once it is approved.',
    );
  }
}

/** Voids an open invoice; a pending checkout whose invoice is voided expires. */
export async function voidInvoice(
  trx: Trx,
  inv: Pick<InvoiceRow, 'id' | 'subscription_id' | 'status' | 'kind'>,
  reason: string,
  actor: Actor,
  at: Date,
) {
  if (inv.status !== 'open') return;
  await trx
    .updateTable('billing_invoices')
    .set({ status: 'void', voided_at: at, void_reason: reason })
    .where('id', '=', inv.id)
    .execute();
  const sub = await lockSubscription(trx, inv.subscription_id);
  await recordEvent(trx, sub, 'invoice_voided', {
    at,
    actor,
    from: sub.status,
    to: sub.status,
    invoiceId: inv.id,
    reason,
  });
  if (inv.kind === 'initial' && sub.status === 'pending') {
    await endSubscription(trx, sub, 'expired', reason, actor, at);
  }
  if (inv.kind === 'ad') {
    await trx
      .updateTable('ad_bookings')
      .set({ status: 'canceled', canceled_at: at, cancel_reason: reason })
      .where('invoice_id', '=', inv.id)
      .where('status', '=', 'pending')
      .execute();
  }
}

/** Ends a subscription now: canceled by a person, or expired (a checkout never paid). */
export async function endSubscription(
  trx: Trx,
  sub: SubRow,
  status: 'canceled' | 'expired',
  reason: string | null,
  actor: Actor,
  at: Date,
) {
  // Every open invoice is voided, unpaid placements included (their bookings are canceled).
  await trx
    .updateTable('billing_invoices')
    .set({ status: 'void', voided_at: at, void_reason: `Subscription ${status}` })
    .where('subscription_id', '=', sub.id)
    .where('status', '=', 'open')
    .execute();
  await trx
    .updateTable('ad_bookings')
    .set({ status: 'canceled', canceled_at: at, cancel_reason: `Subscription ${status}` })
    .where('subscription_id', '=', sub.id)
    .where('status', '=', 'pending')
    .execute();
  await trx
    .updateTable('business_subscriptions')
    .set({
      status,
      ended_at: at,
      past_due_since: null,
      grace_ends_at: null,
      cancel_at_period_end: false,
      next_plan_key: null,
      next_interval: null,
    })
    .where('id', '=', sub.id)
    .execute();
  await trx
    .updateTable('subscription_items')
    .set({ status: 'ended', ended_at: at, next_quantity: null })
    .where('subscription_id', '=', sub.id)
    .where('status', '=', 'active')
    .execute();
  await recordEvent(trx, sub, status, { at, actor, from: sub.status, to: status, reason });
  if (status === 'canceled' && sub.status !== 'pending') {
    await notify(trx, 'subscription.ended', sub, { when: at, at });
  }
}

export const notFound = () =>
  new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The subscription or invoice was not found.');

/**
 * A paid add-on invoice: its units join the running item for the product (or start one). The
 * add-on was invoiced for the rest of the period, so a period that ended unpaid voids it instead.
 */
async function applyAddonInvoice(trx: Trx, sub: SubRow, inv: InvoiceRow, actor: Actor, at: Date) {
  if (!['active', 'past_due'].includes(sub.status)) return;
  const lines = await trx
    .selectFrom('billing_invoice_lines')
    .select(['product_key', 'quantity'])
    .where('invoice_id', '=', inv.id)
    .where('kind', '=', 'addon')
    .execute();
  for (const line of lines) {
    if (!line.product_key) continue;
    const item = await trx
      .selectFrom('subscription_items')
      .selectAll()
      .where('subscription_id', '=', sub.id)
      .where('product_key', '=', line.product_key)
      .where('status', '=', 'active')
      .forUpdate()
      .executeTakeFirst();
    const quantity = (item?.quantity ?? 0) + line.quantity;
    if (item) {
      await trx
        .updateTable('subscription_items')
        // A scheduled reduction is replaced: what was just bought renews.
        .set({ quantity, next_quantity: null })
        .where('id', '=', item.id)
        .execute();
    } else {
      await trx
        .insertInto('subscription_items')
        .values({
          subscription_id: sub.id,
          business_id: sub.business_id,
          product_key: line.product_key,
          status: 'active',
          quantity,
          started_at: at,
        })
        .execute();
    }
    await recordEvent(trx, sub, 'addon_added', {
      at,
      actor,
      from: sub.status,
      to: sub.status,
      invoiceId: inv.id,
      productKey: line.product_key,
      quantity,
    });
  }
}

/**
 * At renewal the add-ons follow the renewal invoice: each runs on with the quantity it was
 * invoiced for, so scheduled reductions and removals (M-08: at the period end) and withdrawn
 * add-ons end here, and nothing runs that was not paid for.
 */
async function renewItems(trx: Trx, sub: SubRow, inv: InvoiceRow, at: Date) {
  const [items, lines] = await Promise.all([
    trx
      .selectFrom('subscription_items')
      .selectAll()
      .where('subscription_id', '=', sub.id)
      .where('status', '=', 'active')
      .forUpdate()
      .execute(),
    trx
      .selectFrom('billing_invoice_lines')
      .select(['product_key', 'quantity'])
      .where('invoice_id', '=', inv.id)
      .where('kind', '=', 'addon')
      .execute(),
  ]);
  for (const item of items) {
    const next = lines.find((l) => l.product_key === item.product_key)?.quantity ?? 0;
    if (next === item.quantity && item.next_quantity === null) continue;
    await trx
      .updateTable('subscription_items')
      .set(
        next === 0
          ? { status: 'ended', ended_at: at, next_quantity: null }
          : { quantity: next, next_quantity: null },
      )
      .where('id', '=', item.id)
      .execute();
    if (next === item.quantity) continue;
    await recordEvent(trx, sub, next === 0 ? 'addon_removed' : 'addon_changed', {
      at,
      actor: SYSTEM,
      from: sub.status,
      to: 'active',
      invoiceId: inv.id,
      productKey: item.product_key,
      quantity: next,
    });
  }
}

/** The running add-ons of a subscription. */
export async function activeItems(conn: Conn, subscriptionId: string) {
  return conn
    .selectFrom('subscription_items')
    .selectAll()
    .where('subscription_id', '=', subscriptionId)
    .where('status', '=', 'active')
    .orderBy('created_at')
    .execute();
}

/** An add-on's monthly price per unit in force at `at`; null when it is not sold. */
export async function addonPrice(conn: Conn, productKey: string, at: Date) {
  const product = await conn
    .selectFrom('billing_products')
    .select(['key', 'kind', 'audience', 'status', 'name_en', 'name_ar', 'modes', 'product_group'])
    .where('key', '=', productKey)
    .executeTakeFirst();
  // Placements are booked for dates (ad_bookings), not run as add-ons.
  if (
    !product ||
    product.kind !== 'addon' ||
    product.audience !== 'business' ||
    product.product_group === 'advertising'
  ) {
    return null;
  }
  const price = await conn
    .selectFrom('billing_prices')
    .select(['id', 'amount_fils', 'from_price', 'unit'])
    .where('product_key', '=', productKey)
    .where('billing_interval', '=', 'month')
    .where('effective_at', '<=', at)
    .orderBy('effective_at', 'desc')
    .limit(1)
    .executeTakeFirst();
  if (!price || price.from_price) return null;
  return {
    productKey,
    status: product.status,
    unitFils: price.amount_fils,
    unit: price.unit,
    modes: product.modes,
    name: { en: product.name_en, ar: product.name_ar },
  };
}

/** The add-on lines of the next period's renewal invoice, at the prices in force then. */
export async function renewalAddonLines(trx: Trx, subscriptionId: string, at: Date) {
  const lines: AddonLine[] = [];
  for (const item of await activeItems(trx, subscriptionId)) {
    const quantity = item.next_quantity ?? item.quantity;
    if (quantity === 0) continue;
    const price = await addonPrice(trx, item.product_key, at);
    // A withdrawn add-on is not renewed; its item ends with the period.
    if (!price || price.status !== 'live') continue;
    lines.push({
      productKey: item.product_key,
      name: price.name,
      quantity,
      amountFils: price.unitFils * quantity,
    });
  }
  return lines;
}
