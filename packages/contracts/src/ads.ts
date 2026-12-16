import { z } from 'zod';
import { isoDateTime } from './identity.js';

/**
 * Paid placements and sponsored listings (ADR-0049 section 5, M-18). Every paid slot is shown
 * as "Sponsored"; editorial picks, ratings, reviews and verification are never for sale.
 * Amounts are integer fils in AED before VAT. Money is simulated on staging.
 */

const localized = z.object({ en: z.string(), ar: z.string() });

export const AD_PLACEMENT_KEYS = [
  'home_spotlight',
  'featured_product',
  'featured_service',
  'new_business',
  'category_spotlight',
  'sponsored_search',
  'local_area',
  'sponsored_recommendations',
  'home_banner',
] as const;
export const adPlacementKeySchema = z.enum(AD_PLACEMENT_KEYS);
export type AdPlacementKey = z.infer<typeof adPlacementKeySchema>;

export const adPlacementSchema = z.object({
  key: adPlacementKeySchema,
  productKey: z.string(),
  name: localized,
  unit: z.enum(['week', 'month']),
  /** `listing`: one product or one service. */
  target: z.enum(['business', 'product', 'service', 'listing']),
  scope: z.enum(['none', 'category', 'emirate']),
  /** Price per week or month before VAT. */
  unitFils: z.number().int(),
  capacity: z.number().int(),
  maxUnits: z.number().int(),
  /** Empty when this business can book it; otherwise why not. */
  blockers: z.array(z.enum(['mode_not_active', 'not_new_business', 'no_listings', 'not_on_sale'])),
});

/** The words of a Custom Homepage Banner, in both languages (reviewed before payment). */
export const adBannerSchema = z.strictObject({
  headline: z.strictObject({
    en: z.string().trim().min(3).max(60),
    ar: z.string().trim().min(3).max(60),
  }),
  body: z.strictObject({
    en: z.string().trim().min(3).max(140),
    ar: z.string().trim().min(3).max(140),
  }),
});
export type AdBanner = z.infer<typeof adBannerSchema>;

export const adBookingSchema = z.object({
  id: z.uuid(),
  placement: adPlacementKeySchema,
  placementName: localized,
  /** What is promoted: the business itself, one product or one service. */
  targetTitle: localized,
  productId: z.uuid().nullable(),
  serviceId: z.uuid().nullable(),
  categoryId: z.uuid().nullable(),
  categoryName: localized.nullable(),
  emirateCode: z.string().nullable(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  units: z.number().int(),
  amountFils: z.number().int(),
  status: z.enum(['pending', 'booked', 'canceled']),
  /** Booked placements: scheduled, running or ended by today's date. */
  phase: z.enum(['awaiting_payment', 'scheduled', 'running', 'ended', 'canceled']),
  /** Custom Homepage Banner only: its words and the review before it can be paid. */
  banner: adBannerSchema.nullable(),
  reviewStatus: z.enum(['not_required', 'awaiting', 'approved', 'rejected']),
  reviewReason: z.string().nullable(),
  invoiceId: z.uuid(),
  invoiceNumber: z.string(),
  totalFils: z.number().int(),
  impressions: z.number().int(),
  clicks: z.number().int(),
});
export type AdBookingView = z.infer<typeof adBookingSchema>;

export const businessAdsSchema = z.object({
  /** False without an active plan, or in production before the cutover. */
  available: z.boolean(),
  placements: z.array(adPlacementSchema),
  bookings: z.array(adBookingSchema),
  /** What the business can promote. */
  products: z.array(z.object({ id: z.uuid(), title: localized })),
  services: z.array(z.object({ id: z.uuid(), title: localized })),
  categories: z.array(
    z.object({ id: z.uuid(), name: localized, mode: z.enum(['shop', 'services']) }),
  ),
  emirates: z.array(z.object({ code: z.string(), name: localized })),
});
export type BusinessAdsView = z.infer<typeof businessAdsSchema>;

export const bookAdInputSchema = z.strictObject({
  placement: adPlacementKeySchema,
  productId: z.uuid().optional(),
  serviceId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  emirateCode: z
    .string()
    .regex(/^[A-Z]{2,3}$/)
    .optional(),
  /** Custom Homepage Banner: the words to show (required for it, refused for the others). */
  banner: adBannerSchema.optional(),
  /** First day, in UAE time (YYYY-MM-DD), today or later. */
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  units: z.number().int().min(1).max(12),
});
export type BookAdInput = z.infer<typeof bookAdInputSchema>;

export const adCheckoutSchema = z.object({
  booking: adBookingSchema,
  payment: z
    .object({ intentId: z.string(), clientSecret: z.string(), amountFils: z.number().int() })
    .nullable(),
});

// --- Customer surfaces --------------------------------------------------------------------

export const sponsoredQuerySchema = z.object({
  /** `recommendations`: beside a product or service page, never the viewed business's own. */
  surface: z.enum(['home', 'category', 'search', 'recommendations']),
  mode: z.enum(['shop', 'services']),
  excludeBusinessId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  q: z.string().trim().min(2).max(100).optional(),
  emirate: z
    .string()
    .regex(/^[A-Z]{2,3}$/)
    .optional(),
});
export type SponsoredQuery = z.infer<typeof sponsoredQuerySchema>;

export const sponsoredItemSchema = z.object({
  bookingId: z.uuid(),
  placement: adPlacementKeySchema,
  /** Always true: the app shows "Sponsored / إعلان" on every paid slot. */
  sponsored: z.literal(true),
  kind: z.enum(['business', 'product', 'service']),
  businessId: z.uuid(),
  businessName: localized,
  productId: z.uuid().nullable(),
  serviceId: z.uuid().nullable(),
  title: localized,
  imageUrl: z.url().nullable(),
  priceFils: z.number().int().nullable(),
  /** Custom Homepage Banner words (home surface only). */
  banner: z.object({ headline: localized, body: localized }).nullable().default(null),
});
export const sponsoredListSchema = z.object({ items: z.array(sponsoredItemSchema) });
export type SponsoredItem = z.infer<typeof sponsoredItemSchema>;

export const adEventInputSchema = z.strictObject({ kind: z.enum(['impression', 'click']) });

// --- Admin --------------------------------------------------------------------------------

export const adBannerReviewSchema = z.strictObject({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(3).max(500),
});

export const adminAdBookingSchema = adBookingSchema.extend({
  business: z.object({ id: z.uuid(), name: localized, isDemo: z.boolean() }),
});
export const adminAdsSchema = z.object({
  bookings: z.array(adminAdBookingSchema),
  placements: z.array(adPlacementSchema.omit({ blockers: true })),
});
