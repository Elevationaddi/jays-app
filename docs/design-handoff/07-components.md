# 7. Component inventory

What the interface is built from today. The new design can replace the look of every item here; it should keep the behaviour listed. Usage counts per screen are in [screen-inventory.csv](screen-inventory.csv) (columns `components` and `classes`).

## Design tokens (working values, not the brand)

From `packages/ui/src/tokens.ts`, shared by all three apps. Proposed in docs/08-design.md; not final (founder decision D1).

| Token           | Value                                             | Use                                           |
| --------------- | ------------------------------------------------- | --------------------------------------------- |
| `surface`       | #FBF8F4                                           | Page background (warm white)                  |
| `surfaceRaised` | #FFFFFF                                           | Cards                                         |
| `border`        | #E4DED6                                           | Card and field borders                        |
| `text`          | #26221F                                           | Body text (charcoal)                          |
| `textMuted`     | #5E5751                                           | Secondary text                                |
| `accent`        | #6B3F5E                                           | Primary buttons, selected states (muted plum) |
| `accentHover`   | #56304B                                           | Hover and pressed                             |
| `onAccent`      | #FFFFFF                                           | Text on accent                                |
| `danger`        | #A12A2A                                           | Errors, destructive buttons                   |
| `success`       | #2D6A3E                                           | Paid, approved, confirmations                 |
| Spacing         | 0, 8, 16, 24, 32, 40, 48, 64                      | 8-point scale                                 |
| Radius          | 6, 12, 20                                         | Small, medium, large                          |
| Body text       | 16 px minimum                                     |                                               |
| Touch target    | 44 pt minimum                                     |                                               |
| Latin font      | Inter, system-ui                                  |                                               |
| Arabic font     | IBM Plex Sans Arabic, Noto Sans Arabic, system-ui | Free fonts                                    |

Colour contrast of the token pairs is checked by a unit test (`packages/ui/src/tokens.test.ts`, WCAG AA). Brand name and admin issuer: `packages/i18n/src/brand.ts`. App name and ID: `apps/customer/app.config.js`.

## Customer app (React Native)

| Component                | File                           | Behaviour to keep                                                                                               |
| ------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Screen                   | `components/ui.tsx`            | Safe-area page with scroll and an optional footer (the tab bar)                                                 |
| Title, Body              | `components/ui.tsx`            | Heading level 1 and body text; muted variant                                                                    |
| Button                   | `components/ui.tsx`            | Variants primary, secondary, ghost; disabled and busy (dimmed, announced as busy to screen readers); 44 pt high |
| Field                    | `components/ui.tsx`            | Label above, error text below, announced to screen readers                                                      |
| Banner                   | `components/ui.tsx`            | Error or info, with an optional action (retry)                                                                  |
| Checkbox                 | `components/ui.tsx`            | Consents and confirmations                                                                                      |
| Chips, MultiChips        | `components/Picker.tsx`        | Single and multiple choice (emirate, category, sort, filters, time slots)                                       |
| ModeSwitch               | `components/ModeSwitch.tsx`    | Shop Products / Book Services, a tab list for screen readers                                                    |
| Tabs                     | `components/Tabs.tsx`          | Bottom tab bar that changes with the mode; cart count                                                           |
| ProductCard, RatingLine  | `components/ProductCard.tsx`   | Image, name, store, price and sale price, rating with count (rating read as a sentence)                         |
| Heart                    | `components/Heart.tsx`         | Wishlist toggle with an accessible label; asks to sign in when needed                                           |
| Totals                   | `components/Totals.tsx`        | Subtotal, delivery, VAT and total, in AED                                                                       |
| Invoices                 | `components/Invoices.tsx`      | Tax documents for an order or booking                                                                           |
| ReviewForm, ShipmentCare | `components/AfterSales.tsx`    | Rating and review; cancel and return actions per shipment                                                       |
| VenueServices            | `components/VenueServices.tsx` | Services of a venue with duration, price and a book button                                                      |

## Business portal and admin console (Next.js)

| Component                                  | File                                                | Behaviour to keep                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| TopBar                                     | `components/TopBar.tsx` (both)                      | Working name, surface label, language switch, account name, sign out. The staging notice banner is in the page layout (`app/layout.tsx`) |
| BusinessNav                                | `apps/business/src/components/BusinessNav.tsx`      | Manage Products / Manage Services switch and capability-filtered tabs; `aria-current` on the current page                                |
| Workspace                                  | `apps/business/src/components/Workspace.tsx`        | Frame of each workspace page: business name, navigation, title, intro, error and notice messages                                         |
| Shell                                      | `apps/admin/src/components/Shell.tsx`               | Admin side menu (role-filtered) and content area                                                                                         |
| ErrorAlert                                 | `components/ErrorAlert.tsx` (both)                  | Turns an API error code into a translated message (`role="alert"`)                                                                       |
| ProductFields, ScheduleFields, StaffFields | `apps/business/src/components/`                     | Reusable form sections (bilingual names, weekly hours, shifts)                                                                           |
| DirectUploadForm                           | `apps/business/src/components/DirectUploadForm.tsx` | Upload straight to signed storage, then ask the API to check and scan the file; shows refusal reasons                                    |
| TaxDocumentView                            | `components/TaxDocumentView.tsx` (both)             | Tax invoice and credit note layout (draft notice)                                                                                        |

### CSS building blocks (`app/globals.css` in each portal)

| Class                                                                                                                                                                                          | What it is                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `.page`, `.narrow`, `.stack`, `.row`, `.split`, `.grid2`                                                                                                                                       | Page width and layout helpers (`.grid2` stacks on narrow screens)                          |
| `.topbar`, `.brand`, `.staging-notice`                                                                                                                                                         | Top bar                                                                                    |
| `.tabs`, `.mode-switch`, `.switcher`                                                                                                                                                           | Tab row (wraps), mode switch, business picker                                              |
| `.admin-layout`, `.admin-nav`, `.admin-main`                                                                                                                                                   | Admin frame (side menu becomes a row at ≤ 800 px)                                          |
| `.card`, `.cards`, `.stats`, `.card.stat`                                                                                                                                                      | Cards, card grids, figures                                                                 |
| `.btn` with `.secondary`, `.ghost`, `.danger`, `.block`                                                                                                                                        | Buttons                                                                                    |
| `.alert.error`, `.alert.info`                                                                                                                                                                  | Messages                                                                                   |
| `.badge` with a status (draft, submitted, under_review, approved, rejected, suspended, active, paid, delivered, canceled, confirmed, checked_in, completed, no_show, held, expired, archived…) | Status labels; text always present (never colour only)                                     |
| `.table-wrap`, `table`                                                                                                                                                                         | Tables that scroll sideways inside their card                                              |
| `.field`, `.check`, `.check-group`, `.inline-form`, `.action-form`, `.filters`, `.chips`                                                                                                       | Forms and filters                                                                          |
| `.list`, `.meta`, `.kv`, `.timeline`, `.history`, `.conversation`, `.steps`, `.checklist`                                                                                                      | Lists, key-value details, timelines, audit history, ticket conversations, onboarding steps |
| `.gallery`, `.thumb`, `.upload`, `.store-banner`, `.store-head`, `.store-logo`, `.store-preview`                                                                                               | Media and storefront preview                                                               |
| `.chart`                                                                                                                                                                                       | Simple bar charts on dashboards                                                            |
| `.ltr`, `.ltr-inline`                                                                                                                                                                          | Keep IDs, SKUs, emails, amounts left to right inside Arabic text                           |
| `.sr-only`, `.secret`                                                                                                                                                                          | Screen-reader-only text; masked values                                                     |

## Patterns used across screens

- **Status badge** with text: every entity with a lifecycle (business, product, service, order, booking, return, refund, payout, ticket, legal document).
- **Reason dialog**: admin and business decisions that need a reason (a required text field in the action form; there are no pop-up dialogs today).
- **Expandable panel** (`<details>`): secondary or risky actions (for example "Leave business").
- **Flash message** after an action, from the address (`?error=` or a notice).
- **Empty state** with the next action; **error state** with a translated message.
- **Bilingual input pairs**: English and Arabic fields side by side for names and descriptions.
