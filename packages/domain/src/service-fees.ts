import type { FinanceMode } from './finance.js';
import { allocateFee } from './finance.js';
import { applyBasisPoints, fils, MoneyError } from './money.js';

/**
 * The customer-paid platform service fee (ADR-0049 section 3; founder approval of 15 December
 * 2026, decisions M-03, M-06, M-07). Pure rules: which rule applies to a line, the fee per line,
 * the optional per-order minimum and maximum, and how a refund returns the fee.
 *
 * The fee is added to what the customer pays. The merchant keeps the full item price; the old
 * merchant commission is never charged on the same sale (a business is either on the legacy
 * commission model or on the subscription model, never both).
 */

export const PRICING_MODELS = ['legacy_commission', 'subscription'] as const;
export type PricingModel = (typeof PRICING_MODELS)[number];

export interface ServiceFeeRule {
  id: string;
  mode: FinanceMode;
  /** Null: any plan. */
  planKey: string | null;
  /** Null: any business. */
  businessId: string | null;
  /** Null: any category. A category rule also covers its subcategories. */
  categoryId: string | null;
  /** Null: any emirate. The branch emirate for services, the delivery emirate for products. */
  emirate: string | null;
  feeBps: number;
  effectiveAt: Date;
}

export interface ServiceFeeLineContext {
  mode: FinanceMode;
  planKey: string | null;
  businessId: string;
  /** The line's category and its ancestors, nearest first. */
  categoryPath: readonly string[];
  emirate: string | null;
}

function latest<T extends { effectiveAt: Date }>(rows: readonly T[], at: Date): T | undefined {
  let best: T | undefined;
  for (const r of rows) {
    if (r.effectiveAt.getTime() > at.getTime()) continue;
    if (!best || r.effectiveAt.getTime() > best.effectiveAt.getTime()) best = r;
  }
  return best;
}

/**
 * The rule for one line at a time (M-06, approved). Most specific first:
 * 1. business + category, 2. business, 3. plan + category, 4. category, 5. emirate,
 * 6. plan + mode, 7. platform + mode. Within a category level the nearest category wins, then
 * the latest rule in force. No rule means no fee.
 */
export function serviceFeeRuleFor(
  rules: readonly ServiceFeeRule[],
  ctx: ServiceFeeLineContext,
  at: Date,
): ServiceFeeRule | undefined {
  const forMode = rules.filter((r) => r.mode === ctx.mode);
  const pick = (want: {
    plan?: string | null;
    business?: string | null;
    category?: string | null;
    emirate?: string | null;
  }) =>
    latest(
      forMode.filter(
        (r) =>
          r.planKey === (want.plan ?? null) &&
          r.businessId === (want.business ?? null) &&
          r.categoryId === (want.category ?? null) &&
          r.emirate === (want.emirate ?? null),
      ),
      at,
    );
  const byCategory = (base: { plan?: string | null; business?: string | null }) => {
    for (const c of ctx.categoryPath) {
      const rule = pick({ ...base, category: c });
      if (rule) return rule;
    }
    return undefined;
  };
  return (
    byCategory({ business: ctx.businessId }) ??
    pick({ business: ctx.businessId }) ??
    (ctx.planKey ? byCategory({ plan: ctx.planKey }) : undefined) ??
    byCategory({}) ??
    (ctx.emirate ? pick({ emirate: ctx.emirate }) : undefined) ??
    (ctx.planKey ? pick({ plan: ctx.planKey }) : undefined) ??
    pick({})
  );
}

export interface ServiceFeeLine {
  /** The fee base (M-03): the price the customer sees for the line, after business discounts,
   * without delivery, travel fees or tips. */
  baseFils: number;
  feeBps: number;
}

/**
 * The fee on each line (half-up), then the optional per-order minimum and maximum (both off
 * unless finance sets them). An adjustment is spread over the lines in proportion to their base,
 * so the line fees always add up to the order fee and refunds stay exact.
 */
export function serviceFeesFor(
  lines: readonly ServiceFeeLine[],
  limits: { minFils: number | null; maxFils: number | null } = { minFils: null, maxFils: null },
): { lineFees: number[]; totalFils: number } {
  for (const l of lines) {
    if (!Number.isSafeInteger(l.baseFils) || l.baseFils < 0) {
      throw new MoneyError(`Fee base must be whole non-negative fils, got ${l.baseFils}`);
    }
    if (!Number.isSafeInteger(l.feeBps) || l.feeBps < 0 || l.feeBps > 10_000) {
      throw new MoneyError(`Fee rate must be 0 to 10,000 bps, got ${l.feeBps}`);
    }
  }
  const raw = lines.map((l) => applyBasisPoints(fils(l.baseFils), l.feeBps, 'half_up') as number);
  const rawTotal = raw.reduce((t, x) => t + x, 0);
  let target = rawTotal;
  // A minimum applies only to lines that carry a fee at all (a fee-free order stays fee-free).
  if (limits.minFils !== null && rawTotal > 0 && target < limits.minFils) target = limits.minFils;
  if (limits.maxFils !== null && target > limits.maxFils) target = limits.maxFils;
  if (target === rawTotal) return { lineFees: raw, totalFils: rawTotal };
  const weights = lines.map((l, i) => (raw[i]! > 0 ? l.baseFils : 0));
  return { lineFees: allocateFee(target, weights), totalFils: target };
}

/**
 * The fee a refund returns (M-07, approved): in proportion to the refunded item amount, rounded
 * half-up; the refund that empties the line returns whatever fee is left, so no fils is stranded.
 */
export function serviceFeeRefund(input: {
  lineBaseFils: number;
  lineFeeFils: number;
  baseRefundedFils: number;
  feeRefundedFils: number;
  refundBaseFils: number;
}): number {
  const baseLeft = input.lineBaseFils - input.baseRefundedFils;
  const feeLeft = input.lineFeeFils - input.feeRefundedFils;
  if (!Number.isSafeInteger(input.refundBaseFils) || input.refundBaseFils <= 0) {
    throw new MoneyError(`Refund must be positive whole fils, got ${input.refundBaseFils}`);
  }
  if (input.refundBaseFils > baseLeft) {
    throw new MoneyError(`Refund of ${input.refundBaseFils} exceeds the ${baseLeft} fils left`);
  }
  if (input.refundBaseFils === baseLeft || input.lineBaseFils === 0) return feeLeft;
  const num = BigInt(input.lineFeeFils) * BigInt(input.refundBaseFils);
  const den = BigInt(input.lineBaseFils);
  const q = num / den;
  const share = Number((num % den) * 2n >= den ? q + 1n : q);
  return Math.min(share, feeLeft);
}

/**
 * A sale is charged either the legacy commission or the customer fee, never both (ADR-0049
 * principle 3). The pricing model in force at the quote time decides, and the order snapshot
 * keeps it even if the business switches before payment.
 */
export function pricingModelAt(
  history: readonly { model: PricingModel; effectiveAt: Date }[],
  at: Date,
): PricingModel {
  return latest(history, at)?.model ?? 'legacy_commission';
}

/**
 * The fee a single refund of a sale returns when nothing was refunded before (a booking
 * cancellation): the whole fee when the whole price comes back, else in proportion to the
 * item part returned (travel and delivery excluded). Used to show the customer what a
 * cancellation would return.
 */
export function serviceFeeForFirstRefund(input: {
  priceFils: number;
  feeBaseFils: number;
  feeFils: number;
  refundFils: number;
  nonItemFils: number;
}): number {
  if (input.feeFils === 0 || input.refundFils <= 0) return 0;
  if (input.refundFils >= input.priceFils) return input.feeFils;
  const base = Math.min(input.feeBaseFils, Math.max(0, input.refundFils - input.nonItemFils));
  if (base === 0) return 0;
  return serviceFeeRefund({
    lineBaseFils: input.feeBaseFils,
    lineFeeFils: input.feeFils,
    baseRefundedFils: 0,
    feeRefundedFils: 0,
    refundBaseFils: base,
  });
}

/**
 * False until the founder approves moving production businesses off the legacy commission
 * (ADR-0049 3.5). While false, production refuses to switch a business to the subscription model;
 * staging may switch demo businesses for testing.
 */
export const SUBSCRIPTION_CUTOVER_APPROVED = false;
