import {
  BILLING_INTERVALS,
  BILLING_UNITS,
  FEATURE_GROUPS,
  FINANCE_MODES,
  FEATURE_KINDS,
  FEATURE_STATUSES,
  LIMIT_PERIODS,
  PRICING_MODELS,
  PRODUCT_AUDIENCES,
  PRODUCT_KEY_PATTERN,
  PRODUCT_KINDS,
} from '@jays/domain';
import { z } from 'zod';
import { emirateCodeSchema, isoDateTime } from './identity.js';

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

// Customer service fee (ADR-0049 section 3) ------------------------------------------------------

const actor = z.object({ id: z.uuid(), name: z.string() }).nullable();
export const pricingModelSchema = z.enum(PRICING_MODELS);

export const serviceFeeRuleSchema = z.object({
  id: z.uuid(),
  mode: z.enum(FINANCE_MODES),
  /** Null: any plan. */
  planKey: z.string().nullable(),
  /** Null: any business. */
  businessId: z.uuid().nullable(),
  /** Null: any category; a category rule covers its subcategories. */
  categoryId: z.uuid().nullable(),
  emirate: emirateCodeSchema.nullable(),
  feeBps: z.number().int(),
  effectiveAt: isoDateTime,
  reason: z.string(),
  createdBy: actor,
  createdAt: isoDateTime,
  /** The rule in force now for its exact scope (a later or more specific one may override it). */
  inForce: z.boolean(),
});
export type ServiceFeeRuleView = z.infer<typeof serviceFeeRuleSchema>;

export const serviceFeeRulesSchema = z.object({
  at: isoDateTime,
  rules: z.array(serviceFeeRuleSchema),
});
export type ServiceFeeRulesView = z.infer<typeof serviceFeeRulesSchema>;

export const serviceFeeRuleInputSchema = z
  .strictObject({
    mode: z.enum(FINANCE_MODES),
    planKey: z.string().regex(PRODUCT_KEY_PATTERN).nullable().default(null),
    businessId: z.uuid().nullable().default(null),
    categoryId: z.uuid().nullable().default(null),
    emirate: emirateCodeSchema.nullable().default(null),
    /** 0% to 30%. */
    feeBps: z.number().int().min(0).max(3_000),
    /** Defaults to now. A rule takes effect now or later; history is never rewritten. */
    effectiveAt: isoDateTime.optional(),
    reason,
  })
  .refine((r) => !(r.planKey && r.businessId), {
    path: ['planKey'],
    message: 'a rule names a plan or a business, not both',
  })
  .refine((r) => !r.emirate || (!r.planKey && !r.businessId && !r.categoryId), {
    path: ['emirate'],
    message: 'an emirate rule names nothing else',
  });
export type ServiceFeeRuleInput = z.infer<typeof serviceFeeRuleInputSchema>;
export type ServiceFeeRuleRequest = z.input<typeof serviceFeeRuleInputSchema>;

export const pricingModelHistorySchema = z.object({
  id: z.uuid(),
  model: pricingModelSchema,
  planKey: z.string().nullable(),
  effectiveAt: isoDateTime,
  reason: z.string(),
  createdBy: actor,
  createdAt: isoDateTime,
});

export const businessPricingModelSchema = z.object({
  businessId: z.uuid(),
  at: isoDateTime,
  model: pricingModelSchema,
  planKey: z.string().nullable(),
  history: z.array(pricingModelHistorySchema),
  /** False until the founder approves the production cutover; production refuses switches. */
  cutoverApproved: z.boolean(),
});
export type BusinessPricingModelView = z.infer<typeof businessPricingModelSchema>;

export const pricingModelInputSchema = z
  .strictObject({
    model: pricingModelSchema,
    /** Required for the subscription model: a live business plan. */
    planKey: z.string().regex(PRODUCT_KEY_PATTERN).nullable().default(null),
    effectiveAt: isoDateTime.optional(),
    reason,
  })
  .refine((r) => (r.model === 'subscription') === (r.planKey !== null), {
    path: ['planKey'],
    message: 'is required for the subscription model, and only for it',
  });
export type PricingModelInput = z.infer<typeof pricingModelInputSchema>;
export type PricingModelRequest = z.input<typeof pricingModelInputSchema>;
