import { z } from 'zod';
import { isoDateTime, tokenPairSchema } from './identity.js';

/**
 * Staging-only demonstration portal (ADR-0049). One protected entry point from which the founder
 * and enrolled testers open each fictional demo account without typing its password. Never
 * available in production: the API refuses `DEMO_PORTAL=on` with `APP_ENV=production`, and every
 * portal and app checks {@link demoPortalEnabled} before showing or serving anything.
 */

/** The demo experiences the portal can open. */
export const DEMO_PERSONAS = [
  'customer',
  'customer_new',
  'business_product',
  'business_service',
  'business_hybrid',
  'business_new',
  'admin',
] as const;
export type DemoPersona = (typeof DEMO_PERSONAS)[number];
export const demoPersonaSchema = z.enum(DEMO_PERSONAS);

/** Which application each persona opens. */
export type DemoApp = 'customer' | 'business' | 'admin';
export const DEMO_PERSONA_APP: Record<DemoPersona, DemoApp> = {
  customer: 'customer',
  customer_new: 'customer',
  business_product: 'business',
  business_service: 'business',
  business_hybrid: 'business',
  business_new: 'business',
  admin: 'admin',
};

/** Personas offered by the switcher bar in every app (new-user journeys start from the portal). */
export const DEMO_SWITCH_PERSONAS = [
  'customer',
  'business_product',
  'business_service',
  'business_hybrid',
  'admin',
] as const satisfies readonly DemoPersona[];

export const DEMO_PERSONA_LABELS: Record<DemoPersona, string> = {
  customer: 'Customer',
  customer_new: 'New customer (registration)',
  business_product: 'Product Business',
  business_service: 'Service Business',
  business_hybrid: 'Hybrid Business',
  business_new: 'New business (onboarding)',
  admin: 'Administrator',
};

/**
 * True only on private staging (or local development and tests) with the portal switched on.
 * Production can never pass: `APP_ENV=production` returns false whatever the switch says.
 */
export function demoPortalEnabled(env: {
  APP_ENV?: string | undefined;
  DEMO_PORTAL?: string | undefined;
}): boolean {
  if (env.DEMO_PORTAL !== 'on') return false;
  return env.APP_ENV === 'staging' || env.APP_ENV === 'local' || env.APP_ENV === 'test';
}

/** Header carrying the server-to-server secret shared by the portal host and the API. */
export const DEMO_PORTAL_SECRET_HEADER = 'x-demo-portal-secret';
/** Header carrying an operator's portal session token (portal server to API only). */
export const DEMO_PORTAL_SESSION_HEADER = 'x-demo-portal-session';

const totpCode = z.string().regex(/^\d{6}$/, 'must be a 6-digit code');
const label = z.string().trim().min(2).max(60);

export const demoBootstrapRequestSchema = z.strictObject({ label });
export const demoAddOperatorRequestSchema = z.strictObject({ label });
export const demoEnrollmentSchema = z.object({
  token: z.string(),
  expiresAt: isoDateTime,
});
export const demoEnrollmentViewSchema = z.object({
  label: z.string(),
  otpauthUri: z.string(),
  secret: z.string(),
  expiresAt: isoDateTime,
});
export const demoEnrollmentConfirmSchema = z.strictObject({ code: totpCode });
export const demoSignInRequestSchema = z.strictObject({ label, code: totpCode });
export const demoPortalSessionSchema = z.object({
  token: z.string(),
  expiresAt: isoDateTime,
  operator: z.object({ id: z.uuid(), label: z.string() }),
});

export const demoOperatorSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  status: z.enum(['pending', 'active', 'revoked']),
  createdAt: isoDateTime,
  enrolledAt: isoDateTime.nullable(),
  lastSignInAt: isoDateTime.nullable(),
});

export const demoPersonaInfoSchema = z.object({
  persona: demoPersonaSchema,
  app: z.enum(['customer', 'business', 'admin']),
  label: z.string(),
  available: z.boolean(),
  account: z.string().nullable(),
  detail: z.string().nullable(),
});

export const demoPortalStateSchema = z.object({
  operatorsExist: z.boolean(),
  databaseReady: z.boolean(),
  demoLoaded: z.boolean(),
});

export const demoPortalOverviewSchema = z.object({
  operator: z.object({ id: z.uuid(), label: z.string() }),
  personas: z.array(demoPersonaInfoSchema),
  operators: z.array(demoOperatorSchema),
  data: z.object({
    databaseReady: z.boolean(),
    demoLoaded: z.boolean(),
    counts: z.record(z.string(), z.number()),
    lastReset: z
      .object({
        at: isoDateTime,
        by: z.string(),
        status: z.enum(['running', 'succeeded', 'failed']),
        detail: z.string().nullable(),
      })
      .nullable(),
  }),
  recentActivity: z.array(
    z.object({ at: isoDateTime, operator: z.string().nullable(), action: z.string() }),
  ),
});
export type DemoPortalOverview = z.infer<typeof demoPortalOverviewSchema>;

export const demoHandoffRequestSchema = z.strictObject({ persona: demoPersonaSchema });
export const demoHandoffSchema = z.object({
  code: z.string(),
  app: z.enum(['customer', 'business', 'admin']),
  expiresAt: isoDateTime,
});

export const demoRedeemRequestSchema = z.strictObject({
  code: z.string().min(20).max(200),
  app: z.enum(['customer', 'business', 'admin']),
});
export const demoRedeemResponseSchema = z.object({
  persona: demoPersonaSchema,
  audience: z.enum(['user', 'admin']),
  tokens: tokenPairSchema,
  /** Business personas: the business to open and, for the hybrid account, the workspace. */
  businessId: z.uuid().nullable(),
  workspace: z.enum(['shop', 'services']).nullable(),
});
export type DemoRedeemResponse = z.infer<typeof demoRedeemResponseSchema>;

export const demoAdminMfaTestSchema = z.object({
  email: z.string(),
  password: z.string(),
  otpauthUri: z.string(),
  secret: z.string(),
});

export const demoResetRequestSchema = z.strictObject({
  confirm: z.literal('reset-demo-data'),
});
export const demoResetResultSchema = z.object({
  status: z.enum(['succeeded', 'failed']),
  durationMs: z.number(),
  summary: z.record(z.string(), z.number()),
  detail: z.string().nullable(),
});
