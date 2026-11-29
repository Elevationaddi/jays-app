# 16. Design system requirements

What the founder's approved design system must provide so that all 96 screens can be built from it in both languages, on phones and on desktops. This lists **requirements**, not a visual direction: colours, type and shapes are the designer's choice, within the limits below. Today's working tokens are in [07-components.md](07-components.md); they are placeholders, not the brand.

Status words used below: **Implemented** (exists in code today), **Incomplete** (exists but needs design work), **Proposed** (needed, not built).

## 1. Brand slots (all provisional until the founder approves)

| Slot                                    | Where it lives in code                                                              | Status                                 |
| --------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------- |
| Product name (today "JAYS")             | `packages/i18n/src/brand.ts`, `APP_DISPLAY_NAME`                                    | Implemented (configurable)             |
| App ID (today `ae.jays.customer`)       | `APP_ID` in `apps/customer/app.config.js`                                           | Implemented (configurable)             |
| Logo, app icon, splash screen           | Not set: the app uses Expo's defaults; to be added in `apps/customer/app.config.js` | Proposed (waits for approved branding) |
| Colour, type, spacing and radius tokens | `packages/ui/src/tokens.ts`                                                         | Implemented (working values)           |
| Portal styles                           | `apps/business/src/app/globals.css`, `apps/admin/src/app/globals.css`               | Implemented (working values)           |

The design must deliver the brand as **tokens** that drop into these files. Nothing in screens should hard-code a brand colour or name.

## 2. Tokens the design must define

- **Colour roles**, not just a palette: page surface, raised surface, border, text, secondary text, primary action, primary action pressed, text on primary, danger, success, warning, information, focus ring, disabled. Each text/background pair must meet **WCAG 2.1 AA** (4.5:1 for body text, 3:1 for large text and icons); a unit test checks the pairs (`packages/ui/src/tokens.test.ts`).
- **Status colours** for lifecycle badges (pending, approved, active, paid, shipped, delivered, canceled, refunded, failed, suspended). Colour must never be the only signal: every badge carries text.
- **Type scale** for Latin and Arabic: at least display, title, heading, body, caption. Body 16 px minimum. Arabic needs its own line height (Arabic script is taller); the font must be free for commercial use (today Inter and IBM Plex Sans Arabic or Noto Sans Arabic).
- **Spacing scale** (today 8-point) and **radius scale**.
- **Elevation** (if used) with a non-shadow fallback, since shadows are faint on some phones.
- **Motion**: durations and easing, with a reduced-motion variant.
- **Breakpoints**: phone (360 to 430 px), tablet (768 px), laptop (1280 px), desktop (1440 px). See [09-responsive.md](09-responsive.md).

## 3. Components the design must cover

Every component needs: default, hover (web), pressed, focused, disabled, loading and error states; English (LTR) and Arabic (RTL); phone and desktop sizes. Touch targets at least 44 × 44 pt.

| Component                                                                                                                                                      | Used on                          | Status                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------- |
| Buttons: primary, secondary, ghost, destructive, icon-only (with label for screen readers)                                                                     | All apps                         | Implemented                                                                     |
| Text field, text area, password with show/hide, number, date and time pickers                                                                                  | All apps                         | Implemented (date/time are basic)                                               |
| Dropdown / select, chips (single and multiple choice), checkbox, radio, switch                                                                                 | All apps                         | Implemented                                                                     |
| Bilingual field pair (English and Arabic side by side)                                                                                                         | Business and admin forms         | Implemented                                                                     |
| Search bar with filters and sort                                                                                                                               | C-03, C-10, admin lists          | Implemented                                                                     |
| Product card, service card, store card, venue card, with wishlist heart                                                                                        | Customer app                     | Implemented                                                                     |
| Price block: price, compare-at price, VAT note, fees, totals                                                                                                   | C-05, C-07, C-08, C-12           | Implemented                                                                     |
| Quantity stepper with stock limit                                                                                                                              | C-05, C-07                       | Implemented                                                                     |
| Slot picker (days and times) and staff picker                                                                                                                  | C-12, B-20                       | Implemented                                                                     |
| Address form and saved address list                                                                                                                            | C-08, C-12 (home services), C-16 | Implemented                                                                     |
| Card payment area that hosts Stripe's own field (Stripe draws the field; the design can set colours, font and radius through Stripe's appearance options only) | C-08, C-12, C-30                 | Implemented (test mode, not yet run against real Stripe)                        |
| Status badge (text plus colour)                                                                                                                                | All apps                         | Implemented                                                                     |
| Timeline / progress (order, store part, booking, refund, ticket)                                                                                               | C-18, C-20, B-16, A-13           | Incomplete (text list today)                                                    |
| Tables with sorting and sideways scroll on phones                                                                                                              | Portals                          | Implemented                                                                     |
| Key-value detail list                                                                                                                                          | Portals                          | Implemented                                                                     |
| Tab row and the **Manage Products / Manage Services** switch                                                                                                   | Business portal                  | Implemented                                                                     |
| **Shop Products / Book Services** switch on the customer home                                                                                                  | Customer app                     | Implemented (must stay, per the founder)                                        |
| Bottom tab bar (customer), side menu (admin), top bar with language switch                                                                                     | All apps                         | Implemented                                                                     |
| Empty state with next action, error state with retry, success message                                                                                          | All apps                         | Implemented                                                                     |
| Confirmation step for risky actions (cancel, refund, suspend, publish)                                                                                         | Portals                          | Incomplete (inline forms today; no dialogs)                                     |
| Reason field for decisions (reject, suspend, refund)                                                                                                           | Business and admin               | Implemented                                                                     |
| Toast / flash message                                                                                                                                          | All apps                         | Implemented (portals), Incomplete (customer app)                                |
| Image gallery and image upload with progress                                                                                                                   | C-05, B-10, B-13                 | Incomplete (basic)                                                              |
| Document upload; scan status (scanning, clean, rejected)                                                                                                       | B-06, A-06                       | Incomplete (upload and file name shown; scan status is not shown to the person) |
| Rating stars and review card                                                                                                                                   | C-05, B-18, A-26                 | Implemented                                                                     |
| Notification list item and push permission prompt                                                                                                              | C-22, account                    | Implemented                                                                     |
| Draft legal notice banner ("draft, not reviewed by a lawyer")                                                                                                  | C-27, C-28, B-31                 | Implemented (must stay until legal review)                                      |
| Test mode banner (staging, test payments)                                                                                                                      | C-08, C-12, C-30                 | Implemented (must stay in staging)                                              |
| Charts for dashboards                                                                                                                                          | B-28, A-04, A-14                 | Proposed                                                                        |
| Map and venue location                                                                                                                                         | Service discovery                | Proposed (see 13-gaps)                                                          |
| Skeleton loaders                                                                                                                                               | All apps                         | Proposed (spinners and text today)                                              |

## 4. Language and direction

- Every component works mirrored for Arabic: layout, icons with direction (back, next, chevrons), progress and sliders. Icons without direction (search, heart, bell) are not mirrored.
- Numbers, prices (AED / د.إ), phone numbers, emails, card numbers and order references stay left-to-right inside Arabic text.
- Text expansion: Arabic and English lengths differ; buttons and tabs must wrap or grow, not cut text.
- Names and other text that people typed (business names, reviews, ticket messages) are shown as typed, in whichever language they were written. The design should not assume they match the interface language.
- Details: [10-language-and-rtl.md](10-language-and-rtl.md).

## 5. Accessibility

WCAG 2.1 AA as the floor: contrast, visible focus, labels on every field, text alternatives for images, no meaning by colour alone, support for large text (200%) without sideways scrolling, reduced motion, and screen reader order matching visual order in both directions. The current portals pass an automated axe-core audit; the design must not regress it. Details: [11-accessibility.md](11-accessibility.md).

## 6. Deliverables the design system should hand back

1. Token file (colours by role, type, spacing, radius, elevation, motion, breakpoints), in a format that maps to `packages/ui/src/tokens.ts`.
2. Component specifications for section 3, with every state, in English and Arabic, phone and desktop.
3. Icon set (free licence, with direction rules) and illustration style for empty states.
4. Logo, app icon (iOS and Android sizes) and splash screen, marked provisional until the founder approves the brand.
5. Stripe Payment Element appearance values (colours, font, radius) matching the tokens.
6. Contrast table for every text/background pair.
