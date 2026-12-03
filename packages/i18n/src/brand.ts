/**
 * Branding in one place (founder decision D1, ADR-0018, ADR-0047). "JOIE" is the name of the
 * approved visual design (3 December 2026), replacing the working name "JAYS". It is still
 * provisional: the Arabic transliteration "جوي" awaits the founder's confirmation, and nothing
 * (app ID, domain, store listing, trademark) is registered. Change it here and every surface
 * follows: web titles and top bars, the customer app, notification templates that use {app},
 * and the admin TOTP issuer. Colours live in @jays/ui tokens; the Expo display name is in
 * apps/customer/app.json (APP_DISPLAY_NAME overrides it per build).
 */
export const BRAND = {
  /** The Arabic name is provisional until the founder confirms the transliteration. */
  name: { en: 'JOIE', ar: 'جوي' },
  /** Shown in authenticator apps next to admin codes (new enrolments only). */
  adminIssuer: 'JOIE Admin',
  /** True until branding and trademark are approved; surfaces can show a "working name" note. */
  provisional: true,
} as const;
