# ADR-0047: JOIE visual design: brand rename, tokens, bundled fonts and restyled apps

Status: Accepted. The design is approved; the name and the Arabic transliteration stay provisional (D1).

Date: 2026-12-03

## Context

On 3 December 2026 the founder uploaded the approved visual design handoff ("JOIE — approved visual design for the customer app, business portal and admin console"): a README, `tokens.json`, `screen-matrix.js` (96 screens, P1–P3), the Showcase and per-role HTML prototypes, and the design-system pages. The upload is the founder's written approval of the direction and of the screens to build ([15-implementation-checklist.md](../design-handoff/15-implementation-checklist.md), "Before starting"). The handoff renames the working brand JAYS to JOIE.

## Decision

1. **Brand.** `packages/i18n/src/brand.ts` names the product **JOIE** in English and **جوي** in Arabic (provisional transliteration, to be confirmed by the founder); the admin TOTP issuer becomes "JOIE Admin" for new enrolments (existing authenticator entries keep working, the issuer is only a label). Every user-facing string that named JAYS now uses `BRAND`. The Expo display name is JOIE. Internal identifiers stay as they are: package names (`@jays/*`), the app ID `ae.jays.customer`, the link scheme `jays`, database names, environment variables and Vercel project names. Nothing is registered: no app ID, domain, store listing or trademark (D1).
2. **Tokens.** `packages/ui/src/tokens.ts` carries `tokens.json` 1:1 (colour groups, status → tone map, type scale with Arabic line heights, 4 px spacing, radii, elevation, motion, touch targets, breakpoints). The older flat names (`colors.accent`, `colors.surface`…) are kept as aliases of the new values so existing screens change palette without code changes. `tokenCss()` renders them as CSS custom properties; `scripts/design/sync-tokens.mjs` writes `apps/business|admin/src/app/tokens.css` and a unit test fails if the file drifts.
3. **Fonts are bundled, never fetched.** Cormorant Garamond, Figtree, IBM Plex Sans Arabic and Noto Naskh Arabic (SIL OFL 1.1, free for commercial use) are stored in `packages/ui/fonts` (licences in `LICENSES.md`) and copied into the apps by the sync script: WOFF2 subsets for the portals (loaded with `next/font/local`, served from `/_next/static`) and TTFs for the customer app (`expo-font`). No app calls Google Fonts at runtime. Icons follow lucide (ISC) where an icon set is needed.
4. **Restyle, not rebuild.** Each app is restyled in its own pull request (business portal, admin console, customer app), shared components first, then screens in P1 → P2 → P3 order. Routes, fields, buttons, capabilities, role filtering, `MODE_TABS`/`resolveMode`/`modeHome`, mode memory and every payment, booking, inventory and approval rule stay exactly as they are. The prototype runtime (`demo-state.js`, `ios-frame.jsx`, `support.js`, `progress.js`) is not ported.
5. **Stripe Appearance values** from the handoff are stored as `stripeAppearance` for when a regulated payment provider is approved; payments stay simulated (ADR-0041).

## Consequences

- One file changes the name everywhere; renaming again (for example after the trademark search) is a one-line change plus the Expo config.
- The apps grow by about 0.4 MB (portal fonts) and 1.8 MB (customer native fonts).
- Staging is unaffected apart from the visible name: no environment variable, project name or URL changes.
- The provisional Arabic name جوي must be confirmed by the founder before any public use.
