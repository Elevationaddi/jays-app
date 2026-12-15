import { z } from 'zod';
import { emirateCodeSchema, isoDateTime, localizedTextSchema } from './identity.js';

/** Operations controls (ADR-0018 D11, D12; ADR-0020). */

export const adminEmirateSchema = z.object({
  code: emirateCodeSchema,
  name: localizedTextSchema,
  enabled: z.boolean(),
  /** Active branches there (bookings stop while the emirate is off). */
  branches: z.number().int(),
  /** Customers who chose it as their emirate. */
  customers: z.number().int(),
});
export type AdminEmirate = z.infer<typeof adminEmirateSchema>;
export const adminEmirateListSchema = z.object({ items: z.array(adminEmirateSchema) });
export const updateEmirateRequestSchema = z.strictObject({ enabled: z.boolean() });

export const supportInfoSchema = z.object({
  /** Proposed hours (D12), in the UAE time zone. */
  hours: z.object({ opens: z.string(), closes: z.string(), timeZone: z.literal('Asia/Dubai') }),
  openNow: z.boolean(),
  /** Target for the first reply, in hours. */
  firstResponseHours: z.number().int(),
  checkedAt: isoDateTime,
});
export type SupportInfo = z.infer<typeof supportInfoSchema>;

const usageMeter = z.object({ used: z.number().int(), limit: z.number().int() });

/** Free-tier usage against the plan limits (ADR-0024, ADR-0033), for the admin dashboard. */
export const platformUsageSchema = z.object({
  /** PostgreSQL database size in bytes (Render Free PostgreSQL: 1 GB). */
  databaseBytes: usageMeter,
  /** Accepted files in bytes, from the API's own records (Vercel Blob: 1 GB). */
  storageBytes: usageMeter,
  /**
   * Whether an email provider is switched on. With none (the approved set-up, ADR-0041), people
   * get in-app notifications only and the email meters below stay at zero.
   */
  emailActive: z.boolean(),
  /** Emails today (UTC) and this month, against EMAIL_DAILY_LIMIT and EMAIL_MONTHLY_LIMIT. */
  emailsToday: usageMeter,
  emailsThisMonth: usageMeter,
  /** In-app notifications stored today (UTC) and this month: the channel actually in use. */
  inAppToday: z.number().int(),
  inAppThisMonth: z.number().int(),
  /** Share of a limit at which the dashboard warns. */
  warnAt: z.number(),
  checkedAt: isoDateTime,
});
export type PlatformUsage = z.infer<typeof platformUsageSchema>;
