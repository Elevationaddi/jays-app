# Admin console: rebuilt to the approved JOIE layouts

Source of truth: `design-handoff/joie-approved-2026-12-03/Admin Console.dc.html` (rendered locally
screen by screen at 1440 px). Each image in `admin/` puts the approved prototype (left) next to the
built console (right) on local demo data, captured with `scripts/design-rebuild/capture-admin.mjs`.

| Screen                   | What was rebuilt                                                                                                  | Status                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| A-04 Dashboard           | Six open-work tiles linking to their queues, period KPIs, stacked shop and services chart, recent activity, usage | Matches; usage keeps the in-app fields (no email provider) |
| A-05 to A-13 Marketplace | JOIE header with subtitle and actions, chip filters, tables in panels; detail pages with back link and status     | Matches in structure                                       |
| A-14 to A-23 Finance     | Underline sub-navigation, panels, KPI tiles; payment and tax document detail with back links                      | Matches in structure                                       |
| A-24 / A-25 Support      | Queue chips and rows; ticket header with status, priority and escalation badges                                   | Matches in structure                                       |
| A-26 to A-33 Platform    | Reviews, notifications, content, legal, operations, pilot and security on the same header and panel patterns      | Matches in structure                                       |
| A-01 to A-03, A-34       | Sign in, invitation, authenticator set-up; root redirect                                                          | Already matched; A-34 is the intentional redirect          |

## Deliberate differences

- The prototype names outside providers (a card processor, an email service, a push service, a hosted
  database). The console names none: payments are simulated, notifications are in-app, and storage
  and database follow the five approved platforms.
- No global search box: the API has no cross-entity search. Each list keeps its own filters.
- Figures the platform does not hold (marketplace-wide totals by category, provider balances) are left out
  rather than faked.
