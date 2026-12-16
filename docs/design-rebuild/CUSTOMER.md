# Customer app: rebuilt to the approved JOIE layouts

Source of truth: `design-handoff/joie-approved-2026-12-03/Customer App.dc.html` (rendered locally
screen by screen). Each image in `customer/` puts the approved prototype (left) next to the built
app (right) on local demo data, captured with `scripts/design-rebuild/capture-customer.mjs`.

| Screen                            | What was rebuilt                                                                                                               | Status                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| C-01 Welcome                      | Wordmark, language, hero image, emirate with change sheet, Shop / Services side by side                                        | Matches                                                                                                 |
| C-02 Shop home                    | Header with basket, mode segment, search trigger, category tabs, hero, best sellers grid, featured stores band, trending rail  | Matches (hero from live campaign or featured store)                                                     |
| C-03 Product search               | Live search field, filter and category chips, results line, sort and filter sheets                                             | Matches                                                                                                 |
| C-04 Store                        | Cover, serif name, verified line, also-books band, Products / About tabs, grid                                                 | Matches                                                                                                 |
| C-05 Product                      | Paged gallery, save, brand and stock, options, accordions, reviews, more-from rail                                             | Matches, plus a sticky Add to basket bar                                                                |
| C-06 Wishlist                     | Count, grid with Add to basket under each item                                                                                 | Matches                                                                                                 |
| C-07 Basket                       | Store groups, steppers, warm notice, sticky totals                                                                             | Matches (delivery shown at checkout)                                                                    |
| C-08 Checkout                     | Three-step bar, address cards and sheet, payment, review                                                                       | Matches                                                                                                 |
| C-09 Services home                | Category tiles with Home visits, hero, top rated venues, popular services                                                      | Matches                                                                                                 |
| C-10 Service search               | Same top as C-03, quick tags, service rows, filter sheet                                                                       | Layout matches; list shows an error locally until the services-browse fix (PR #48) is on main           |
| C-11 Venue                        | Gallery, save, rating and hours, Directions and Shop chips, Services / Staff / Reviews / Portfolio                             | Matches (no Call: no phone in the data)                                                                 |
| C-12 Booking                      | Four steps: professional cards with next free times and add-ons, month calendar and time grid, where / notes / policy, summary | Matches (C-12b to d show the later steps)                                                               |
| C-13 to C-15 Sign in, code, reset | Back arrow, wordmark, tabs, Show toggle, six code boxes                                                                        | Matches                                                                                                 |
| C-16 Account                      | Profile card, counters, settings list, sign out                                                                                | Matches (no saved cards: payments are simulated)                                                        |
| C-17 / C-18 Orders                | Tabs, rows with photo and summary, tracking dots, courier reference, actions                                                   | Matches                                                                                                 |
| C-19 / C-20 Appointments          | Tabs, date tiles, cool header card, facts, actions, refund preview                                                             | Matches                                                                                                 |
| C-21 to C-23 Support              | Requests, common questions, new request, conversation bubbles with reply bar                                                   | Matches                                                                                                 |
| C-24 Tax document                 | One invoice card with table and totals                                                                                         | Matches (PDF export not built)                                                                          |
| C-25 Notifications                | Mark all read, device switch, rows with unread dots                                                                            | Matches                                                                                                 |
| C-26 Privacy                      | Switches, your data, danger zone                                                                                               | Matches                                                                                                 |
| C-27 / C-28 Legal                 | Draft notice, document rows, document text                                                                                     | Matches (no documents published in local data)                                                          |
| C-29 Unsubscribe                  | Wordmark, serif title, one button                                                                                              | Matches                                                                                                 |
| C-30 Card page                    | Secure line, amount, test-mode payment                                                                                         | Matches; the simulated system shows Pay / Decline instead of card fields (no card provider is approved) |

## Deliberate differences

- Tab bar follows the prototype (Home, Search, Orders & bookings, Account); the basket is in the header.
- Nothing is invented: images, prices, hours and next free times come from the API; where the design
  shows data the platform does not hold (venue phone, saved cards, map), the element is left out.
- Category, brand, venue directory and saved-venue screens were not in the handoff; they keep the
  JOIE system and are covered by the design brief for undesigned screens.

## Merged with the monetization and web-history work (16 Dec 2026)

- Appointment amounts on C-19, C-20 and the booking pay page (C-30) use `payableFils`, the price plus
  JOIE's customer service fee and its VAT where the business is on a plan (ADR-0049). The pay page shows
  the service fee line the server returns; no fee is computed in the app. Businesses on the commission
  model show no fee line, as before.
- Radio controls in the rebuilt kit (RadioCard, Radio, chips) announce their state with
  `aria-checked`, matching the accessibility fix on main.
- Browser back and forward, reload and the offline status bar from main work on every rebuilt screen.
