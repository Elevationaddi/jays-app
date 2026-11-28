# Design handoff

Everything a designer (or Claude Design) needs to design the customer app, the business portal and the admin console, built from the code as it is on 28 November 2026. It describes what exists and what is missing. It does not propose a visual design.

> **Branding is not final.** "JAYS", the plum colour, the logo placeholder, the app ID `ae.jays.customer`, the icon and the splash are working values (founder decision D1). Do not treat them as the brand. The founder approves the visual design before any redesign starts in code.

## How to read it

| #   | Document                                                                                                                     | What it covers                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | [Overview](01-overview.md)                                                                                                   | The product, the three apps, roles, business types, constraints                                                                                                                                                                                        |
| 2   | [Requirements](02-requirements.md)                                                                                           | Customer, product, service, business product management, business service management, hybrid, finance and admin requirements                                                                                                                           |
| 3   | [Sitemap](03-sitemap.md)                                                                                                     | Every screen of each app as a map                                                                                                                                                                                                                      |
| 4   | [Navigation architecture](04-navigation.md)                                                                                  | Tab bars, the Shop Products / Book Services switch, the Manage Products / Manage Services switch, the admin menu                                                                                                                                       |
| 5   | [Journey maps](05-journeys.md)                                                                                               | 13 journeys (J01 to J13), step by step, with screens                                                                                                                                                                                                   |
| 6   | [Screen inventory](06-screen-inventory.md)                                                                                   | All 95 screens, status, links to each specification                                                                                                                                                                                                    |
| —   | [screens/customer.md](screens/customer.md), [screens/business.md](screens/business.md), [screens/admin.md](screens/admin.md) | One specification per screen: role, route and source, purpose, navigation, sections, buttons, forms and fields, dropdowns, search and filters, cards and tables, modals, data and APIs, permissions, validation, states, layouts, Arabic and RTL, gaps |
| 7   | [Component inventory](07-components.md)                                                                                      | Shared components, CSS building blocks and design tokens                                                                                                                                                                                               |
| 8   | [Screen-to-API mapping](08-screen-api-map.md)                                                                                | Every API call per screen, and every screen per endpoint                                                                                                                                                                                               |
| 9   | [Responsive behaviour](09-responsive.md)                                                                                     | Phone, tablet and desktop rules                                                                                                                                                                                                                        |
| 10  | [Arabic, English and RTL](10-language-and-rtl.md)                                                                            | Language switching, mirroring, numbers and mixed text                                                                                                                                                                                                  |
| 11  | [Accessibility](11-accessibility.md)                                                                                         | Targets, what the audit found, what the design must keep                                                                                                                                                                                               |
| 12  | [Acceptance criteria](12-acceptance-criteria.md)                                                                             | What a finished design must satisfy                                                                                                                                                                                                                    |
| 13  | [Incomplete and partial screens](13-gaps.md)                                                                                 | What was fixed in the audit and what is still missing                                                                                                                                                                                                  |
| 14  | [Claude Design master prompt](14-claude-design-prompt.md)                                                                    | The prompt to start the visual design                                                                                                                                                                                                                  |
| 15  | [Implementation checklist](15-implementation-checklist.md)                                                                   | Steps to build the approved design without breaking behaviour                                                                                                                                                                                          |

Other material in this folder:

- [storyboard/storyboard.pdf](storyboard/storyboard.pdf): 15 visual flows and mind maps (architecture, gateway, shopping, booking, account, the three business types, admin, merchant onboarding, and the order, appointment, payment, refund and support lifecycles). The source is [storyboard/storyboard.html](storyboard/storyboard.html) (Mermaid diagrams).
- [screen-inventory.csv](screen-inventory.csv): the inventory in a spreadsheet (95 rows, 37 columns).
- [screenshots/en/](screenshots/en/) and [screenshots/ar/](screenshots/ar/): 186 screenshots of every screen in English and Arabic, with the fictional demo data. Portals at 1440 px wide (full page); the customer app on an iPhone 13 (390 × 844), plus a `-full` image where the screen scrolls.
- [data/](data/): the raw inventory (`screens.json`) and the audit results (`audit-portals.json`).

## How it was made (and how to refresh it)

All of it is generated or checked against the running code, with the fictional demo data (docs/DEMO_DATA.md) on a local stack. The scripts are in `scripts/design-handoff/`:

1. `screens.mjs`: the registry of screens, journeys, owners and priorities.
2. `capture-portals.mjs` and `capture-customer.mjs`: screenshots in both languages.
3. `build-inventory.mjs`: reads each screen's code (and the components it uses) for its API calls, permissions, headings, buttons, links, fields, dropdowns, tables, modals, validation and states; writes `data/screens.json` and the CSV.
4. `audit-portals.mjs`: accessibility (axe-core, WCAG 2.1 AA), broken links, sideways overflow and Arabic checks on every portal screen at 1440 px and 390 px.
5. `build-docs.mjs` with `status.mjs`: the per-screen specifications, inventory, API map and gaps.
6. `build-storyboard.mjs`: renders the storyboard to PDF with Mermaid and Chromium (both free and open source).

Only free, open-source tools are used (Playwright, Chromium, axe-core, sharp, Mermaid).

## Functional references

Boutiqaat (shopping) and Fresha (booking) are **functional** references only: how a beauty marketplace and a booking flow are expected to behave. Do not copy their layouts, icons, illustrations, wording or branding.
