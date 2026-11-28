# 12. Acceptance criteria for the design

A design is ready for the founder's approval, and later for building, when all of these hold.

## Coverage

- [ ] Every screen in the [inventory](06-screen-inventory.md) has a design, except redirects (B-07, B-32, A-03, A-34), in **English and Arabic**.
- [ ] Each screen shows its states: loading, empty, error, success, disabled, and "no access" where the screen has permissions ([screens/](screens/) lists them per screen).
- [ ] Phone, tablet and desktop layouts are shown for the portals; phone (and the web preview at tablet and desktop width, if in scope) for the customer app ([09-responsive.md](09-responsive.md)).
- [ ] The 13 journeys in [05-journeys.md](05-journeys.md) can be followed screen by screen in a prototype, including the "can go wrong" branches.
- [ ] The partial and not-built items in [13-gaps.md](13-gaps.md) are either designed (marked as new) or explicitly left out.

## Structure that must not change

- [ ] The customer starts with **Shop Products** and **Book Services** as equal choices, and can switch at any time without losing the basket or their place.
- [ ] Businesses can run **products only, services only, or both**. A hybrid business has a clear **Manage Products / Manage Services** switch; shared areas (dashboard, storefront, reviews, finance, team) stay reachable from both.
- [ ] A mode that is not activated or not approved leads to activation or setup, never a dead end.
- [ ] Every screen keeps the actions it has today (buttons, links and fields listed in [screens/](screens/)) unless the founder removes one.
- [ ] Admin decisions keep a required reason field.

## Honesty of states

- [ ] Payment success, booking confirmation, approval, delivery and refund are shown only after the server confirms them; pending states are visible and explained.
- [ ] Only real availability is shown; no "only 2 left" or "booked 10 times today" unless the data exists.
- [ ] Pilot targets are labelled as targets, not results. Draft legal and tax documents carry their draft notice.
- [ ] Prices include VAT and show delivery or travel fees before payment; the cancellation and return policy is shown before payment.

## Language and direction

- [ ] All text is given in both languages, with no truncation in either.
- [ ] Arabic screens are mirrored correctly; numbers, codes, emails and Latin names keep their direction ([10-language-and-rtl.md](10-language-and-rtl.md)).

## Accessibility

- [ ] Contrast at least 4.5 : 1 for text, 3 : 1 for large text, icons and borders; visible focus; 44 pt targets; layouts work at 200% text ([11-accessibility.md](11-accessibility.md)).
- [ ] Status never relies on colour alone.
- [ ] After building: axe-core shows 0 violations on every portal screen, a keyboard-only and a screen-reader pass in both languages succeed, and no page scrolls sideways at 360 px.

## Branding and cost

- [ ] Branding is presented as options for the founder; nothing is final, registered or bought (name, logo, colours, domain, app ID, icon, splash).
- [ ] Brand values are tokens in one place (colours, fonts, radius, logo, name), so a later rebrand changes one file.
- [ ] Only free fonts, icons and illustrations with licences that allow commercial use; no paid assets or services.
- [ ] Nothing copies Boutiqaat, Fresha or another product's layout, icons, illustrations or wording.

## Approval

- [ ] The founder has approved the visual design in writing before any redesign starts in code (founder instruction of 28 November 2026).
