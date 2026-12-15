import {
  BILLING_INTERVALS,
  BILLING_UNITS,
  FEATURE_GROUPS,
  FEATURE_KINDS,
  FEATURE_STATUSES,
  LIMIT_PERIODS,
  PRODUCT_AUDIENCES,
  PRODUCT_KINDS,
} from '@jays/domain';
import { z } from 'zod';
import { isoDateTime } from './identity.js';

/**
 * Subscription monetization catalogue (ADR-0049, docs/monetization). Prices are integer fils in
 * AED, versioned and effective-dated. Only `live` products can be bought; `coming_soon` ones are
 * shown with a label and no buy button.
 */

const localized = z.object({ en: z.string(), ar: z.string() });
const reason = z.string().trim().min(3).max(500);

export const billingStatusSchema = z.enum(FEATURE_STATUSES);
export const billingIntervalSchema = z.enum(BILLING_INTERVALS);
export const billingUnitSchema = z.enum(BILLING_UNITS);
export const billingGroupSchema = z.enum(FEATURE_GROUPS);

export const billingPriceSchema = z.object({
  interval: billingIntervalSchema,
  unit: billingUnitSchema,
  amountFils: z.number().int(),
  fromPrice: z.boolean(),
  effectiveAt: isoDateTime,
  /** A change already scheduled for later, shown before it applies. */
  next: z
    .object({ amountFils: z.number().int(), fromPrice: z.boolean(), effectiveAt: isoDateTime })
    .nullable(),
});
export type BillingPriceView = z.infer<typeof billingPriceSchema>;

export const billingGrantSchema = z.object({
  feature: z.string(),
  name: localized,
  limit: z.number().int().nullable(),
  limitPeriod: z.enum(LIMIT_PERIODS).nullable(),
});

export const billingFeatureSchema = z.object({
  key: z.string(),
  group: billingGroupSchema,
  kind: z.enum(FEATURE_KINDS),
  status: billingStatusSchema,
  generativeAi: z.boolean(),
  name: localized,
});
export type BillingFeatureView = z.infer<typeof billingFeatureSchema>;

export const billingProductSchema = z.object({
  key: z.string(),
  kind: z.enum(PRODUCT_KINDS),
  audience: z.enum(PRODUCT_AUDIENCES),
  group: billingGroupSchema,
  status: billingStatusSchema,
  /** True only when the product and every feature it grants are live (and AI is approved where needed). */
  purchasable: z.boolean(),
  modes: z.array(z.enum(['shop', 'services'])),
  name: localized,
  /** Including what bundle components grant. */
  grants: z.array(billingGrantSchema),
  components: z.array(z.string()),
  prices: z.array(billingPriceSchema),
});
export type BillingProductView = z.infer<typeof billingProductSchema>;

export const billingCatalogSchema = z.object({
  at: isoDateTime,
  products: z.array(billingProductSchema),
  features: z.array(billingFeatureSchema),
});
export type BillingCatalogView = z.infer<typeof billingCatalogSchema>;

export const billingCatalogQuerySchema = z.strictObject({
  audience: z.enum(PRODUCT_AUDIENCES).default('business'),
});
export type BillingCatalogQuery = z.infer<typeof billingCatalogQuerySchema>;

export const billingPriceHistorySchema = z.object({
  id: z.uuid(),
  productKey: z.string(),
  interval: billingIntervalSchema,
  unit: billingUnitSchema,
  amountFils: z.number().int(),
  fromPrice: z.boolean(),
  effectiveAt: isoDateTime,
  reason: z.string(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  createdAt: isoDateTime,
  inForce: z.boolean(),
});
export type BillingPriceHistoryView = z.infer<typeof billingPriceHistorySchema>;

export const adminBillingCatalogSchema = billingCatalogSchema.extend({
  priceHistory: z.array(billingPriceHistorySchema),
  liveAiApproved: z.boolean(),
});
export type AdminBillingCatalogView = z.infer<typeof adminBillingCatalogSchema>;

export const billingPriceInputSchema = z.strictObject({
  productKey: z.string().min(3).max(80),
  interval: billingIntervalSchema,
  unit: billingUnitSchema.default('business'),
  /** AED 1 to AED 1,000,000. */
  amountFils: z.number().int().min(100).max(100_000_000),
  fromPrice: z.boolean().default(false),
  /** Defaults to now. A price takes effect now or later; history is never rewritten. */
  effectiveAt: isoDateTime.optional(),
  reason,
});
export type BillingPriceInput = z.infer<typeof billingPriceInputSchema>;
export type BillingPriceRequest = z.input<typeof billingPriceInputSchema>;

export const billingStatusInputSchema = z.strictObject({
  status: billingStatusSchema,
  reason,
});
export type BillingStatusInput = z.infer<typeof billingStatusInputSchema>;
