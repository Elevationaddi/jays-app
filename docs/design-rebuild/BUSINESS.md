# Business portal: rebuilt to the approved JOIE layouts

Source of truth: `design-handoff/joie-approved-2026-12-03/Business Portal.dc.html` (rendered locally
screen by screen at 1440 px). Each image in `business/` puts the approved prototype (left) next to the
built portal (right) on local demo data (Oud & Orchid, fictional), captured with
`scripts/design-rebuild/capture-portal.mjs`.

| Screen                | What was rebuilt                                                                                                | Status                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| B-01 to B-03 Sign in  | Centred card, wordmark, language switch                                                                         | Already matched; fields follow the API (one email or mobile field)        |
| B-04 Gateway          | Workspace cards with roles and status, two mode cards each, invitations, add and leave a business               | Matches                                                                   |
| B-05 New business     | Single card form                                                                                                | Already matched in structure (offer chosen with checkboxes)               |
| B-06 Onboarding       | Status badge and banner, checklist column, mode and document panels                                             | Matches; upload form unchanged                                            |
| B-07 Mode redirect    | Redirect to the onboarding checklist                                                                            | Intentional redirect, kept                                                |
| B-08 Dashboard        | KPI tiles, today's appointments or recent orders, needs attention, next payout with 14 day bars                 | Matches (services and shop modes)                                         |
| B-09 Storefront       | Logo and banner panels first, text panel, sticky live preview, Save in the header                               | Matches (no Instagram, phone or hours fields: not in the storefront data) |
| B-10 Products         | Count subtitle, status chips, search, rows with thumb, options, price, stock and status                         | Matches                                                                   |
| B-11 New product      | Back link, details and first variant panels, Cancel and Create                                                  | Matches                                                                   |
| B-12 Product editor   | Header actions (archive, save, submit), images grid with cover tag, details, variants column                    | Matches (no history panel: the API has no product history)                |
| B-13 Inventory        | Four KPI tiles, stock stepper (+1 / −1 with reasons), alert level, other change                                 | Matches                                                                   |
| B-14 Delivery         | One card per emirate with each method's fee, free-over, min and max days; Save in the header                    | Matches                                                                   |
| B-15 / B-16 Orders    | Status chips and rows; order detail with step track, fulfilment, items, customer, timeline                      | Matches                                                                   |
| B-17 Returns          | Open returns expanded with approve / reject / receive, the rest as rows                                         | Matches (no demo returns locally)                                         |
| B-18 Reviews          | Review panels with stars and reply box, rating breakdown                                                        | Matches                                                                   |
| B-19 Calendar         | Day grid with a column per professional, off-shift shading, time blocks; week and month views; Block time panel | Matches; blocking time adds and removes real blocks                       |
| B-20 Booking detail   | Back link, status, actions with policy, amounts, client, home-visit box, history                                | Matches                                                                   |
| B-21 to B-23 Services | Services grouped by category, branches panel; service detail with add-ons; branch detail with closures          | Matches                                                                   |
| B-24 Home services    | Coverage areas with travel fee, travel buffer and minimum, status and licence panels                            | Matches in structure (no map: no mapping provider is approved)            |
| B-25 Portfolio        | Photo grid with tags and an Add tile, upload panel                                                              | Matches                                                                   |
| B-26 / B-27 Staff     | Staff cards with shift summary and status, no-shift banner; weekly shifts by day, profile, breaks and leave     | Matches                                                                   |
| B-28 Finance          | KPI tiles (commission highlighted), tabs, tables in panels, payout account panel                                | Matches in structure (no revenue breakdown chart: no per-category totals) |
| B-29 Tax document     | Title with number, draft banner, document with issuer, bill-to, lines and totals, Print or save as PDF          | Matches                                                                   |
| B-30 Team             | Member rows with avatar, permissions and status; invite and invitation-link panels                              | Matches                                                                   |

## Deliberate differences

- Nothing is invented: where the design shows data the platform does not hold (maps, product
  history, revenue by category, Instagram handle), the element is left out rather than faked.
- Forms keep their existing field names and server actions, so validation, permissions and the
  end-to-end smoke test are unchanged.
- Week and month calendar views and the Block time panel are built from the B-19 day design, which
  the handoff only showed in day view.
