# Design handoff

Everything a designer (or Claude Design) needs to design the customer app, the business portal and the admin console, built from the code as it is on 30 November 2026, after the founder's brief of 30 November (first issued 28 November, updated 29 November). It describes what exists and what is missing. It does not propose a visual design.

> **Branding is not final.** "JAYS", the plum colour, the logo placeholder, the app ID `ae.jays.customer`, the icon and the splash are working values (founder decision D1). Do not treat them as the brand. The founder approves the visual design before any redesign starts in code.

## How to read it

| #   | Document                                                                                                                     | What it covers                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | [Overview](01-overview.md)                                                                                                   | The product, the three apps, roles, business types, constraints                                                                                                                                                                                        |
| 2   | [Requirements](02-requirements.md)                                                                                           | Customer, product, service, business product management, business service management, hybrid, finance and admin requirements                                                                                                                           |
| 3   | [Sitemap](03-sitemap.md)                                                                                                     | Every screen of each app as a map                                                                                                                                                                                                                      |
| 4   | [Navigation architecture](04-navigation.md)                                                                                  | Tab bars, the Shop Products / Book Services switch, the Manage Products / Manage Services switch, the admin menu                                                                                                                                       |
| 5   | [Journey maps](05-journeys.md)                                                                                               | 15 journeys (J01 to J15), including the hybrid business (J14), step by step, with screens                                                                                                                                                              |
| 6   | [Screen inventory](06-screen-inventory.md)                                                                                   | All 116 screens, status, links to each specification                                                                                                                                                                                                   |
| —   | [screens/customer.md](screens/customer.md), [screens/business.md](screens/business.md), [screens/admin.md](screens/admin.md) | One specification per screen: role, route and source, purpose, navigation, sections, buttons, forms and fields, dropdowns, search and filters, cards and tables, modals, data and APIs, permissions, validation, states, layouts, Arabic and RTL, gaps |
| 7   | [Component inventory](07-components.md)                                                                                      | Shared components, CSS building blocks and design tokens                                                                                                                                                                                               |
| 8   | [Screen-to-API mapping](08-screen-api-map.md)                                                                                | Every API call per screen, and every screen per endpoint                                                                                                                                                                                               |
| 9   | [Responsive behaviour](09-responsive.md)                                                                                     | Phone, tablet and desktop rules                                                                                                                                                                                                                        |
| 10  | [Arabic, English and RTL](10-language-and-rtl.md)                                                                            | Language switching, mirroring, numbers and mixed text                                                                                                                                                                                                  |
| 11  | [Accessibility](11-accessibility.md)                                                                                         | Targets, what the audit found, what the design must keep                                                                                                                                                                                               |
| 12  | [Acceptance criteria](12-acceptance-criteria.md)                                                                             | What a finished design must satisfy                                                                                                                                                                                                                    |
| 13  | [Screen status and blockers](13-gaps.md)                                                                                     | What was resolved, what is simulated and what blocks production                                                                                                                                                                                        |
| 14  | [Claude Design master prompt](14-claude-design-prompt.md)                                                                    | The prompt to start the visual design                                                                                                                                                                                                                  |
| 15  | [Implementation checklist](15-implementation-checklist.md)                                                                   | Steps to build the approved design without breaking behaviour                                                                                                                                                                                          |
| 16  | [Design system requirements](16-design-system-requirements.md)                                                               | Tokens, components, states, language, accessibility and brand slots the approved design system must provide                                                                                                                                            |

**Status of each screen** (classification of the brief of 30 November 2026): **Implemented and tested**, **Implemented but awaiting hosted testing**, **Simulated**, **Incomplete**, **Intentionally redirected**, **Blocked by approved platform limitations** or **Optional future functionality**, plus a **production gate** naming what production still needs. It appears in the inventory, the CSV and each specification. Items deliberately not built are listed in [13-gaps.md](13-gaps.md).

**Platforms.** Only Claude (including Claude Code and Claude Design), ChatGPT, Vercel, GitHub and Render (ADR-0041, ADR-0043): payments are simulated, notifications are in the app, sign-up codes come from support, and "near me" is a list sorted by distance.

## The founder's deliverables (briefs of 29 and 30 November 2026)

| #   | Deliverable                          | Where                                                                                             |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 1   | UX/UI specification (Markdown)       | This folder: 01 to 16 and [screens/](screens/)                                                    |
| 2   | Storyboard PDF with mind maps        | [storyboard/storyboard.pdf](storyboard/storyboard.pdf)                                            |
| 3   | Screen inventory CSV                 | [screen-inventory.csv](screen-inventory.csv)                                                      |
| 4   | English screenshots                  | [screenshots/en/](screenshots/en/)                                                                |
| 5   | Arabic screenshots                   | [screenshots/ar/](screenshots/ar/)                                                                |
| 6   | Sitemap                              | [03-sitemap.md](03-sitemap.md)                                                                    |
| 7   | Navigation diagrams                  | [04-navigation.md](04-navigation.md) and the storyboard                                           |
| 8   | Customer journeys                    | [05-journeys.md](05-journeys.md#journeys-by-role): J01 to J05, J13, J15                           |
| 9   | Business journeys                    | [05-journeys.md](05-journeys.md#journeys-by-role): J06 to J09, J15                                |
| 9a  | Hybrid business journeys             | [05-journeys.md](05-journeys.md#j14-hybrid-business-one-workspace-for-products-and-services): J14 |
| 10  | Admin journeys                       | [05-journeys.md](05-journeys.md#journeys-by-role): J10 to J12                                     |
| 11  | Component inventory                  | [07-components.md](07-components.md)                                                              |
| 12  | Screen-to-API mapping                | [08-screen-api-map.md](08-screen-api-map.md)                                                      |
| 13  | Design system requirements           | [16-design-system-requirements.md](16-design-system-requirements.md)                              |
| 14  | Claude Design master prompt          | [14-claude-design-prompt.md](14-claude-design-prompt.md)                                          |
| 15  | Implementation checklist             | [15-implementation-checklist.md](15-implementation-checklist.md)                                  |
| 16  | Screen status and blockers           | [13-gaps.md](13-gaps.md)                                                                          |
| 17  | Accessibility and audit results      | [11-accessibility.md](11-accessibility.md), [data/audit-portals.json](data/audit-portals.json)    |
| 18  | Responsive and RTL rules             | [09-responsive.md](09-responsive.md), [10-language-and-rtl.md](10-language-and-rtl.md)            |
| 19  | Requirements and acceptance criteria | [02-requirements.md](02-requirements.md), [12-acceptance-criteria.md](12-acceptance-criteria.md)  |
| 20  | Updated architecture diagram         | Storyboard, first page (five approved platforms)                                                  |

Other material in this folder:

- [storyboard/storyboard.pdf](storyboard/storyboard.pdf): 15 visual flows and mind maps (architecture, gateway, shopping, booking, account, the three business types, admin, merchant onboarding, and the order, appointment, payment, refund and support lifecycles). The source is [storyboard/storyboard.html](storyboard/storyboard.html) (Mermaid diagrams).
- [screen-inventory.csv](screen-inventory.csv): the inventory in a spreadsheet (116 rows, one per screen, with status, production gate and status details).
- [screenshots/en/](screenshots/en/) and [screenshots/ar/](screenshots/ar/): 280 screenshot files: every screen in English and Arabic, with the fictional demo data. Portals at 1440 px wide (full page); the customer app on an iPhone 13 (390 × 844), plus a `-full` image where the screen scrolls.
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
