import { applyBasisPoints, fils } from './money.js';

/**
 * Business subscriptions (ADR-0049 section 4; founder approval of 15 December 2026, M-08 to
 * M-10). Pure rules: periods, upgrade credit, annual refunds, grace notices and plan fit. Every
 * amount and day count comes from the catalogue or finance settings, never from here.
 */

/**
 * - pending: checkout started, first invoice not paid.
 * - active: paid for the current period (or inside the founding-business free period).
 * - past_due: the renewal was not paid by the period end; everything keeps working (grace).
 * - suspended: grace ended unpaid; new orders and bookings pause until the invoice is paid.
 * - canceled: ended at a period end because the business or an admin canceled it.
 * - expired: a checkout that was never paid and was replaced or voided.
 */
export const SUBSCRIPTION_STATUSES = [
  'pending',
  'active',
  'past_due',
  'suspended',
  'canceled',
  'expired',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Statuses that still grant the plan's features (grace keeps everything working). */
export const ENTITLED_STATUSES: readonly SubscriptionStatus[] = ['active', 'past_due'];
/** Statuses that are over: a new subscription can start. */
export const ENDED_STATUSES: readonly SubscriptionStatus[] = ['canceled', 'expired'];

export const SUBSCRIPTION_INTERVALS = ['month', 'year'] as const;
export type SubscriptionInterval = (typeof SUBSCRIPTION_INTERVALS)[number];

const DAY_MS = 86_400_000;

/**
 * The end of a period that starts at `start`: the same day and time one month or one year
 * later, clamped to the last day of a shorter month (31 January + 1 month = 28/29 February).
 */
export function periodEnd(start: Date, interval: SubscriptionInterval): Date {
  return addMonths(start, interval === 'year' ? 12 : 1);
}

export function plusDays(at: Date, days: number): Date {
  return new Date(at.getTime() + days * DAY_MS);
}

/** Share of `amountFils` for the unused part of a period at `at`, rounded half-up. */
export function unusedShare(amountFils: number, start: Date, end: Date, at: Date): number {
  const total = end.getTime() - start.getTime();
  if (total <= 0 || amountFils <= 0) return 0;
  const left = Math.min(Math.max(end.getTime() - at.getTime(), 0), total);
  // Integer arithmetic on milliseconds; amounts are far below 2^53 / total.
  return Math.floor((amountFils * left * 2 + total) / (total * 2));
}

/** VAT on a net amount, rounded half-up; zero while the platform is not registered (M-05). */
export function vatOnNet(netFils: number, vatBps: number, registered: boolean): number {
  return registered && netFils > 0 ? applyBasisPoints(fils(netFils), vatBps, 'half_up') : 0;
}

export interface PlanChoice {
  planKey: string;
  interval: SubscriptionInterval;
  /** The price of one period in force now, before VAT. */
  amountFils: number;
}

export type ChangeKind = 'same' | 'upgrade' | 'downgrade';

/**
 * M-08: an upgrade applies at once with the unused days credited; anything else waits for the
 * period end. A move is an upgrade when it costs more per month on the same interval, or when it
 * moves from monthly to annual at an annual price at least the monthly price. Annual to monthly
 * is always at the period end, so a credit can never exceed the new charge.
 */
export function changeKind(current: PlanChoice, next: PlanChoice): ChangeKind {
  if (current.planKey === next.planKey && current.interval === next.interval) return 'same';
  if (current.interval === next.interval) {
    return next.amountFils > current.amountFils ? 'upgrade' : 'downgrade';
  }
  if (current.interval === 'month' && next.interval === 'year') {
    return next.amountFils >= current.amountFils ? 'upgrade' : 'downgrade';
  }
  return 'downgrade';
}

/**
 * The charge for an immediate upgrade: the new period's price less the unused part of what was
 * paid for the current one (M-08, no cash refund). Never negative.
 */
export function upgradeCharge(input: {
  newAmountFils: number;
  paidForPeriodFils: number;
  periodStart: Date;
  periodEnd: Date;
  at: Date;
}): { creditFils: number; netFils: number } {
  const unused = unusedShare(input.paidForPeriodFils, input.periodStart, input.periodEnd, input.at);
  const creditFils = Math.min(unused, input.newAmountFils);
  return { creditFils, netFils: input.newAmountFils - creditFils };
}

/**
 * M-08: an annual plan canceled within the refund window gets the unused part back, in
 * proportion; after that nothing. Monthly plans are never refunded. Null: no refund.
 */
export function annualCancellationRefund(input: {
  interval: SubscriptionInterval;
  paidFils: number;
  periodStart: Date;
  periodEnd: Date;
  at: Date;
  windowDays: number;
}): number | null {
  if (input.interval !== 'year' || input.paidFils <= 0) return null;
  if (input.at.getTime() >= plusDays(input.periodStart, input.windowDays).getTime()) return null;
  const amount = unusedShare(input.paidFils, input.periodStart, input.periodEnd, input.at);
  return amount > 0 ? amount : null;
}

/**
 * The in-app notices during a grace period: on its first day, its middle and its last day
 * (7 days: days 0, 3 and 6). Each is sent once.
 */
export function graceNoticeDays(graceDays: number): number[] {
  if (graceDays <= 0) return [];
  return [...new Set([0, Math.floor((graceDays - 1) / 2), graceDays - 1])].sort((a, b) => a - b);
}

/** The grace day reached at `at` (0 on the day payment was missed). */
export function graceDay(graceStartedAt: Date, at: Date): number {
  return Math.floor((at.getTime() - graceStartedAt.getTime()) / DAY_MS);
}

export interface PlanFitInput {
  /** The modes the plan covers. */
  planModes: readonly string[];
  /** The modes the business runs today (active or being onboarded). */
  businessModes: readonly string[];
  /** Plan limits; null is unlimited. */
  teamAccounts: number | null;
  branches: number | null;
  /** What the business uses today. */
  activeTeamAccounts: number;
  activeBranches: number;
}

export type PlanFitProblem = 'mode_not_covered' | 'too_many_team_accounts' | 'too_many_branches';

/**
 * Whether a business fits a plan before it moves to it (Phase B 4.1: downgrades check that
 * listings and seats fit first). An empty list means it fits.
 */
export function planFitProblems(input: PlanFitInput): PlanFitProblem[] {
  const out: PlanFitProblem[] = [];
  if (input.businessModes.some((m) => !input.planModes.includes(m))) out.push('mode_not_covered');
  if (input.teamAccounts !== null && input.activeTeamAccounts > input.teamAccounts) {
    out.push('too_many_team_accounts');
  }
  if (input.branches !== null && input.activeBranches > input.branches) {
    out.push('too_many_branches');
  }
  return out;
}

/**
 * Monthly release of an annual prepayment from deferred revenue (Phase B 4.2): the amount to
 * have released after `monthsElapsed` of `months`, so rounding never loses a fil.
 */
export function releasedAfter(totalFils: number, months: number, monthsElapsed: number): number {
  if (months <= 0) return totalFils;
  const n = Math.min(Math.max(monthsElapsed, 0), months);
  return Math.floor((totalFils * n) / months);
}

/** Whole calendar months from `start` reached by `at`, at most `cap`. */
export function monthsElapsed(start: Date, at: Date, cap: number): number {
  let n = 0;
  while (n < cap && addMonths(start, n + 1).getTime() <= at.getTime()) n += 1;
  return n;
}

/** `start` plus whole months, clamped to the last day of a shorter month. */
export function addMonths(start: Date, months: number): Date {
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(start.getUTCDate(), lastDay),
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
      start.getUTCMilliseconds(),
    ),
  );
}
