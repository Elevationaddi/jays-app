import type { Database, Db, PricingModelName } from '@jays/db';
import {
  applyBasisPoints,
  fils,
  type FinanceMode,
  pricingModelAt,
  type ServiceFeeRule,
  serviceFeeRuleFor,
  serviceFeeRefund,
  serviceFeesFor,
} from '@jays/domain';
import type { Transaction } from 'kysely';
import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/error.filter.js';
import { categoryPath, setting } from '../finance/ledger.js';

type Conn = Db | Transaction<Database>;

/**
 * The customer service fee at the quote, the order and the booking hold (ADR-0049 section 3).
 * A seller on the legacy commission model is charged commission at capture and no customer fee;
 * a seller on the subscription model is charged no commission and the customer pays this fee.
 * The result is copied onto the order or booking, so the capture never recomputes it.
 */

export interface SellerPricing {
  model: PricingModelName;
  planKey: string | null;
}

/** Each seller's pricing model in force at a time. No history row: legacy commission. */
export async function pricingFor(
  conn: Conn,
  businessIds: readonly string[],
  at: Date,
): Promise<Map<string, SellerPricing>> {
  const out = new Map<string, SellerPricing>();
  for (const id of businessIds) out.set(id, { model: 'legacy_commission', planKey: null });
  if (businessIds.length === 0) return out;
  const rows = await conn
    .selectFrom('business_pricing_models')
    .select(['business_id', 'model', 'plan_key', 'effective_at'])
    .where('business_id', 'in', [...businessIds])
    .where('effective_at', '<=', at)
    .execute();
  for (const id of businessIds) {
    const history = rows
      .filter((r) => r.business_id === id)
      .map((r) => ({ model: r.model, planKey: r.plan_key, effectiveAt: r.effective_at }));
    const model = pricingModelAt(history, at);
    const current = history
      .filter((h) => h.model === model)
      .sort((a, b) => b.effectiveAt.getTime() - a.effectiveAt.getTime())[0];
    out.set(id, { model, planKey: model === 'subscription' ? (current?.planKey ?? null) : null });
  }
  return out;
}

/**
 * A subscription business sells only while its plan is active or in grace, and only in the modes
 * the plan covers (ADR-0049 4.1: suspended means new orders and bookings pause). A business on
 * the subscription model without a subscription record was set up by an admin and is not paused.
 */
export async function assertSelling(conn: Conn, businessIds: readonly string[], mode: FinanceMode) {
  if (businessIds.length === 0) return;
  const subs = await conn
    .selectFrom('business_subscriptions as s')
    .innerJoin('billing_products as p', 'p.key', 's.plan_key')
    .select(['s.business_id', 's.status', 'p.modes', 's.created_at'])
    .where('s.business_id', 'in', [...businessIds])
    .where('s.started_at', 'is not', null)
    .orderBy('s.created_at', 'desc')
    .execute();
  for (const id of businessIds) {
    const latest = subs.find((s) => s.business_id === id);
    if (!latest) continue;
    const selling =
      (latest.status === 'active' || latest.status === 'past_due') && latest.modes.includes(mode);
    if (!selling) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'SELLER_PAUSED',
        'This business is not taking new orders or bookings right now.',
      );
    }
  }
}

async function rulesFor(
  conn: Conn,
  mode: FinanceMode,
  businessIds: readonly string[],
  at: Date,
): Promise<ServiceFeeRule[]> {
  const rows = await conn
    .selectFrom('service_fee_rules')
    .select([
      'id',
      'mode',
      'plan_key',
      'business_id',
      'category_id',
      'emirate',
      'fee_bps',
      'effective_at',
    ])
    .where('mode', '=', mode)
    .where('effective_at', '<=', at)
    .where((eb) =>
      eb.or([eb('business_id', 'is', null), eb('business_id', 'in', [...businessIds])]),
    )
    .execute();
  return rows.map((r) => ({
    id: r.id,
    mode: r.mode,
    planKey: r.plan_key,
    businessId: r.business_id,
    categoryId: r.category_id,
    emirate: r.emirate,
    feeBps: r.fee_bps,
    effectiveAt: r.effective_at,
  }));
}

export interface FeeLineInput {
  ref: string;
  categoryId: string | null;
  /** M-03: the price the customer sees for the line (VAT included), after business discounts,
   * without delivery, travel fees or tips. */
  baseFils: number;
}

export interface FeeLineResult {
  ref: string;
  ruleId: string | null;
  bps: number;
  baseFils: number;
  feeFils: number;
}

export interface SellerFee {
  model: PricingModelName;
  planKey: string | null;
  lines: FeeLineResult[];
  feeFils: number;
  vatBps: number;
  vatFils: number;
}

/**
 * The fee for each seller's lines. Legacy sellers get a zero fee. The optional minimum and
 * maximum (finance settings, 0 = off) apply per seller, so each earning carries its own fee and
 * refunds stay exact. VAT on the fee only once the platform is VAT registered (M-05).
 */
export async function serviceFees(
  conn: Conn,
  input: {
    mode: FinanceMode;
    at: Date;
    emirate: string | null;
    sellers: readonly { businessId: string; lines: readonly FeeLineInput[] }[];
  },
): Promise<Map<string, SellerFee>> {
  const ids = input.sellers.map((s) => s.businessId);
  const pricing = await pricingFor(conn, ids, input.at);
  const out = new Map<string, SellerFee>();
  const charged = input.sellers.filter((s) => pricing.get(s.businessId)?.model === 'subscription');
  await assertSelling(
    conn,
    charged.map((s) => s.businessId),
    input.mode,
  );
  for (const s of input.sellers) {
    if (pricing.get(s.businessId)?.model !== 'subscription') {
      out.set(s.businessId, {
        model: 'legacy_commission',
        planKey: null,
        lines: s.lines.map((l) => ({
          ref: l.ref,
          ruleId: null,
          bps: 0,
          baseFils: 0,
          feeFils: 0,
        })),
        feeFils: 0,
        vatBps: 0,
        vatFils: 0,
      });
    }
  }
  if (charged.length === 0) return out;
  const [rules, min, max, registered, vatRate] = await Promise.all([
    rulesFor(
      conn,
      input.mode,
      charged.map((s) => s.businessId),
      input.at,
    ),
    setting(conn, 'service_fee_min_fils', input.at),
    setting(conn, 'service_fee_max_fils', input.at),
    setting(conn, 'platform_vat_registered', input.at),
    setting(conn, 'commission_vat_bps', input.at),
  ]);
  const vatBps = registered === 1 ? vatRate : 0;
  const paths = new Map<string, string[]>();
  for (const s of charged) {
    const planKey = pricing.get(s.businessId)?.planKey ?? null;
    const picked = [];
    for (const l of s.lines) {
      const key = l.categoryId ?? '';
      if (!paths.has(key)) paths.set(key, await categoryPath(conn, l.categoryId));
      const rule = serviceFeeRuleFor(
        rules,
        {
          mode: input.mode,
          planKey,
          businessId: s.businessId,
          categoryPath: paths.get(key) ?? [],
          emirate: input.emirate,
        },
        input.at,
      );
      picked.push({ line: l, rule });
    }
    const fees = serviceFeesFor(
      picked.map((p) => ({ baseFils: p.line.baseFils, feeBps: p.rule?.feeBps ?? 0 })),
      { minFils: min > 0 ? min : null, maxFils: max > 0 ? max : null },
    );
    out.set(s.businessId, {
      model: 'subscription',
      planKey,
      lines: picked.map((p, i) => ({
        ref: p.line.ref,
        ruleId: p.rule?.id ?? null,
        bps: p.rule?.feeBps ?? 0,
        baseFils: p.line.baseFils,
        feeFils: fees.lineFees[i]!,
      })),
      feeFils: fees.totalFils,
      vatBps,
      vatFils:
        vatBps > 0 ? (applyBasisPoints(fils(fees.totalFils), vatBps, 'half_up') as number) : 0,
    });
  }
  return out;
}

/** The single rate to show the customer for a seller's fee (blended when lines differ). */
export function displayRateBps(fee: SellerFee): number {
  const base = fee.lines.reduce((t, l) => t + l.baseFils, 0);
  const rates = [...new Set(fee.lines.map((l) => l.bps))];
  if (rates.length === 1) return rates[0]!;
  return base > 0 ? Math.round((fee.feeFils * 10_000) / base) : 0;
}

/**
 * The service fee (and its VAT) a refund returns with the seller's amount (M-07, approved): in
 * proportion to the refunded item amount, never for delivery or travel; the refund that returns
 * the rest of the seller's money returns the rest of the fee, so no fils is stranded. Earlier
 * refunds still pending count as made, so two refunds at once never return the fee twice (the
 * payment row is locked by the caller).
 */
export async function serviceFeeForRefund(
  trx: Transaction<Database>,
  input: {
    paymentId: string;
    merchantOrderId: string | null;
    bookingId: string | null;
    /** The seller's part of the refund: items plus any delivery or travel. */
    merchantAmountFils: number;
    /** The delivery or travel part of it, if known. */
    nonCommissionableFils?: number | null;
  },
): Promise<{ feeFils: number; vatFils: number }> {
  let q = trx
    .selectFrom('merchant_earnings')
    .select([
      'gross_fils',
      'service_fee_base_fils',
      'service_fee_fils',
      'service_fee_vat_fils',
      'pricing_model',
    ]);
  if (input.bookingId) q = q.where('booking_id', '=', input.bookingId);
  else if (input.merchantOrderId) q = q.where('merchant_order_id', '=', input.merchantOrderId);
  else return { feeFils: 0, vatFils: 0 };
  const e = await q.executeTakeFirst();
  if (
    !e ||
    e.pricing_model !== 'subscription' ||
    e.service_fee_fils + e.service_fee_vat_fils === 0
  ) {
    return { feeFils: 0, vatFils: 0 };
  }
  let prior = trx
    .selectFrom('refunds')
    .select(['amount_fils', 'service_fee_fils', 'service_fee_vat_fils', 'non_commissionable_fils'])
    .where('payment_id', '=', input.paymentId)
    .where('status', 'in', ['pending', 'succeeded'])
    .where('reason', '!=', 'late_payment');
  if (input.merchantOrderId) prior = prior.where('merchant_order_id', '=', input.merchantOrderId);
  const rows = await prior.execute();
  const merchantBefore = rows.reduce(
    (t, r) => t + r.amount_fils - r.service_fee_fils - r.service_fee_vat_fils,
    0,
  );
  const baseBefore = Math.min(
    e.service_fee_base_fils,
    rows.reduce(
      (t, r) =>
        t +
        Math.max(
          0,
          r.amount_fils -
            r.service_fee_fils -
            r.service_fee_vat_fils -
            (r.non_commissionable_fils ?? 0),
        ),
      0,
    ),
  );
  const feeBefore = rows.reduce((t, r) => t + r.service_fee_fils, 0);
  const vatBefore = rows.reduce((t, r) => t + r.service_fee_vat_fils, 0);
  const feeLeft = Math.max(0, e.service_fee_fils - feeBefore);
  const vatLeft = Math.max(0, e.service_fee_vat_fils - vatBefore);
  // The last of the seller's money: the rest of the fee goes back with it.
  if (merchantBefore + input.merchantAmountFils >= e.gross_fils) {
    return { feeFils: feeLeft, vatFils: vatLeft };
  }
  const baseLeft = e.service_fee_base_fils - baseBefore;
  const refundBase = Math.min(
    baseLeft,
    Math.max(0, input.merchantAmountFils - (input.nonCommissionableFils ?? 0)),
  );
  if (refundBase <= 0 || feeLeft + vatLeft === 0) return { feeFils: 0, vatFils: 0 };
  const feeFils = serviceFeeRefund({
    lineBaseFils: e.service_fee_base_fils,
    lineFeeFils: e.service_fee_fils,
    baseRefundedFils: baseBefore,
    feeRefundedFils: Math.min(feeBefore, e.service_fee_fils),
    refundBaseFils: refundBase,
  });
  const vatFils = serviceFeeRefund({
    lineBaseFils: e.service_fee_base_fils,
    lineFeeFils: e.service_fee_vat_fils,
    baseRefundedFils: baseBefore,
    feeRefundedFils: Math.min(vatBefore, e.service_fee_vat_fils),
    refundBaseFils: refundBase,
  });
  return { feeFils: Math.min(feeFils, feeLeft), vatFils: Math.min(vatFils, vatLeft) };
}
