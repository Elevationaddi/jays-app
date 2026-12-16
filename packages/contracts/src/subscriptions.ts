import { SUBSCRIPTION_INTERVALS, SUBSCRIPTION_STATUSES } from '@jays/domain';
import { z } from 'zod';
import { isoDateTime } from './identity.js';
import { pricingModelSchema } from './billing.js';

/**
 * Business subscriptions, invoices and billing (ADR-0049 section 4). Amounts are integer fils in
 * AED, before VAT unless named otherwise; VAT is added only once the platform is registered.
 * Money is simulated on staging; production refuses checkout until the cutover is approved.
 */

const localized = z.object({ en: z.string(), ar: z.string() });
const reason = z.string().trim().min(3).max(500);

export const subscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES);
export const subscriptionIntervalSchema = z.enum(SUBSCRIPTION_INTERVALS);
export const planFitProblemSchema = z.enum([
  'mode_not_covered',
  'too_many_team_accounts',
  'too_many_branches',
]);

export const subscriptionSchema = z.object({
  id: z.string().uuid(),
  planKey: z.string(),
  planName: localized,
  interval: subscriptionIntervalSchema,
  status: subscriptionStatusSchema,
  currentPeriodStart: isoDateTime.nullable(),
  currentPeriodEnd: isoDateTime.nullable(),
  cancelAtPeriodEnd: z.boolean(),
  /** A downgrade or interval change that applies at the period end. */
  nextChange: z
    .object({ planKey: z.string(), planName: localized, interval: subscriptionIntervalSchema })
    .nullable(),
  pastDueSince: isoDateTime.nullable(),
  graceEndsAt: isoDateTime.nullable(),
  foundingOffer: z.boolean(),
  startedAt: isoDateTime.nullable(),
  endedAt: isoDateTime.nullable(),
});
export type SubscriptionView = z.infer<typeof subscriptionSchema>;

export const billingInvoiceLineSchema = z.object({
  kind: z.enum(['plan', 'addon', 'ad', 'upgrade_credit', 'founding_offer']),
  productKey: z.string().nullable(),
  description: localized,
  quantity: z.number().int(),
  amountFils: z.number().int(),
});

export const billingInvoiceSchema = z.object({
  id: z.string().uuid(),
  number: z.string(),
  kind: z.enum(['initial', 'renewal', 'upgrade', 'addon', 'ad']),
  status: z.enum(['open', 'paid', 'void']),
  planKey: z.string(),
  planName: localized,
  interval: subscriptionIntervalSchema,
  periodStart: isoDateTime,
  periodEnd: isoDateTime,
  subtotalFils: z.number().int(),
  creditFils: z.number().int(),
  netFils: z.number().int(),
  vatBps: z.number().int(),
  vatFils: z.number().int(),
  totalFils: z.number().int(),
  refundedFils: z.number().int(),
  currency: z.string(),
  /** Not a tax invoice until the tax rules are approved. */
  draft: z.boolean(),
  dueAt: isoDateTime,
  issuedAt: isoDateTime,
  paidAt: isoDateTime.nullable(),
  paidVia: z.enum(['simulated', 'bank_transfer', 'none']).nullable(),
  voidedAt: isoDateTime.nullable(),
  lines: z.array(billingInvoiceLineSchema),
  /** A bank transfer recorded by finance and waiting for the second approver. */
  bankTransferPending: z.boolean(),
});
export type BillingInvoiceView = z.infer<typeof billingInvoiceSchema>;

export const SUBSCRIPTION_EVENT_KINDS = [
  'checkout_started',
  'activated',
  'renewal_invoiced',
  'renewed',
  'payment_failed',
  'past_due',
  'suspended',
  'reactivated',
  'upgrade_started',
  'upgraded',
  'change_scheduled',
  'change_canceled',
  'changed',
  'cancel_scheduled',
  'cancel_reverted',
  'canceled',
  'expired',
  'refunded',
  'invoice_voided',
  'addon_invoiced',
  'addon_added',
  'addon_change_scheduled',
  'addon_change_canceled',
  'addon_changed',
  'addon_removed',
] as const;

export const subscriptionEventSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(SUBSCRIPTION_EVENT_KINDS),
  fromStatus: z.string().nullable(),
  toStatus: z.string().nullable(),
  planKey: z.string().nullable(),
  interval: subscriptionIntervalSchema.nullable(),
  invoiceNumber: z.string().nullable(),
  /** Add-on events: the add-on and its quantity (0: removed). */
  productKey: z.string().nullable(),
  productName: localized.nullable(),
  quantity: z.number().int().nullable(),
  actorType: z.enum(['business_user', 'admin', 'system', 'provider']),
  actorName: z.string().nullable(),
  reason: z.string().nullable(),
  occurredAt: isoDateTime,
});

export const entitlementSchema = z.object({
  feature: z.string(),
  name: localized,
  limit: z.number().int().nullable(),
  limitPeriod: z.enum(['month', 'lifetime']).nullable(),
});

export const planOptionSchema = z.object({
  planKey: z.string(),
  name: localized,
  modes: z.array(z.enum(['shop', 'services'])),
  /** Shown but not on sale yet (Enterprise); it has no price and cannot be chosen. */
  comingSoon: z.boolean(),
  /** Price per period before VAT in force now; null when the plan has no price for it. */
  monthFils: z.number().int().nullable(),
  yearFils: z.number().int().nullable(),
  teamAccounts: z.number().int().nullable(),
  branches: z.number().int().nullable(),
  /** Empty when the business fits the plan today. */
  problems: z.array(planFitProblemSchema),
});

/** An add-on the business can buy, with what it holds of it (ADR-0049 2.3). */
export const addonOptionSchema = z.object({
  productKey: z.string(),
  name: localized,
  group: z.string(),
  /** Monthly price per unit before VAT. */
  unitFils: z.number().int(),
  unit: z.enum(['business', 'seat', 'branch', 'area', 'city']),
  /** Quantity add-ons (seats, branches) can be bought more than once. */
  stackable: z.boolean(),
  /** Units running now, and those that renew at the period end. */
  quantity: z.number().int(),
  nextQuantity: z.number().int(),
  /** True when the plan or another add-on already grants everything it does. */
  included: z.boolean(),
});
export type AddonOptionView = z.infer<typeof addonOptionSchema>;

export const businessBillingSchema = z.object({
  subscription: subscriptionSchema.nullable(),
  openInvoice: billingInvoiceSchema.nullable(),
  pricingModel: pricingModelSchema,
  entitlements: z.array(entitlementSchema),
  usage: z.object({ teamAccounts: z.number().int(), branches: z.number().int() }),
  plans: z.array(planOptionSchema),
  /** Add-ons on sale for the business's plan (live in the catalogue, mode covered). */
  addons: z.array(addonOptionSchema),
  /** Add-ons bill monthly: they can be added to a monthly plan only. */
  addonsAvailable: z.boolean(),
  /** True when the business can be offered the founding-business offer (M-09). */
  foundingOfferEligible: z.boolean(),
  foundingOfferDays: z.number().int(),
  /** False everywhere but staging and development: checkout is refused in production. */
  checkoutAvailable: z.boolean(),
});
export type BusinessBillingView = z.infer<typeof businessBillingSchema>;

export const changePlanInputSchema = z.strictObject({
  planKey: z.string().min(3).max(60),
  interval: subscriptionIntervalSchema,
});

export const subscribeInputSchema = changePlanInputSchema.extend({
  /**
   * Add-on units bought with the plan (monthly plans only), so a business with more branches or
   * team accounts than the plan includes can still choose it. They join the first invoice.
   */
  addons: z
    .array(
      z.strictObject({
        productKey: z.string().min(3).max(80),
        quantity: z.number().int().min(1).max(100),
      }),
    )
    .max(5)
    .optional(),
});
export type SubscribeInput = z.infer<typeof subscribeInputSchema>;

export type ChangePlanInput = z.infer<typeof changePlanInputSchema>;

export const cancelSubscriptionInputSchema = z.strictObject({
  reason: z.string().trim().max(500).optional(),
});

export const subscriptionCheckoutSchema = z.object({
  subscription: subscriptionSchema,
  invoice: billingInvoiceSchema,
  /** Present when the invoice needs paying online (simulated payment system). */
  payment: z
    .object({ intentId: z.string(), clientSecret: z.string(), amountFils: z.number().int() })
    .nullable(),
});
export type SubscriptionCheckoutView = z.infer<typeof subscriptionCheckoutSchema>;

export const cancelSubscriptionResultSchema = z.object({
  subscription: subscriptionSchema,
  /** M-08: an annual plan canceled inside the refund window is refunded in proportion. */
  refund: z
    .object({
      number: z.string(),
      amountFils: z.number().int(),
      method: z.enum(['simulated', 'bank_transfer']),
      status: z.enum(['pending', 'succeeded', 'failed']),
    })
    .nullable(),
});

// --- Admin ----------------------------------------------------------------------------------

export const adminSubscriptionSchema = subscriptionSchema.extend({
  business: z.object({ id: z.string().uuid(), name: localized, isDemo: z.boolean() }),
  openInvoice: z
    .object({
      id: z.string().uuid(),
      number: z.string(),
      totalFils: z.number().int(),
      dueAt: isoDateTime,
    })
    .nullable(),
});

export const adminSubscriptionListQuerySchema = z.strictObject({
  status: subscriptionStatusSchema.optional(),
  planKey: z.string().max(60).optional(),
});

export const adminSubscriptionDetailSchema = z.object({
  subscription: adminSubscriptionSchema,
  invoices: z.array(billingInvoiceSchema),
  events: z.array(subscriptionEventSchema),
  bankTransfers: z.array(
    z.object({
      id: z.string().uuid(),
      invoiceNumber: z.string(),
      amountFils: z.number().int(),
      bankReference: z.string(),
      receivedOn: z.string(),
      status: z.enum(['pending_approval', 'approved', 'rejected']),
      recordedBy: z.string().nullable(),
      recordedAt: isoDateTime,
      decidedBy: z.string().nullable(),
      decidedAt: isoDateTime.nullable(),
      decisionNote: z.string().nullable(),
    }),
  ),
  refunds: z.array(
    z.object({
      id: z.string().uuid(),
      number: z.string(),
      invoiceNumber: z.string(),
      amountFils: z.number().int(),
      method: z.enum(['simulated', 'bank_transfer']),
      status: z.enum(['pending', 'succeeded', 'failed']),
      reason: z.string(),
      createdAt: isoDateTime,
      settledAt: isoDateTime.nullable(),
    }),
  ),
});

export const bankTransferInputSchema = z.strictObject({
  invoiceId: z.string().uuid(),
  amountFils: z.number().int().positive(),
  bankReference: z.string().trim().min(3).max(100),
  receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const bankTransferDecisionSchema = z.strictObject({
  approve: z.boolean(),
  note: z.string().trim().max(500).optional(),
});

export const adminCancelSubscriptionSchema = z.strictObject({
  reason,
  /** End now instead of at the period end. No refund unless M-08 applies. */
  immediately: z.boolean().default(false),
});

export const voidInvoiceInputSchema = z.strictObject({ reason });

export const settleRefundInputSchema = z.strictObject({
  bankReference: z.string().trim().min(3).max(100),
});

export const buyAddonInputSchema = z.strictObject({
  productKey: z.string().min(3).max(80),
  quantity: z.number().int().min(1).max(100).default(1),
});
export type BuyAddonInput = z.input<typeof buyAddonInputSchema>;

export const scheduleAddonInputSchema = z.strictObject({
  productKey: z.string().min(3).max(80),
  /** Units that renew at the period end: 0 removes it, the current quantity cancels a change. */
  quantity: z.number().int().min(0).max(100),
});
