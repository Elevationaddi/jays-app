# Handoff: JOIE — approved visual design for the customer app, business portal and admin console

## Overview

JOIE (working name until now: "JAYS") is a bilingual (English / Arabic, RTL) beauty and services marketplace for the UAE, piloting in Abu Dhabi. Three apps: **Customer app** (Expo / React Native, phone-first), **Business portal** and **Admin console** (Next.js, desktop-first with phone layouts). The code already exists in the monorepo (phases 0–15 merged; nothing deployed). This package carries the **approved visual design** for all 96 screens so the design can be applied to that codebase.

## About the design files

Everything in `design/` is a **design reference built in HTML** — interactive prototypes showing intended look and behaviour. They are **not production code**. The task is to recreate these designs inside the existing monorepo using its established patterns:

- `packages/ui/src/tokens.ts` — tokens
- `packages/i18n/src/brand.ts`, `messages.ts` — brand names and labels
- `apps/customer` (Expo), `apps/business`, `apps/admin` (Next.js), portal `app/globals.css`
- Follow `docs/design-handoff/15-implementation-checklist.md` in the repo step by step. Do not change payment, booking, inventory or approval behaviour to fit a design.

Open `design/Showcase.dc.html` in a browser (needs `support.js` beside it) — it is the single entry point: pick a role, then **Use the app** (every tab/button navigates, shared demo state across roles) or **Screens** (gallery of all 96 screens, grouped by navigation section, EN/AR toggle, desktop/phone switch for Business).

## Fidelity

**High-fidelity.** Colours, type, spacing, radii, states and copy are final for this round. Recreate pixel-faithfully with the codebase's own components. Imagery is a striped placeholder everywhere — real product/salon photography is supplied separately; keep aspect ratios and crops as shown.

## Rename: JAYS → JOIE

- `packages/i18n/src/brand.ts`: name "JOIE" in both languages (Arabic transliteration to be confirmed by founder; use "جوي" provisionally), admin issuer "JOIE Admin".
- `apps/customer/app.config.js`: `APP_DISPLAY_NAME=JOIE`. Do **not** register an app ID, domain or store listing (founder decision D1 still applies).
- Logo: wordmark set in Cormorant Garamond 600, letter-spacing 0.04em, colour rosewood `#6B0B0C` on light surfaces, lemon chiffon `#FFF8CA` on dark.

## Screens

All 96 screens are enumerated in `design/screen-matrix.js` (id, name, app, route, role, priority, journeys). IDs match the repo's inventory (C-01…C-30 customer, B-01…B-31 business, A-01…A-35 admin). Build in priority order P1 → P2 → P3. For each screen the reference is the matching view in the Showcase gallery; the per-role files (`Customer App.dc.html`, `Business Portal.dc.html`, `Admin Console.dc.html`) are the same screens in isolation.

Layout rules that apply across screens:

- **Customer app:** 390 px phone column, 20 px gutters, 4-column grid, 16 px gutter. Bottom tab bar 56 px items, tab label 11 px/500. Mode switch (Shop ↔ Services) in the header; tab sets: Shop = Home, Cart, My orders, Account; Services = Home, Appointments, Account. Sheets slide from the bottom (radius 16 top corners).
- **Business portal:** 1280 px content max, 32 px gutter. Left side nav grouped by section with the **Manage Products | Manage Services** switch at the top; collapses to a top bar + drawer at < 1280 px; phone layouts stack and tables become cards.
- **Admin console:** 1280 px content max; grouped left menu (Overview, Marketplace, Operations, Finance, Support, Settings); toolbar wraps cleanly on narrow widths; dashboard = 6 equal stat cards; numbers never wrap (tabular-nums, min-width).
- Arabic: full mirror (direction rtl), Arabic line-heights from the tokens, no letter-spacing or uppercase, LTR isolation for prices/IDs/emails/phones.

## Interactions & behaviour

- Pressed: opacity .85, 80 ms. Sheet enter: translateY 100%→0, 320 ms `cubic-bezier(0,0,0,1)`. Toast: fade + 8 px rise, 220 ms, auto-dismiss 4 s, pausable. Skeleton shimmer 1.6 s linear infinite. Reduced motion: no transforms, 80 ms opacity fades only.
- Status badges always carry text (never colour-only); map status → tone with `color.status` in tokens.json.
- Focus ring: 2 px `#6B0B0C`, 2 px offset of page surface. Dialogs/drawers: focus trap, Escape closes, focus returns.
- Touch targets ≥ 44 px (list rows 52, buttons 48, tab items 56).
- The cross-role flows demonstrated in the Showcase (order → business dashboard → admin orders; booking → business calendar → admin bookings; admin approval → business onboarding status) already exist in the API; `demo-state.js` only simulates them for the prototype and must **not** be ported.

## State management

No new state. Keep `apps/customer/src/state.ts` (mode memory), `apps/business/src/lib/workspace.ts` (`MODE_TABS`, `resolveMode`, `modeHome`), role filtering in admin `Shell.tsx`. New labels go to `packages/i18n/src/messages.ts` in both languages.

## Design tokens

Authoritative file: `design/tokens.json` (maps 1:1 to `packages/ui/src/tokens.ts`). Summary:

- **Brand:** rosewood `#6B0B0C` (primary action, links, focus), coffee bean `#2D120D` (ink, dark surface), lemon chiffon `#FFF8CA` (warm accent), botticelli `#CDE3E8` (cool accent).
- **Surfaces:** page `#FBF9F4`, raised `#FFFFFF`, sunken `#F3EEE7`, primary tint `#F7E7E7`, overlay `rgba(45,18,13,.48)`.
- **Text:** primary `#2D120D`, secondary `#6B5A55`, tertiary `#9A8B86`, on dark `#FBF9F4`.
- **Borders:** default `#E8E1DA`, strong `#CFC5BD`, focus `#6B0B0C`.
- **Semantic:** success `#1F6B45`/`#E3EFE8`, warning `#7A5200`/`#FFF8CA`, info `#1D5A6B`/`#CDE3E8`, error `#9A2419`/`#FBE4E1`.
- **Type:** display Cormorant Garamond 500 (customer display/section headings only; portals sans-only); sans Figtree; Arabic IBM Plex Sans Arabic / Noto Naskh Arabic (display). Scale: display 40/1.05, title 28/1.2/600, heading 20/1.3/600, body 16/1.55, supporting 14, label 13 uppercase 0.06em, caption 12, price 18 tabular, button 15/600. Body never below 16 px.
- **Spacing:** 4 px unit; scale 0 4 8 12 16 24 32 48 64.
- **Radius:** xs 2 (buttons, fields, chips), sm 6 (cards, thumbnails), md 12, lg 16 (sheets, modals), full (badges, avatars, switch).
- **Elevation:** 1 = `0 2px 16px rgba(45,18,13,.10)`, 2 = `0 12px 40px rgba(45,18,13,.16)`, both with a 1 px strong border.
- **Icons:** lucide, 1.5 stroke, 16/20/24; mirror arrows/chevrons in RTL, never mirror search/heart/bell/check/star.
- **Stripe Appearance API:** values in `tokens.json → stripeAppearance`.

## Assets

- Fonts (Google Fonts, OFL, free): Cormorant Garamond 500/600, Figtree 400–700, IBM Plex Sans Arabic, Noto Naskh Arabic. Store the files in the repo; no runtime Google Fonts call in the apps.
- Icons: lucide (ISC).
- Photography: none supplied yet — every image is a placeholder. Keep the slots and captions.

## Files

- `design/Showcase.dc.html` — hub, interactive apps, 96-screen gallery (entry point)
- `design/Customer App.dc.html`, `Business Portal.dc.html`, `Admin Console.dc.html` — per-role screens
- `design/Phase 3 - Design System.dc.html` — component sheet with states; `Phase 2 - Visual Direction.dc.html` — approved direction
- `design/tokens.json`, `screen-matrix.js` — tokens and the screen registry
- `design/demo-state.js`, `ios-frame.jsx`, `support.js`, `progress.js` — prototype runtime only; do not port

## Suggested Claude Code prompt

> Read `design_handoff_joie/README.md` and `docs/design-handoff/15-implementation-checklist.md`. Rename the working brand JAYS to JOIE per the README. Update `packages/ui/src/tokens.ts` from `design_handoff_joie/design/tokens.json` and generate portal CSS variables from it. Then restyle the shared components, then screens in priority order P1 → P2 → P3 from `screen-matrix.js`, matching the Showcase gallery in both languages. Keep every existing button, field, route, test and behaviour; run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration` and the portal audit after each group of screens. Open a PR per app.
