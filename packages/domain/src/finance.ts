import { applyBasisPoints, fils, MoneyError } from './money.js';

/**
 * Money after capture (docs/05-workflows.md, payouts; ADR-0015). Pure rules: commission, fee rule
 * and setting lookup, refund allocation, balanced ledger postings, payout amounts and approvals.
 * All amounts are integer fils; rounding is stated explicitly (half-up, ADR-0007 D4 proposed).
 */

/**
 * D4: tax documents are drafts until a UAE tax professional approves the tax rules. Changing this
 * to true is a founder decision recorded in an ADR, never a configuration switch; every document
 * stores the value it was issued under.
 */
export const TAX_RULES_APPROVED = false;

/**
 * The platform's VAT registration number. Null until JAYS registers for VAT (D4); commission VAT
 * is only charged once `platform_vat_registered` is set, which also needs this number.
 */
export const PLATFORM_TRN: string | null = null;

/** Share of `vatTotal` that a refund of `amount` out of `gross` carries, capped at what is left. */
export function proportionalVat(vatTotal: number, amount: number, gross: number, left: number) {
  if (amount >= gross) return left;
  return proportional(vatTotal, amount, gross, left, false);
}

export const FINANCE_MODES = ['shop', 'services'] as const;
export type FinanceMode = (typeof FINANCE_MODES)[number];

export const LEDGER_ACCOUNTS = [
  'psp_clearing',
  'merchant_payable',
  'payouts_in_transit',
  'platform_commission',
  'platform_output_vat',
  'unallocated_receipts',
  /** What the payment provider kept as its processing fee when the platform bears it (A7). */
  'processing_fees',
  /** The customer-paid JOIE service fee (ADR-0049 section 3): platform revenue. */
  'platform_service_fee',
  /** Subscription fees earned by the platform (ADR-0049 section 4.2). */
  'subscription_revenue',
  /** Annual subscription prepayments not yet earned; released month by month. */
  'deferred_revenue',
  /** Manual bank transfers received from businesses for their invoices (M-01 option B). */
  'bank_receipts',
  /** Paid placements earned once they start (ADR-0049 section 5). */
  'advertising_revenue',
] as const;
export type LedgerAccount = (typeof LEDGER_ACCOUNTS)[number];

/** Accounts that belong to one business. */
export const BUSINESS_ACCOUNTS: readonly LedgerAccount[] = [
  'merchant_payable',
  'payouts_in_transit',
];

export const FINANCE_SETTING_KEYS = [
  'refund_approval_threshold_fils',
  'payout_dispute_window_days',
  'payout_minimum_fils',
  'platform_vat_registered',
  'commission_vat_bps',
  'payout_weekday',
  /** Payment processing fee schedule (founder decision A7, 3 December 2026). */
  'processing_fee_bps',
  'processing_fee_fixed_fils',
  /** Who bears the processing fee: 0 = JAYS, 1 = the merchant. Final allocation pending approval. */
  'processing_fee_bearer',
  /** Per-order service fee minimum and maximum (ADR-0049 3.1). 0 = off, the approved default. */
  'service_fee_min_fils',
  'service_fee_max_fils',
  /** Subscriptions (ADR-0049 4.1; M-08, M-09). Approved defaults: 7, 7, 30 and 14 days. */
  'subscription_grace_days',
  'subscription_invoice_lead_days',
  'founding_offer_days',
  'annual_refund_window_days',
  /**
   * Personal shopper and luxury gifting (ADR-0049 section 7, approved 15 December 2026): 6%
   * customer fee on goods and labour, AED 3,000 goods limit per request at launch (M-14), 10%
   * commission on florist arrangements, and commission on shopper labour configurable and off.
   */
  'shopper_service_fee_bps',
  'shopper_goods_limit_fils',
  'gift_arrangement_commission_bps',
  'shopper_labour_commission_bps',
] as const;
export type FinanceSettingKey = (typeof FINANCE_SETTING_KEYS)[number];

/**
 * Used when no setting row is in force. Proposed defaults, not founder-approved (ADR-0007 D6):
 * refunds above AED 500 need a second approver; payouts wait 7 days after completion or
 * delivery; no minimum payout.
 */
export const FINANCE_SETTING_DEFAULTS: Record<FinanceSettingKey, number> = {
  refund_approval_threshold_fils: 50_000,
  payout_dispute_window_days: 7,
  payout_minimum_fils: 0,
  // D4: VAT on commission only once the platform is VAT registered (proposed; needs a UAE tax
  // professional before any production use).
  platform_vat_registered: 0,
  commission_vat_bps: 500,
  // D6: weekly payouts, ISO weekday (1 = Monday).
  payout_weekday: 1,
  // A7: no fee until a schedule is configured; the simulated provider charges what is set here.
  processing_fee_bps: 0,
  processing_fee_fixed_fils: 0,
  processing_fee_bearer: 0,
  service_fee_min_fils: 0,
  service_fee_max_fils: 0,
  subscription_grace_days: 7,
  subscription_invoice_lead_days: 7,
  founding_offer_days: 30,
  annual_refund_window_days: 14,
  shopper_service_fee_bps: 600,
  shopper_goods_limit_fils: 300_000,
  gift_arrangement_commission_bps: 1_000,
  shopper_labour_commission_bps: 0,
};

export const FINANCE_SETTING_LIMITS: Record<FinanceSettingKey, { min: number; max: number }> = {
  refund_approval_threshold_fils: { min: 0, max: 100_000_000 },
  payout_dispute_window_days: { min: 0, max: 120 },
  payout_minimum_fils: { min: 0, max: 100_000_000 },
  platform_vat_registered: { min: 0, max: 1 },
  commission_vat_bps: { min: 0, max: 10_000 },
  payout_weekday: { min: 1, max: 7 },
  processing_fee_bps: { min: 0, max: 1_000 },
  processing_fee_fixed_fils: { min: 0, max: 1_000 },
  processing_fee_bearer: { min: 0, max: 1 },
  service_fee_min_fils: { min: 0, max: 1_000_000 },
  service_fee_max_fils: { min: 0, max: 10_000_000 },
  subscription_grace_days: { min: 0, max: 30 },
  subscription_invoice_lead_days: { min: 0, max: 30 },
  founding_offer_days: { min: 0, max: 90 },
  annual_refund_window_days: { min: 0, max: 60 },
  shopper_service_fee_bps: { min: 0, max: 3_000 },
  shopper_goods_limit_fils: { min: 0, max: 10_000_000 },
  gift_arrangement_commission_bps: { min: 0, max: 5_000 },
  shopper_labour_commission_bps: { min: 0, max: 5_000 },
};

export interface EffectiveRow {
  effectiveAt: Date;
}

/** The row in force at `at`: the latest one whose effective time is not after `at`. */
export function inForce<T extends EffectiveRow>(rows: readonly T[], at: Date): T | undefined {
  let best: T | undefined;
  for (const row of rows) {
    if (row.effectiveAt.getTime() > at.getTime()) continue;
    if (!best || row.effectiveAt.getTime() > best.effectiveAt.getTime()) best = row;
  }
  return best;
}

export interface FeeRule extends EffectiveRow {
  id: string;
  mode: FinanceMode;
  businessId: string | null;
  /** Null applies to every category. */
  categoryId?: string | null;
  commissionBps: number;
}

/**
 * The commission rule for a sale at a time (D2). `mode` is the transaction type (product sale or
 * booking). `categoryPath` is the item's category and its ancestors, nearest first. The most
 * specific rule wins: business and category, then business, then category, then the platform
 * default. Within each level, the nearer category wins, then the latest rule in force. No rule
 * means no commission.
 */
export function feeRuleFor(
  rules: readonly FeeRule[],
  mode: FinanceMode,
  businessId: string,
  at: Date,
  categoryPath: readonly string[] = [],
): FeeRule | undefined {
  const forMode = rules.filter((r) => r.mode === mode);
  const pick = (business: string | null, category: string | null) =>
    inForce(
      forMode.filter((r) => r.businessId === business && (r.categoryId ?? null) === category),
      at,
    );
  const byCategory = (business: string | null) => {
    for (const c of categoryPath) {
      const rule = pick(business, c);
      if (rule) return rule;
    }
    return undefined;
  };
  return byCategory(businessId) ?? pick(businessId, null) ?? byCategory(null) ?? pick(null, null);
}

/** VAT the platform charges the merchant on its commission (D4); zero unless registered. */
export function commissionVatFor(commissionFils: number, vatBps: number, registered: boolean) {
  return registered ? applyBasisPoints(fils(commissionFils), vatBps, 'half_up') : 0;
}

export function settingAt(
  rows: readonly (EffectiveRow & { key: FinanceSettingKey; value: number })[],
  key: FinanceSettingKey,
  at: Date,
): number {
  return (
    inForce(
      rows.filter((r) => r.key === key),
      at,
    )?.value ?? FINANCE_SETTING_DEFAULTS[key]
  );
}

/** Commission on the commissionable base, rounded half-up. */
export function commissionFor(baseFils: number, bps: number): number {
  return applyBasisPoints(fils(baseFils), bps, 'half_up');
}

export interface Earning {
  grossFils: number;
  commissionFils: number;
  refundedFils: number;
  commissionRefundedFils: number;
  /** VAT on the commission, charged to the merchant (D4). */
  commissionVatFils?: number;
  commissionVatRefundedFils?: number;
  /**
   * The part of the gross that carries no commission: a booking's travel fee or an order's
   * delivery charge, VAT included (ADR-0025, ADR-0027). Defaults to none.
   */
  nonCommissionableFils?: number;
  nonCommissionableRefundedFils?: number;
  /** The processing fee the merchant bears on this earning (A7); never returned on a refund. */
  merchantFeeFils?: number;
}

/**
 * What the merchant is owed from one earning after refunds and any processing fee they bear.
 * Negative only when a merchant-borne fee outlives a full refund; payouts net it off.
 */
export function netOf(e: Earning): number {
  const vat = (e.commissionVatFils ?? 0) - (e.commissionVatRefundedFils ?? 0);
  return (
    e.grossFils -
    e.commissionFils -
    (e.refundedFils - e.commissionRefundedFils) -
    vat -
    (e.merchantFeeFils ?? 0)
  );
}

export type FeeBearer = 'platform' | 'merchant';

/**
 * A payment's processing fee (A7): `bps` of the amount, rounded half-up, plus a fixed part,
 * never more than the amount itself.
 */
export function processingFeeFor(amountFils: number, bps: number, fixedFils: number): number {
  if (amountFils <= 0) return 0;
  return Math.min(amountFils, applyBasisPoints(fils(amountFils), bps, 'half_up') + fixedFils);
}

/**
 * Splits one payment's fee across its earnings in proportion to their gross (largest remainder),
 * so a multi-business order's shares always add up to the fee the provider charged.
 */
export function allocateFee(feeFils: number, grosses: readonly number[]): number[] {
  const total = grosses.reduce((t, g) => t + g, 0);
  if (feeFils <= 0 || total <= 0) return grosses.map(() => 0);
  const exact = grosses.map((g) => (BigInt(feeFils) * BigInt(g)) / BigInt(total));
  const shares = exact.map(Number);
  let left = feeFils - shares.reduce((t, s) => t + s, 0);
  const order = grosses
    .map((g, i) => ({ i, rem: (BigInt(feeFils) * BigInt(g)) % BigInt(total) }))
    .sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i]! += 1;
    left -= 1;
  }
  return shares;
}

/** `part` of `total` in proportion to `amount / gross`, rounded half-up, capped at `left`. */
function proportional(total: number, amount: number, gross: number, left: number, last: boolean) {
  if (last) return left;
  const numerator = BigInt(total) * BigInt(amount);
  const denominator = BigInt(gross);
  const q = numerator / denominator;
  const r = numerator % denominator;
  return Math.min(Number(r * 2n >= denominator ? q + 1n : q), left);
}

/**
 * Splits a refund of `amountFils` against an earning into the merchant's share and the
 * platform's commission share.
 *
 * The refund first takes the travel or delivery part the caller names (`nonCommissionableFils`,
 * capped at what is left of it), which returns no commission. A caller that cannot say (an
 * admin refund of an amount, a chargeback) gets the earning's own mix: the non-commissionable
 * share in proportion to the gross, rounded down. The rest is commissionable and
 * returns commission in proportion to the commissionable gross (ADR-0015, ADR-0027); if it is
 * more than the commissionable amount left, the excess comes from the non-commissionable part.
 * The refund that empties the commissionable part returns whatever commission is left, so
 * rounding never strands a fils.
 */
export function allocateRefund(
  e: Earning,
  amountFils: number,
  options: { nonCommissionableFils?: number | null } = {},
) {
  if (!Number.isSafeInteger(amountFils) || amountFils <= 0) {
    throw new MoneyError(`Refund must be a positive whole number of fils, got ${amountFils}`);
  }
  const remaining = e.grossFils - e.refundedFils;
  if (amountFils > remaining) {
    throw new MoneyError(`Refund of ${amountFils} exceeds the ${remaining} fils left to refund`);
  }
  const ncGross = e.nonCommissionableFils ?? 0;
  const ncLeft = ncGross - (e.nonCommissionableRefundedFils ?? 0);
  const commissionableGross = e.grossFils - ncGross;
  const commissionableLeft = remaining - ncLeft;
  const named = options.nonCommissionableFils;
  const requested =
    named === undefined || named === null
      ? Number((BigInt(amountFils) * BigInt(ncGross)) / BigInt(e.grossFils))
      : Math.max(0, Math.min(named, amountFils));
  let nonCommissionable = Math.min(requested, ncLeft);
  let commissionable = amountFils - nonCommissionable;
  if (commissionable > commissionableLeft) {
    nonCommissionable += commissionable - commissionableLeft;
    commissionable = commissionableLeft;
  }
  const last = commissionable > 0 && commissionable === commissionableLeft;
  const commission =
    commissionable === 0
      ? 0
      : proportional(
          e.commissionFils,
          commissionable,
          commissionableGross,
          e.commissionFils - e.commissionRefundedFils,
          last,
        );
  const vatTotal = e.commissionVatFils ?? 0;
  const vat =
    commissionable === 0
      ? 0
      : proportional(
          vatTotal,
          commissionable,
          commissionableGross,
          vatTotal - (e.commissionVatRefundedFils ?? 0),
          last,
        );
  return {
    merchantFils: amountFils - commission - vat,
    commissionFils: commission,
    vatFils: vat,
    nonCommissionableFils: nonCommissionable,
  };
}

export interface LedgerLine {
  account: LedgerAccount;
  businessId: string | null;
  debitFils: number;
  creditFils: number;
}

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerError';
  }
}

/**
 * Checks a posting before it reaches the database (which checks again at commit): positive
 * whole amounts on one side only, business accounts carry a business, debits equal credits.
 * Zero-amount lines are dropped.
 */
export function balanced(lines: readonly LedgerLine[]): LedgerLine[] {
  const kept = lines.filter((l) => l.debitFils !== 0 || l.creditFils !== 0);
  let debits = 0;
  let credits = 0;
  for (const l of kept) {
    if (
      !Number.isSafeInteger(l.debitFils) ||
      !Number.isSafeInteger(l.creditFils) ||
      l.debitFils < 0 ||
      l.creditFils < 0 ||
      (l.debitFils > 0 && l.creditFils > 0)
    ) {
      throw new LedgerError(`Invalid ledger line for ${l.account}`);
    }
    if (BUSINESS_ACCOUNTS.includes(l.account) !== (l.businessId !== null)) {
      throw new LedgerError(`${l.account} needs a business only when it is a business account`);
    }
    debits += l.debitFils;
    credits += l.creditFils;
  }
  if (kept.length < 2 || debits !== credits) {
    throw new LedgerError(`Unbalanced posting: debits ${debits}, credits ${credits}`);
  }
  return kept;
}

const dr = (account: LedgerAccount, businessId: string | null, amount: number): LedgerLine => ({
  account,
  businessId,
  debitFils: amount,
  creditFils: 0,
});
const cr = (account: LedgerAccount, businessId: string | null, amount: number): LedgerLine => ({
  account,
  businessId,
  debitFils: 0,
  creditFils: amount,
});

/** Postings for each money movement. Every one balances by construction. */
export const postings = {
  /** A paid suborder or booking: the money sits at the provider, owed to merchant and platform. */
  capture: (businessId: string, grossFils: number, commissionFils: number, vatFils = 0) =>
    balanced([
      dr('psp_clearing', null, grossFils),
      cr('merchant_payable', businessId, grossFils - commissionFils - vatFils),
      cr('platform_commission', null, commissionFils),
      cr('platform_output_vat', null, vatFils),
    ]),
  /** A payment that arrived after its order or hold ended; it is refunded automatically. */
  lateCapture: (amountFils: number) =>
    balanced([dr('psp_clearing', null, amountFils), cr('unallocated_receipts', null, amountFils)]),
  lateRefund: (amountFils: number) =>
    balanced([dr('unallocated_receipts', null, amountFils), cr('psp_clearing', null, amountFils)]),
  /**
   * The customer-paid service fee on a captured suborder or booking (ADR-0049 3.3): the money
   * sits at the provider, owed to the platform, with VAT on the fee once registered.
   */
  serviceFee: (feeFils: number, vatFils = 0) =>
    balanced([
      dr('psp_clearing', null, feeFils + vatFils),
      cr('platform_service_fee', null, feeFils),
      cr('platform_output_vat', null, vatFils),
    ]),
  /**
   * A refund or lost dispute, split between the merchant and the commission, plus the service
   * fee (and its VAT) returned with it.
   */
  reversal: (
    businessId: string,
    split: {
      merchantFils: number;
      commissionFils: number;
      vatFils?: number;
      serviceFeeFils?: number;
      serviceFeeVatFils?: number;
    },
  ) =>
    balanced([
      dr('merchant_payable', businessId, split.merchantFils),
      dr('platform_commission', null, split.commissionFils),
      dr('platform_output_vat', null, (split.vatFils ?? 0) + (split.serviceFeeVatFils ?? 0)),
      dr('platform_service_fee', null, split.serviceFeeFils ?? 0),
      cr(
        'psp_clearing',
        null,
        split.merchantFils +
          split.commissionFils +
          (split.vatFils ?? 0) +
          (split.serviceFeeFils ?? 0) +
          (split.serviceFeeVatFils ?? 0),
      ),
    ]),
  /**
   * The provider keeps its processing fee out of the captured money (A7): the merchant's payable
   * or the platform's fee expense carries it, depending on who bears it.
   */
  processingFee: (businessId: string, feeFils: number, bearer: FeeBearer) =>
    balanced([
      bearer === 'merchant'
        ? dr('merchant_payable', businessId, feeFils)
        : dr('processing_fees', null, feeFils),
      cr('psp_clearing', null, feeFils),
    ]),
  /**
   * A paid subscription invoice (ADR-0049 4.2): the money sits at the provider or in the bank;
   * monthly fees are earned now, annual prepayments are deferred and released monthly.
   */
  subscriptionPayment: (input: {
    via: 'psp' | 'bank';
    netFils: number;
    vatFils: number;
    deferred: boolean;
  }) =>
    balanced([
      dr(
        input.via === 'psp' ? 'psp_clearing' : 'bank_receipts',
        null,
        input.netFils + input.vatFils,
      ),
      cr(input.deferred ? 'deferred_revenue' : 'subscription_revenue', null, input.netFils),
      cr('platform_output_vat', null, input.vatFils),
    ]),
  /** A paid placement starts: its prepayment becomes advertising revenue. */
  adRelease: (amountFils: number) =>
    balanced([
      dr('deferred_revenue', null, amountFils),
      cr('advertising_revenue', null, amountFils),
    ]),
  /** One month of an annual prepayment becomes revenue. */
  subscriptionRelease: (amountFils: number) =>
    balanced([
      dr('deferred_revenue', null, amountFils),
      cr('subscription_revenue', null, amountFils),
    ]),
  /** A subscription refund (M-08 annual window): undeferred first, then earned revenue. */
  subscriptionRefund: (input: {
    via: 'psp' | 'bank';
    fromDeferredFils: number;
    fromRevenueFils: number;
    vatFils: number;
  }) =>
    balanced([
      dr('deferred_revenue', null, input.fromDeferredFils),
      dr('subscription_revenue', null, input.fromRevenueFils),
      dr('platform_output_vat', null, input.vatFils),
      cr(
        input.via === 'psp' ? 'psp_clearing' : 'bank_receipts',
        null,
        input.fromDeferredFils + input.fromRevenueFils + input.vatFils,
      ),
    ]),
  payoutInitiated: (businessId: string, amountFils: number) =>
    balanced([
      dr('merchant_payable', businessId, amountFils),
      cr('payouts_in_transit', businessId, amountFils),
    ]),
  payoutPaid: (businessId: string, amountFils: number) =>
    balanced([
      dr('payouts_in_transit', businessId, amountFils),
      cr('psp_clearing', null, amountFils),
    ]),
  payoutFailed: (businessId: string, amountFils: number) =>
    balanced([
      dr('payouts_in_transit', businessId, amountFils),
      cr('merchant_payable', businessId, amountFils),
    ]),
};

/**
 * How much to pay a business now: the eligible net, capped by the ledger balance it is owed
 * (a negative carry from a chargeback or a refund after payout reduces it). Null when nothing
 * should be paid (nothing owed, or below the minimum).
 */
export function payoutAmount(input: {
  eligibleNetFils: number;
  payableBalanceFils: number;
  minimumFils: number;
}): number | null {
  const amount = Math.min(input.eligibleNetFils, input.payableBalanceFils);
  if (amount <= 0 || amount < input.minimumFils) return null;
  return amount;
}

/** Whether a refund request needs a second, different approver (docs/04-admin.md, T16). */
export function needsSecondApproval(amountFils: number, thresholdFils: number): boolean {
  return amountFils > thresholdFils;
}

export type ApprovalCheck =
  { ok: true } | { ok: false; reason: 'SAME_APPROVER' | 'ALREADY_DECIDED' | 'NO_APPROVAL_NEEDED' };

export function canApproveRefund(input: {
  requestedBy: string;
  approver: string;
  status: 'pending_approval' | 'approved' | 'rejected';
  needsSecondApproval: boolean;
}): ApprovalCheck {
  if (input.status !== 'pending_approval') return { ok: false, reason: 'ALREADY_DECIDED' };
  if (!input.needsSecondApproval) return { ok: false, reason: 'NO_APPROVAL_NEEDED' };
  if (input.requestedBy === input.approver) return { ok: false, reason: 'SAME_APPROVER' };
  return { ok: true };
}

/** Payment status after its refunds change (docs/05-workflows.md: paid -> partially_refunded/refunded). */
export function paymentStatusAfterRefunds(input: {
  capturedFils: number;
  succeededFils: number;
  pendingCount: number;
  failedWithoutSuccess: boolean;
}): 'succeeded' | 'refund_pending' | 'partially_refunded' | 'refunded' | 'refund_failed' {
  if (input.pendingCount > 0) return 'refund_pending';
  if (input.succeededFils >= input.capturedFils) return 'refunded';
  if (input.succeededFils > 0) return 'partially_refunded';
  if (input.failedWithoutSuccess) return 'refund_failed';
  return 'succeeded';
}
