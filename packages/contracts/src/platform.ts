import { z } from 'zod';

/** Platform settings and status (ADR-0045). */
const localized = z.object({ en: z.string().min(1).max(300), ar: z.string().min(1).max(300) });

export const PLATFORM_SETTING_KEYS = [
  'maintenance_mode',
  'user_registration',
  'business_registration',
  'new_orders',
  'new_bookings',
  'home_services',
  'promo_codes',
  'reviews',
  // Off by default; production refuses to switch them on before the founder authorizes launch.
  'personal_shopper',
  'luxury_gifting',
] as const;
export const platformSettingKeySchema = z.enum(PLATFORM_SETTING_KEYS);
export type PlatformSettingKeyName = z.infer<typeof platformSettingKeySchema>;

export const platformSettingSchema = z.object({
  key: platformSettingKeySchema,
  enabled: z.boolean(),
  isDefault: z.boolean(),
  message: localized.nullable(),
  reason: z.string().nullable(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type PlatformSettingDto = z.infer<typeof platformSettingSchema>;

/**
 * Changing a switch. Switching maintenance on, or new orders or bookings off, stops the
 * marketplace for everyone, so the admin must type the setting's key to confirm.
 */
export const updatePlatformSettingRequestSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().trim().min(5).max(500),
  message: localized.nullable().default(null),
  confirm: z.string().max(64).optional(),
});
export type UpdatePlatformSettingRequest = z.infer<typeof updatePlatformSettingRequestSchema>;

export const platformSettingHistorySchema = z.array(
  z.object({
    id: z.uuid(),
    key: z.string(),
    from: z.boolean(),
    to: z.boolean(),
    reason: z.string(),
    by: z.string(),
    at: z.string(),
  }),
);

/** The read-only configuration overview shown on the admin settings home. */
export const adminSettingsOverviewSchema = z.object({
  switches: z.array(platformSettingSchema),
  environment: z.object({
    appEnv: z.string(),
    paymentProvider: z.string(),
    mockPaymentOutcomes: z.boolean(),
    notifications: z.string(),
    push: z.string(),
    storage: z.string(),
    malwareScanner: z.string(),
    documentUploads: z.string(),
    signupMode: z.string(),
    schedules: z.string(),
  }),
  commission: z.object({
    defaultBps: z.object({
      shop: z.number().int().nullable(),
      services: z.number().int().nullable(),
    }),
    overrides: z.number().int(),
    pilotPromotionsActive: z.number().int(),
  }),
  marketplace: z.object({
    emiratesEnabled: z.number().int(),
    categories: z.number().int(),
    approvedBusinesses: z.number().int(),
  }),
  tax: z.object({ status: z.string() }),
});
export type AdminSettingsOverview = z.infer<typeof adminSettingsOverviewSchema>;

/** Public status: what customers and businesses can do right now. No authentication. */
export const platformStatusSchema = z.object({
  maintenance: z.boolean(),
  message: localized.nullable(),
  features: z.record(z.string(), z.boolean()),
});
export type PlatformStatus = z.infer<typeof platformStatusSchema>;

/** A commission change notice as the business sees it (ADR-0045). Newest first. */
export const commissionNoticeSchema = z.object({
  id: z.uuid(),
  mode: z.enum(['shop', 'services']),
  scope: z.enum(['platform', 'category', 'business']),
  category: z
    .object({ id: z.uuid(), name: z.object({ en: z.string(), ar: z.string() }) })
    .nullable(),
  previousBps: z.number().int().nullable(),
  newBps: z.number().int(),
  effectiveAt: z.string(),
  reason: z.string(),
  createdAt: z.string(),
});
export type CommissionNotice = z.infer<typeof commissionNoticeSchema>;

/** Security incident register (ADR-0045). Events are append-only. */
export const incidentSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);
export const incidentStatusSchema = z.enum(['open', 'contained', 'resolved']);
export const incidentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  severity: incidentSeveritySchema,
  status: incidentStatusSchema,
  summary: z.string(),
  personalDataInvolved: z.boolean(),
  detectedAt: z.string(),
  containedAt: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
  events: z
    .array(
      z.object({
        id: z.uuid(),
        kind: z.enum(['created', 'note', 'status', 'owner']),
        note: z.string(),
        by: z.string(),
        at: z.string(),
      }),
    )
    .optional(),
});
export type IncidentDto = z.infer<typeof incidentSchema>;
export const createIncidentRequestSchema = z.strictObject({
  title: z.string().trim().min(3).max(200),
  severity: incidentSeveritySchema,
  summary: z.string().trim().min(3).max(4000),
  personalDataInvolved: z.boolean().default(false),
  detectedAt: z.iso.datetime().optional(),
});
export type CreateIncidentRequest = z.infer<typeof createIncidentRequestSchema>;
export const updateIncidentRequestSchema = z.strictObject({
  status: incidentStatusSchema.optional(),
  note: z.string().trim().min(1).max(2000),
});
export type UpdateIncidentRequest = z.infer<typeof updateIncidentRequestSchema>;

/** Risk flags for human review; nothing is blocked automatically (ADR-0045). */
export const riskFlagSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['payment_failures', 'refund_velocity', 'review_burst', 'business_cancellations']),
  subjectType: z.enum(['user', 'business']),
  subjectId: z.uuid(),
  details: z.record(z.string(), z.unknown()),
  status: z.enum(['open', 'dismissed', 'actioned']),
  reviewNote: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
});
export const reviewRiskFlagRequestSchema = z.strictObject({
  status: z.enum(['dismissed', 'actioned']),
  note: z.string().trim().min(3).max(500),
});
export type ReviewRiskFlagRequest = z.infer<typeof reviewRiskFlagRequestSchema>;

/** A crash or error the apps report (ADR-0045). No personal data in the message. */
export const clientErrorReportRequestSchema = z.strictObject({
  app: z.enum(['customer', 'business', 'admin']),
  platform: z.enum(['ios', 'android', 'web']),
  appVersion: z.string().trim().min(1).max(40),
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).nullable().default(null),
  route: z.string().max(200).nullable().default(null),
});
export type ClientErrorReportRequest = z.infer<typeof clientErrorReportRequestSchema>;
export const clientErrorReportSchema = clientErrorReportRequestSchema.extend({
  id: z.uuid(),
  createdAt: z.string(),
});
