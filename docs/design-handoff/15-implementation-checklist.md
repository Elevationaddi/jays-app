# 15. Implementation checklist

For building the approved design into the code. **Do not start before the founder approves the visual design.** Each step keeps behaviour intact; screen IDs are from the [inventory](06-screen-inventory.md).

## Before starting

- [ ] Founder's written approval of the chosen direction and of the screens to build (link it in a new ADR).
- [ ] Final or interim brand values confirmed for this round (still working values unless the founder decides otherwise).
- [ ] Fonts, icons and illustrations: licence checked for commercial use and no cost; files stored in the repo.

## 1. Tokens and brand in one place

- [ ] Update `packages/ui/src/tokens.ts` (colours, spacing, radius, typography); keep the contrast unit test passing and add pairs for new colours.
- [ ] Update `packages/i18n/src/brand.ts` (names in both languages, admin issuer).
- [ ] App name and ID through `apps/customer/app.config.js` (`APP_DISPLAY_NAME`, `APP_ID`), icon and splash through Expo config; nothing registered.
- [ ] Portals: move colours in `app/globals.css` to CSS variables generated from the tokens.

## 2. Components

- [ ] Customer: restyle `components/ui.tsx`, `Picker`, `ModeSwitch`, `Tabs`, `ProductCard`, `Totals`, `Heart`; keep roles, labels, states, 44 pt targets.
- [ ] Portals: restyle `TopBar`, `BusinessNav`, `Workspace`, `Shell`, `ErrorAlert` and the CSS building blocks ([07-components.md](07-components.md)).
- [ ] New components from the design (dialogs, drawers, menus): focus trap, Escape to close, return focus, both directions.

## 3. Navigation

- [ ] Customer tab sets as approved (decide Search and Saved tabs); keep the mode switch and per-mode memory (`apps/customer/src/state.ts`).
- [ ] Business navigation as designed; keep `MODE_TABS`, `resolveMode` and `modeHome` (`apps/business/src/lib/workspace.ts`) and the `/business/{id}/mode/{mode}` route; keep capability filtering.
- [ ] Admin grouped menu; keep role filtering in `Shell.tsx`.

## 4. Screens, in priority order

- [ ] P1 screens, then P2, then P3. For each: all states, both languages, phone, tablet and desktop.
- [ ] Every button, link and field listed for the screen in [screens/](screens/) still exists and works.
- [ ] New labels added to `packages/i18n/src/messages.ts` in both languages (the parity test enforces it).

## 5. Checks per change

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration` pass.
- [ ] `node scripts/design-handoff/audit-portals.mjs` shows 0 accessibility violations, 0 broken links, 0 sideways overflow (needs the local stack with demo data: docs/DEMO_DATA.md).
- [ ] Screenshots refreshed with `capture-portals.mjs` and `capture-customer.mjs`, compared with the approved designs in both languages.
- [ ] Manual pass: keyboard only, VoiceOver or TalkBack, NVDA, 200% text, reduced motion, in English and Arabic.
- [ ] `build-inventory.mjs` and `build-docs.mjs` re-run so this folder matches the code.

## 6. Gaps to build when approved

- [ ] Real card entry on checkout and booking (C-08, C-12): only once a regulated payment provider is explicitly authorized (ADR-0041). Until then payments stay simulated.
- [ ] Email and phone push: only once a provider is authorized. Until then notifications are in-app only.
- [ ] The not-built requirements in [13-gaps.md](13-gaps.md), only those the founder confirms.

## Not allowed

- Changing payment, booking, inventory or approval behaviour to fit a design.
- Paid fonts, icons, maps or services, or any platform beyond Claude, ChatGPT, Vercel, GitHub and Render.
- Registering a name, domain, app ID or store listing.
