import { z } from 'zod';
import { reasonSchema } from './admin.js';
import { emirateCodeSchema, isoDateTime, localizedTextSchema } from './identity.js';
import { localizedInputSchema } from './onboarding.js';

/**
 * Phase 16 (ADR-0042): saved venues, seller-funded promotion codes, platform campaigns, business
 * clients and settings, admin customer management.
 */

// Saved venues ---------------------------------------------------------------------------------

export const savedVenueSchema = z.object({
  businessId: z.uuid(),
  name: localizedTextSchema,
  emirateCode: z.string().nullable(),
  area: z.string().nullable(),
  ratingAverage: z.number().nullable(),
  ratingCount: z.number().int(),
  logoMediaId: z.uuid().nullable(),
  savedAt: isoDateTime,
  /** False when the venue is no longer live (suspended or closed); it stays listed. */
  available: z.boolean(),
});
export const savedVenueListSchema = z.object({ items: z.array(savedVenueSchema) });

// Promotion codes ------------------------------------------------------------------------------

export const promoCodeTextSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,23}$/, 'use 3 to 24 letters, digits or dashes');

export const promoAppliesToSchema = z.enum(['products', 'services', 'both']);
export const promoStatusSchema = z.enum(['active', 'paused', 'ended']);

const promoBody = {
  code: promoCodeTextSchema,
  appliesTo: promoAppliesToSchema,
  discountType: z.enum(['percent', 'fixed']),
  discountValue: z.number().int().positive(),
  maxDiscountFils: z.number().int().positive().nullable().default(null),
  minSubtotalFils: z.number().int().min(0).default(0),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  usageLimit: z.number().int().positive().nullable().default(null),
  perCustomerLimit: z.number().int().min(1).max(100).default(1),
  campaignId: z.uuid().nullable().default(null),
};

export const promoCodeInputSchema = z
  .strictObject(promoBody)
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), {
    path: ['endsAt'],
    message: 'must be after the start',
  })
  .refine((v) => v.discountType !== 'percent' || v.discountValue <= 90, {
    path: ['discountValue'],
    message: 'a percentage must be 90 or less',
  });
export type PromoCodeInput = z.infer<typeof promoCodeInputSchema>;

export const promoCodeStatusRequestSchema = z.strictObject({
  status: z.enum(['active', 'paused', 'ended']),
});

export const promoCodeSchema = z.object({
  id: z.uuid(),
  businessId: z.uuid(),
  code: z.string(),
  appliesTo: promoAppliesToSchema,
  discountType: z.enum(['percent', 'fixed']),
  discountValue: z.number().int(),
  maxDiscountFils: z.number().int().nullable(),
  minSubtotalFils: z.number().int(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  usageLimit: z.number().int().nullable(),
  perCustomerLimit: z.number().int(),
  status: promoStatusSchema,
  campaignId: z.uuid().nullable(),
  adminPausedReason: z.string().nullable(),
  /** Uses that were paid or confirmed. */
  usedCount: z.number().int(),
  /** Uses held by unpaid orders or booking holds. */
  reservedCount: z.number().int(),
  discountGivenFils: z.number().int(),
  createdAt: isoDateTime,
});
export type PromoCodeView = z.infer<typeof promoCodeSchema>;
export const promoCodeListSchema = z.object({ items: z.array(promoCodeSchema) });

export const promoCheckQuerySchema = z.object({
  code: z.string().trim().min(1).max(40),
  businessId: z.uuid(),
  mode: z.enum(['products', 'services']),
  subtotalFils: z.coerce.number().int().min(0).optional(),
});
export const promoCheckSchema = z.object({
  valid: z.boolean(),
  code: z.string(),
  /** Why it cannot be used; null when valid. */
  reason: z
    .enum([
      'NOT_FOUND',
      'NOT_STARTED',
      'EXPIRED',
      'PAUSED',
      'WRONG_MODE',
      'MIN_SUBTOTAL',
      'USAGE_LIMIT',
      'CUSTOMER_LIMIT',
    ])
    .nullable(),
  message: z.string().nullable(),
  discountType: z.enum(['percent', 'fixed']).nullable(),
  discountValue: z.number().int().nullable(),
  minSubtotalFils: z.number().int().nullable(),
  /** The discount on `subtotalFils` when given. */
  discountFils: z.number().int().nullable(),
});

export const adminPromoCodeSchema = promoCodeSchema.extend({
  businessName: localizedTextSchema,
});
export const adminPromoListQuerySchema = z.object({
  status: z.enum(['active', 'paused', 'ended', 'all']).default('active'),
  q: z.string().trim().max(40).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const adminPromoPauseRequestSchema = z.strictObject({
  paused: z.boolean(),
  reason: reasonSchema,
});

// Campaigns ------------------------------------------------------------------------------------

export const campaignModeSchema = z.enum(['shop', 'services', 'both']);
export const campaignStatusSchema = z.enum(['draft', 'active', 'paused', 'ended']);

export const campaignInputSchema = z
  .strictObject({
    title: localizedInputSchema(2, 80),
    subtitle: localizedInputSchema(0, 200),
    mode: campaignModeSchema,
    emirateCodes: z.array(emirateCodeSchema).max(7).default([]),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), {
    path: ['endsAt'],
    message: 'must be after the start',
  });
export type CampaignInput = z.infer<typeof campaignInputSchema>;
export const campaignStatusRequestSchema = z.strictObject({
  status: campaignStatusSchema,
  reason: reasonSchema,
});

export const campaignSchema = z.object({
  id: z.uuid(),
  title: localizedTextSchema,
  subtitle: localizedTextSchema,
  mode: campaignModeSchema,
  emirateCodes: z.array(z.string()),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  status: campaignStatusSchema,
  participatingCodes: z.number().int(),
  participatingBusinesses: z.number().int(),
  redemptions: z.number().int(),
  discountGivenFils: z.number().int(),
  createdAt: isoDateTime,
});
export type CampaignView = z.infer<typeof campaignSchema>;
export const campaignListSchema = z.object({ items: z.array(campaignSchema) });

export const publicCampaignQuerySchema = z.object({
  mode: z.enum(['shop', 'services']),
  emirate: emirateCodeSchema.optional(),
});
export const publicCampaignSchema = z.object({
  id: z.uuid(),
  title: localizedTextSchema,
  subtitle: localizedTextSchema,
  mode: campaignModeSchema,
  endsAt: isoDateTime,
  offers: z.array(
    z.object({
      businessId: z.uuid(),
      businessName: localizedTextSchema,
      code: z.string(),
      appliesTo: promoAppliesToSchema,
      discountType: z.enum(['percent', 'fixed']),
      discountValue: z.number().int(),
      minSubtotalFils: z.number().int(),
    }),
  ),
});
export const publicCampaignListSchema = z.object({ items: z.array(publicCampaignSchema) });

// Business clients -----------------------------------------------------------------------------

export const clientListQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  tag: z.string().trim().max(30).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export const clientSummarySchema = z.object({
  userId: z.uuid(),
  /** Display name, or the masked contact when the person has not set a name. */
  name: z.string(),
  maskedContact: z.string().nullable(),
  bookings: z.number().int(),
  orders: z.number().int(),
  spentFils: z.number().int(),
  lastVisitAt: isoDateTime.nullable(),
  tags: z.array(z.string()),
  /** Whether the person agreed to marketing email; businesses never get raw consent records. */
  marketingEmail: z.boolean(),
});
export const clientPageSchema = z.object({
  items: z.array(clientSummarySchema),
  nextCursor: z.string().nullable(),
});
export const clientDetailSchema = clientSummarySchema.extend({
  note: z.string(),
  history: z.array(
    z.object({
      kind: z.enum(['booking', 'order']),
      id: z.uuid(),
      at: isoDateTime,
      title: z.string(),
      status: z.string(),
      amountFils: z.number().int(),
    }),
  ),
});
export const clientNoteInputSchema = z.strictObject({
  note: z.string().trim().max(2000),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(10)
    .refine((t) => new Set(t).size === t.length, 'tags must be unique'),
});

// Business settings ----------------------------------------------------------------------------

export const businessSettingsSchema = z.object({
  notifyNewOrder: z.boolean(),
  notifyNewBooking: z.boolean(),
  notifyCancellation: z.boolean(),
  notifyReview: z.boolean(),
  lowStockThreshold: z.number().int().min(0).max(1000),
  supportEmail: z.string().nullable(),
  supportPhone: z.string().nullable(),
  updatedAt: isoDateTime.nullable(),
});
export const businessSettingsInputSchema = z.strictObject({
  notifyNewOrder: z.boolean(),
  notifyNewBooking: z.boolean(),
  notifyCancellation: z.boolean(),
  notifyReview: z.boolean(),
  lowStockThreshold: z.number().int().min(0).max(1000),
  supportEmail: z.string().trim().toLowerCase().max(254).pipe(z.email()).nullable(),
  supportPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ]{7,20}$/, 'must be a phone number')
    .nullable(),
});

// Admin customers ------------------------------------------------------------------------------

export const adminCustomerListQuerySchema = z.object({
  q: z.string().trim().max(254).optional(),
  status: z
    .enum(['all', 'active', 'pending_verification', 'restricted', 'deactivated'])
    .default('all'),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export const adminCustomerSchema = z.object({
  id: z.uuid(),
  /** Contacts are always masked in the console (privacy by default). */
  maskedEmail: z.string().nullable(),
  maskedPhone: z.string().nullable(),
  displayName: z.string().nullable(),
  status: z.enum(['pending_verification', 'active', 'restricted', 'deactivated']),
  emirateCode: z.string().nullable(),
  locale: z.enum(['en', 'ar']),
  isDemo: z.boolean(),
  createdAt: isoDateTime,
});
export const adminCustomerPageSchema = z.object({
  items: z.array(adminCustomerSchema),
  nextCursor: z.string().nullable(),
});
export const adminCustomerDetailSchema = adminCustomerSchema.extend({
  restrictedReason: z.string().nullable(),
  restrictedAt: isoDateTime.nullable(),
  deletedAt: isoDateTime.nullable(),
  orders: z.number().int(),
  bookings: z.number().int(),
  openTickets: z.number().int(),
  tickets: z.number().int(),
  reviews: z.number().int(),
  deletionRequested: z.boolean(),
  marketing: z.object({ email: z.boolean(), sms: z.boolean(), push: z.boolean() }),
  /** Whether a sign-up or password code is waiting to be issued (admin-assisted verification). */
  openChallenges: z.array(
    z.object({ purpose: z.enum(['verify_contact', 'password_reset']), expiresAt: isoDateTime }),
  ),
});
export const adminCustomerRestrictRequestSchema = z.strictObject({
  restricted: z.boolean(),
  reason: reasonSchema,
});
export const assistedCodeRequestSchema = z.strictObject({
  purpose: z.enum(['verify_contact', 'password_reset']),
  reason: reasonSchema,
});
export const assistedCodeSchema = z.object({
  purpose: z.enum(['verify_contact', 'password_reset']),
  /** Shown once to the administrator, who reads it to the verified account holder. */
  code: z.string(),
  expiresAt: isoDateTime,
});

// Venue discovery (location-based list; no maps account is used) -------------------------------

export const venueListQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(100).optional(),
  emirate: emirateCodeSchema.optional(),
  area: z.string().trim().min(1).max(80).optional(),
  category: z.uuid().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(200).optional(),
  sort: z.enum(['distance', 'rating', 'name']).default('rating'),
  cursor: z.string().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type VenueListQuery = z.infer<typeof venueListQuerySchema>;
export const venueListItemSchema = z.object({
  businessId: z.uuid(),
  name: localizedTextSchema,
  logoMediaId: z.uuid().nullable(),
  /** The nearest branch (or the first, without a position). */
  branch: z.object({
    id: z.uuid(),
    name: localizedTextSchema,
    emirateCode: z.string(),
    area: z.string(),
  }),
  branchCount: z.number().int(),
  serviceCount: z.number().int(),
  homeVisits: z.boolean(),
  ratingAverage: z.number().nullable(),
  ratingCount: z.number().int(),
  distanceMetres: z.number().int().nullable(),
});
export const venuePageSchema = z.object({
  items: z.array(venueListItemSchema),
  nextCursor: z.string().nullable(),
});

export type SavedVenueList = z.infer<typeof savedVenueListSchema>;
export type VenuePage = z.infer<typeof venuePageSchema>;
export type VenueListItem = z.infer<typeof venueListItemSchema>;
export type PublicCampaignList = z.infer<typeof publicCampaignListSchema>;
export type PromoCheck = z.infer<typeof promoCheckSchema>;
export type AdminPromoCodeView = z.infer<typeof adminPromoCodeSchema>;
export type ClientPage = z.infer<typeof clientPageSchema>;
export type ClientSummary = z.infer<typeof clientSummarySchema>;
export type ClientDetail = z.infer<typeof clientDetailSchema>;
export type BusinessSettings = z.infer<typeof businessSettingsSchema>;
export type AdminCustomerPage = z.infer<typeof adminCustomerPageSchema>;
export type AdminCustomer = z.infer<typeof adminCustomerSchema>;
export type AdminCustomerDetail = z.infer<typeof adminCustomerDetailSchema>;
export type AssistedCode = z.infer<typeof assistedCodeSchema>;
