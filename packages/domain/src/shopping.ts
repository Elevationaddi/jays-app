/**
 * Personal shopper and luxury gifting (ADR-0049 section 7). Built behind the `personal_shopper`
 * and `luxury_gifting` switches, which stay off, and cannot be switched on in production, until
 * the founder authorizes the commercial launch.
 */
export const PERSONAL_SHOPPER_LAUNCH_APPROVED = false;

/** The subscription a shopper needs before seeing requests or quoting (M-section F). */
export const SHOPPER_PLAN_KEY = 'plan.personal_shopper';

/** How long a request stays open for quotes, and how long a quote is valid by default. */
export const SHOPPING_REQUEST_OPEN_DAYS = 14;
export const SHOPPING_QUOTE_DEFAULT_DAYS = 3;

export interface ShoppingQuoteInput {
  goodsFils: number;
  labourFils: number;
  arrangementFils: number;
  deliveryFils: number;
  /** Rates in force when the quote is made (finance settings). */
  feeBps: number;
  arrangementCommissionBps: number;
  labourCommissionBps: number;
}

const bps = (base: number, rate: number) => Math.round((base * rate) / 10_000);

/**
 * What the customer pays and what JOIE keeps. The 6% fee base is goods plus the shopper's
 * labour; delivery and the florist's arrangement are outside it. Example from the plan:
 * goods 5,000 + labour 350 = 5,350 × 6% = 321, so 5,671 before delivery.
 */
export function shoppingQuote(q: ShoppingQuoteInput) {
  const feeFils = bps(q.goodsFils + q.labourFils, q.feeBps);
  const arrangementCommissionFils = bps(q.arrangementFils, q.arrangementCommissionBps);
  const labourCommissionFils = bps(q.labourFils, q.labourCommissionBps);
  const totalFils = q.goodsFils + q.labourFils + q.arrangementFils + q.deliveryFils + feeFils;
  return {
    feeFils,
    arrangementCommissionFils,
    labourCommissionFils,
    totalFils,
    /** What JOIE would earn: the customer fee plus commissions paid by the shopper and florist. */
    platformFils: feeFils + arrangementCommissionFils + labourCommissionFils,
    shopperFils: q.labourFils - labourCommissionFils,
    floristFils: q.arrangementFils - arrangementCommissionFils,
  };
}
