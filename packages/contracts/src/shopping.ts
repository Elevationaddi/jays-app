import { z } from 'zod';
import { isoDateTime } from './identity.js';

/**
 * Personal shopper and luxury gifting (ADR-0049 section 7). Every endpoint answers 503
 * FEATURE_PAUSED while its switch is off, which is the default until the founder authorizes
 * the launch. Amounts are integer fils in AED.
 */

const localized = z.object({ en: z.string(), ar: z.string() });
const fils = z.number().int();
const emirate = z.string().regex(/^[A-Z]{2,3}$/);
const partnerStatus = z.enum(['submitted', 'approved', 'rejected', 'suspended']);

// --- Business: shopper profile and gift partner -------------------------------------------

export const shopperProfileInputSchema = z.strictObject({
  emirates: z.array(emirate).min(1).max(7),
  specialties: z.array(z.string().trim().min(2).max(40)).max(10).default([]),
  bio: z.strictObject({
    en: z.string().trim().min(10).max(600),
    ar: z.string().trim().min(10).max(600),
  }),
});
export type ShopperProfileInput = z.output<typeof shopperProfileInputSchema>;

export const giftPartnerInputSchema = z.strictObject({
  note: z.strictObject({
    en: z.string().trim().min(10).max(600),
    ar: z.string().trim().min(10).max(600),
  }),
});

export const businessShopperSchema = z.object({
  /** Switches: both off until launch is authorized. */
  shopperEnabled: z.boolean(),
  giftingEnabled: z.boolean(),
  profile: z
    .object({
      emirates: z.array(z.string()),
      specialties: z.array(z.string()),
      bio: localized,
      status: partnerStatus,
      reviewReason: z.string().nullable(),
    })
    .nullable(),
  giftPartner: z
    .object({ note: localized, status: partnerStatus, reviewReason: z.string().nullable() })
    .nullable(),
  /** Needs an active Personal Shopper subscription (not on sale until launch). */
  subscribed: z.boolean(),
  /** Approved florist gift partners an approved shopper can name on a gift quote. */
  florists: z.array(z.object({ businessId: z.uuid(), name: localized })),
  /** Florist gift partners: gift quotes that name this business, newest first (no customer identity). */
  arrangements: z.array(
    z.object({
      quoteId: z.uuid(),
      shopper: localized,
      status: z.enum(['submitted', 'accepted', 'declined', 'withdrawn', 'expired']),
      title: z.string(),
      details: z.string(),
      giftMessage: z.string().nullable(),
      neededBy: z.iso.date().nullable(),
      emirateCode: z.string(),
      arrangementFils: fils,
      commissionBps: z.number().int(),
      commissionFils: fils,
      /** What the florist would receive once payment exists (arrangement less commission). */
      payoutFils: fils,
    }),
  ),
});
export type BusinessShopperView = z.infer<typeof businessShopperSchema>;

// --- Requests and quotes ---------------------------------------------------------------------

export const createShoppingRequestSchema = z.strictObject({
  kind: z.enum(['shopping', 'gift']),
  emirateCode: emirate,
  title: z.string().trim().min(3).max(120),
  details: z.string().trim().min(10).max(2000),
  budgetFils: z.number().int().min(100).max(100_000_000),
  neededBy: z.iso.date().optional(),
  giftMessage: z.string().trim().max(300).optional(),
});
export type CreateShoppingRequest = z.infer<typeof createShoppingRequestSchema>;

export const shoppingQuoteSchema = z.object({
  id: z.uuid(),
  requestId: z.uuid(),
  shopper: z.object({ businessId: z.uuid(), name: localized }),
  florist: z.object({ businessId: z.uuid(), name: localized }).nullable(),
  goodsFils: fils,
  labourFils: fils,
  arrangementFils: fils,
  deliveryFils: fils,
  feeBps: z.number().int(),
  feeFils: fils,
  totalFils: fils,
  note: z.string().nullable(),
  validUntil: isoDateTime,
  status: z.enum(['submitted', 'accepted', 'declined', 'withdrawn', 'expired']),
  createdAt: isoDateTime,
});
export type ShoppingQuoteView = z.infer<typeof shoppingQuoteSchema>;

export const shoppingRequestSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['shopping', 'gift']),
  emirateCode: z.string(),
  title: z.string(),
  details: z.string(),
  budgetFils: fils,
  neededBy: z.iso.date().nullable(),
  giftMessage: z.string().nullable(),
  status: z.enum(['open', 'accepted', 'canceled', 'expired']),
  acceptedQuoteId: z.uuid().nullable(),
  expiresAt: isoDateTime,
  createdAt: isoDateTime,
  quotes: z.array(shoppingQuoteSchema),
  /**
   * Paying for an accepted quote needs the approved money flow (M-13: a regulated provider's
   * marketplace product, confirmed by a lawyer). Until then this is always 'not_available'.
   */
  payment: z.literal('not_available'),
});
export type ShoppingRequestView = z.infer<typeof shoppingRequestSchema>;

/** What a shopper sees of an open request: no customer identity. */
export const shopperRequestSchema = shoppingRequestSchema
  .omit({ quotes: true, acceptedQuoteId: true, payment: true })
  .extend({ myQuote: shoppingQuoteSchema.nullable() });
export type ShopperRequestView = z.infer<typeof shopperRequestSchema>;

export const createShoppingQuoteSchema = z.strictObject({
  goodsFils: z.number().int().min(100).max(100_000_000),
  labourFils: z.number().int().min(0).max(10_000_000),
  deliveryFils: z.number().int().min(0).max(1_000_000).default(0),
  /** Gift requests: the approved florist who makes the arrangement, and its price. */
  floristBusinessId: z.uuid().optional(),
  arrangementFils: z.number().int().min(0).max(10_000_000).default(0),
  note: z.string().trim().max(1000).optional(),
  validDays: z.number().int().min(1).max(14).optional(),
});
export type CreateShoppingQuote = z.output<typeof createShoppingQuoteSchema>;

// --- Admin -------------------------------------------------------------------------------------

export const partnerDecisionSchema = z.strictObject({
  decision: z.enum(['approve', 'reject', 'suspend']),
  reason: z.string().trim().min(3).max(500),
});

export const adminShopperApplicationsSchema = z.object({
  shoppers: z.array(
    z.object({
      businessId: z.uuid(),
      businessName: localized,
      emirates: z.array(z.string()),
      specialties: z.array(z.string()),
      bio: localized,
      status: partnerStatus,
      subscribed: z.boolean(),
      submittedAt: isoDateTime,
      reviewReason: z.string().nullable(),
    }),
  ),
  giftPartners: z.array(
    z.object({
      businessId: z.uuid(),
      businessName: localized,
      note: localized,
      status: partnerStatus,
      submittedAt: isoDateTime,
      reviewReason: z.string().nullable(),
    }),
  ),
  requests: z.object({ open: z.number().int(), accepted: z.number().int() }),
  shopperEnabled: z.boolean(),
  giftingEnabled: z.boolean(),
});
export type AdminShopperApplications = z.infer<typeof adminShopperApplicationsSchema>;
