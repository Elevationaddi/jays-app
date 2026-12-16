import { z } from 'zod';

/**
 * Platform revenue analytics for the admin console (ADR-0049 section 8, C6). Amounts are integer
 * fils in AED before VAT. On staging every figure comes from simulated payments.
 */

const localized = z.object({ en: z.string(), ar: z.string() });
const fils = z.number().int();

export const revenueQuerySchema = z.strictObject({
  /** Inclusive local dates (Asia/Dubai). Defaults to the last 30 days. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
export type RevenueQuery = z.infer<typeof revenueQuerySchema>;

export const platformRevenueSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  /**
   * Revenue earned in the range, from the ledger: legacy commission net of refunds, the customer
   * service fee net of refunds, plans and add-ons as they are earned (annual plans month by month)
   * and placements when they start.
   */
  earned: z.object({
    commissionFils: fils,
    serviceFeeFils: fils,
    subscriptionFils: fils,
    advertisingFils: fils,
    totalFils: fils,
  }),
  /** JOIE invoices to businesses paid in the range, by line, before VAT. */
  collected: z.object({
    plansFils: fils,
    addonsFils: fils,
    placementsFils: fils,
    /** Upgrade credits and the founding-business offer (negative or zero). */
    creditsFils: fils,
    netFils: fils,
    vatFils: fils,
    refundedFils: fils,
  }),
  /** Paid ahead and not yet earned, at the end of the range. */
  deferredFils: fils,
  subscriptions: z.object({
    active: z.number().int(),
    pastDue: z.number().int(),
    suspended: z.number().int(),
    pending: z.number().int(),
    foundingOffer: z.number().int(),
    started: z.number().int(),
    ended: z.number().int(),
    /** Monthly recurring value of running plans and add-ons at today's list prices. */
    mrrFils: fils,
    byPlan: z.array(
      z.object({ planKey: z.string(), name: localized, running: z.number().int(), mrrFils: fils }),
    ),
  }),
  addons: z.array(z.object({ productKey: z.string(), name: localized, units: z.number().int() })),
  placements: z.object({
    running: z.number().int(),
    scheduled: z.number().int(),
    impressions: z.number().int(),
    clicks: z.number().int(),
  }),
  /** Businesses by their pricing model today. */
  pricingModels: z.object({ legacyCommission: z.number().int(), subscription: z.number().int() }),
  daily: z.array(
    z.object({
      date: z.iso.date(),
      commissionFils: fils,
      serviceFeeFils: fils,
      subscriptionFils: fils,
      advertisingFils: fils,
    }),
  ),
});
export type PlatformRevenue = z.infer<typeof platformRevenueSchema>;
