# 1. Overview

## The product

A UAE marketplace for beauty and lifestyle with two experiences side by side:

- **Shop Products:** buy from many independent stores in one basket (makeup, skincare, haircare, fragrance, fashion, accessories, bath and body). Each store delivers its own part of the order.
- **Book Services:** book appointments at salons and spas, or at home where a business offers home visits (hair, nails, makeup, brows and lashes, spa, non-medical wellness). Medical and clinical services are excluded (founder decision D10).

Arabic and English, prices in AED including VAT, all seven emirates (the pilot is planned for Abu Dhabi). Businesses are the sellers; the platform is a disclosed intermediary that takes a commission (proposed 10%, founder decision D2 and D3). Payments go through Stripe Connect in **test mode only**.

## Three apps

| App             | Who                                                          | Technology                                                  | Reference size                          |
| --------------- | ------------------------------------------------------------ | ----------------------------------------------------------- | --------------------------------------- |
| Customer app    | Shoppers and clients, signed in or browsing as guests        | Expo (React Native) for iOS and Android, with a web preview | Phone, 390 × 844                        |
| Business portal | Owners and staff of product and service businesses           | Next.js web app                                             | Laptop, 1440 px; must work on a phone   |
| Admin console   | The platform team (invite-only, authenticator code required) | Next.js web app                                             | Desktop, 1440 px; must work on a tablet |

All three call one API (NestJS, documented in `apps/api/openapi.json`).

## Roles

- **Customer.** Browses without an account; signs in to check out, book, review and get support.
- **Business member.** One person can belong to several businesses with different permissions: owner, manager, fulfilment, scheduler, finance, professional. What a member sees depends on their capabilities (for example, a professional sees their own appointments only).
- **Admin.** Platform roles: superadmin, compliance, catalog, operations, finance, support, analyst. Each admin screen and action checks the role.

## Three kinds of business

A business chooses what it runs, and can add the other later. Each mode is approved separately.

| Kind          | What it manages                                             | Workspace                                          |
| ------------- | ----------------------------------------------------------- | -------------------------------------------------- |
| Products only | Products, inventory, delivery zones, orders, returns        | Manage Products                                    |
| Services only | Branches, staff, services, calendar, home visits, portfolio | Manage Services                                    |
| Hybrid (both) | Both, with a clear switch between them                      | Manage Products and Manage Services, with a switch |

Shared by all: dashboard, storefront, reviews, finance and team.

## The two gateways

- **Customer:** the first screen offers **Shop Products** and **Book Services** as two equal choices; a switch at the top of the main screens moves between them without losing the basket.
- **Business:** after sign-in, the gateway shows **Manage Products** and **Manage Services** cards with their approval status. An approved mode opens its workspace; a mode not yet activated offers activation and setup.

## Constraints the design must respect

- **No final branding.** Name, logo, colours, app ID, icon and splash are working values (D1). Keep brand values in one place so they can change (`packages/i18n/src/brand.ts`, `packages/ui/src/tokens.ts`, `apps/customer/app.config.js`).
- **No fake states.** The interface never shows a payment, availability, approval or delivery that did not happen. Payment success is shown only after the provider confirms it.
- **Bilingual and mirrored.** Every screen exists in Arabic (right to left) and English.
- **Accessible.** WCAG 2.1 AA: contrast, labels, keyboard use, 44 pt touch targets, no colour-only status.
- **Five approved platforms only.** Claude, ChatGPT, Vercel, GitHub and Render (founder rule of 29 November 2026, ADR-0041). No other account or subscription: no SMS, no email or push provider, no maps account, no paid fonts. Notifications are in the app; payments are simulated; "near me" is a list sorted by distance.
- **Functional references only.** Boutiqaat and Fresha show expected behaviour; do not copy them.

## Where things stand

116 screens exist and work with the demo data in both languages (13 added on 29 November; 7 on 30 November: customer security and notifications, business forgot password, promotion code history, waitlist and my account, admin alerts and featured). None is incomplete. Using the classification of the brief of 30 November: 102 implemented and tested (locally), 2 implemented but awaiting hosted testing, 4 simulated, 3 intentionally redirected, 4 blocked by approved platform limitations (uploads that wait for a malware scanner host) and 1 optional future functionality (the inactive Stripe card page). Nine tested screens still have a production gate (lawyer, tax adviser or email provider). See [13-gaps.md](13-gaps.md).
