# 11. Accessibility

## Target

**WCAG 2.1 level AA** in both languages, on every screen of the three apps (docs/08-design.md, docs/09-security-testing.md).

## What was checked

| Check                                       | Scope                                                                                                               | Result                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| axe-core (WCAG 2.0 and 2.1, A and AA rules) | All 71 portal screens with their own page, English and Arabic, at 1440 px (re-run 29 November with the new screens) | **0 violations**                                                                         |
| Every internal link on each page            | Portal screens, English                                                                                             | **0 broken links**                                                                       |
| Sideways scrolling at 390 px                | Portal screens, English and Arabic                                                                                  | **0** after this round (was 137 page views)                                              |
| `dir="rtl"` on Arabic pages                 | Portal screens                                                                                                      | Correct on all                                                                           |
| Colour contrast of design tokens            | `packages/ui` unit test                                                                                             | Text pairs at least 4.5 : 1                                                              |
| Customer app                                | Screenshot review in both languages                                                                                 | No automated audit (React Native); components set accessibility roles, labels and states |

Results: [data/audit-portals.json](data/audit-portals.json). Script: `scripts/design-handoff/audit-portals.mjs`.

An automated audit finds about a third of accessibility problems. Keyboard-only use, screen readers (VoiceOver, TalkBack, NVDA) in both languages and 200% text have **not** been tested by a person yet; they belong in the acceptance tests of the new design.

## What the current build does (keep it)

- Every form field has a visible label linked to it; errors are announced (`role="alert"`) and say how to fix the problem.
- Status is never colour only: badges always carry text.
- Buttons are real buttons and links are real links; the current page in a menu has `aria-current="page"`.
- Ratings are read as a sentence ("4.6 out of 5, 23 reviews"), not as stars.
- Buttons that are working announce "busy" and cannot be pressed twice; payments and orders are idempotent anyway.
- Touch targets are at least 44 pt; body text at least 16 px.
- Images that carry no information have empty alternative text; product images have the product name nearby.
- Time is shown in the Asia/Dubai zone with the date, never as a relative time only.

## What the design must provide

- **Contrast:** at least 4.5 : 1 for text and 3 : 1 for large text, icons and field borders, including on photos and in disabled states that still convey information.
- **Focus:** a visible focus style on every interactive element, in both directions; logical focus order; focus moved to the new content after a step change (checkout, booking) and to the message after an error.
- **Motion:** respect "reduce motion"; no auto-playing carousels without a pause control.
- **Text size:** layouts that survive 200% text (wrap, do not truncate prices or actions).
- **Touch:** 44 × 44 pt targets with spacing; no gestures without a button alternative (for example, swipe to delete also needs a delete button).
- **Forms:** labels outside fields (not placeholder-only), required fields marked in text, errors next to the field and summarised at the top of long forms.
- **Dialogs and panels:** if the design adds pop-up dialogs (reason dialogs, confirmations), they must trap focus, close with Escape and return focus.
- **Arabic:** screen-reader labels in Arabic; numbers and codes read correctly inside Arabic sentences.
- **Offline:** an offline state that says what still works; booking and payment cannot be submitted offline.
