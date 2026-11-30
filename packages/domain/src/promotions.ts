/**
 * Seller-funded promotion codes (ADR-0042). Pure rules: whether a code can be used, how much it
 * takes off, and how a discount is spread over lines. Amounts are integer fils.
 */
export interface PromoRule {
  discountType: 'percent' | 'fixed';
  /** Whole percent (1 to 90) or fils. */
  discountValue: number;
  maxDiscountFils: number | null;
  minSubtotalFils: number;
  /**
   * ADR-0043: when set, only these products' lines are discounted (and count toward the
   * minimum). Undefined or null means every product line of the business.
   */
  eligibleProductIds?: readonly string[] | null;
}

export type PromoRefusal =
  | 'NOT_FOUND'
  | 'NOT_STARTED'
  | 'EXPIRED'
  | 'PAUSED'
  | 'WRONG_MODE'
  | 'MIN_SUBTOTAL'
  | 'USAGE_LIMIT'
  | 'CUSTOMER_LIMIT'
  | 'NOT_ELIGIBLE'
  | 'FIRST_PURCHASE_ONLY';

/** Codes are case-insensitive for customers and stored upper case. */
export function normalizePromoCode(input: string): string {
  return input.trim().toUpperCase();
}

export const PROMO_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,23}$/;

/**
 * The discount on an eligible subtotal: never more than the subtotal, never negative, zero below
 * the minimum. Percent rounds down, so the customer never gets a fil more than advertised.
 */
export function promoDiscountFils(rule: PromoRule, eligibleSubtotalFils: number): number {
  if (!Number.isSafeInteger(eligibleSubtotalFils) || eligibleSubtotalFils <= 0) return 0;
  if (eligibleSubtotalFils < rule.minSubtotalFils) return 0;
  const raw =
    rule.discountType === 'percent'
      ? Math.floor((eligibleSubtotalFils * Math.min(rule.discountValue, 90)) / 100)
      : rule.discountValue;
  const capped = rule.maxDiscountFils === null ? raw : Math.min(raw, rule.maxDiscountFils);
  return Math.max(0, Math.min(capped, eligibleSubtotalFils));
}

/**
 * Spreads a discount over line amounts in proportion, largest remainder first, so the parts add
 * up exactly to the discount and no line goes below zero.
 */
export function allocateDiscount(amounts: readonly number[], discountFils: number): number[] {
  const total = amounts.reduce((a, b) => a + b, 0);
  if (discountFils <= 0 || total <= 0) return amounts.map(() => 0);
  const d = Math.min(discountFils, total);
  const exact = amounts.map((a) => (a * d) / total);
  const parts = exact.map(Math.floor);
  let left = d - parts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, r: e - Math.floor(e) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) {
    if (left === 0) break;
    if ((parts[i] as number) < (amounts[i] as number)) {
      parts[i] = (parts[i] as number) + 1;
      left -= 1;
    }
  }
  return parts;
}

/** Why a code cannot be used now, or null when it can (usage counts are checked separately). */
export function promoRefusal(
  code: {
    status: 'active' | 'paused' | 'ended';
    startsAt: Date;
    endsAt: Date;
    appliesTo: 'products' | 'services' | 'both';
  },
  mode: 'products' | 'services',
  now: Date,
): PromoRefusal | null {
  if (code.status === 'paused') return 'PAUSED';
  if (code.status === 'ended' || now >= code.endsAt) return 'EXPIRED';
  if (now < code.startsAt) return 'NOT_STARTED';
  if (code.appliesTo !== 'both' && code.appliesTo !== mode) return 'WRONG_MODE';
  return null;
}

/** Customer-facing wording for each refusal (English; the apps translate by code). */
export const PROMO_REFUSAL_MESSAGES: Record<PromoRefusal, string> = {
  NOT_FOUND: 'That code is not valid.',
  NOT_STARTED: 'That code is not active yet.',
  EXPIRED: 'That code has expired.',
  PAUSED: 'That code is not available right now.',
  WRONG_MODE: 'That code cannot be used here.',
  MIN_SUBTOTAL: 'Your order is below the minimum for this code.',
  USAGE_LIMIT: 'That code has been fully used.',
  CUSTOMER_LIMIT: 'You have already used this code.',
  NOT_ELIGIBLE: 'That code does not apply to these items.',
  FIRST_PURCHASE_ONLY: 'That code is only for your first purchase with this business.',
};

/** Whether a line can take the code's discount (ADR-0043). */
export function promoCoversProduct(rule: PromoRule, productId: string): boolean {
  return !rule.eligibleProductIds || rule.eligibleProductIds.includes(productId);
}

/** Great-circle distance in metres (haversine), for location-based discovery. */
export function distanceMetres(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h))));
}
