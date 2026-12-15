# JOIE staging demo portal

**One link:** https://jays-demo-portal.vercel.app

A private, staging-only entry point to the whole marketplace: customer, product business,
service business, hybrid business and administrator, all on the same staging API and database.
Everything is **fictional** and every payment is **simulated** (no card is charged, no money
moves, no payout is sent). Design: [ADR-0050](adr/0050-staging-demo-portal.md).

## Getting in

1. Open the link while signed in to your **Vercel** account (on a phone, sign in to vercel.com in
   the same browser first). Vercel asks once per app address; after that it remembers you.
2. **First time only:** the portal asks for your name, then shows a QR code. Scan it with an
   authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) and type the
   6-digit code. You are signed in.
3. **Every later visit:** your name and a fresh 6-digit code. The portal sign-in lasts 12 hours.
4. Choose a tile. You land inside that application already signed in as that demo account.
5. In every app, the **Demo** button (bottom corner) returns to the portal or switches to another
   account. Switching always goes back through the portal, which checks your sign-in.

**Testers.** In the portal, "Who can use this portal" → enter the tester's name → "Add tester".
Send them the one-time enrolment link (24 hours). Because the Vercel account is on the Hobby
plan (one member), a tester also needs Vercel access: in the Vercel dashboard use **Share** on the
`jays-staging-admin`, `jays-staging-business` and `jays-staging-web` deployments. Revoke a tester
in the portal at any time; their sessions and unused links stop at once.

Nobody needs a demo password. Never paste a password, code or link into a public place.

## The five experiences

| Tile             | Opens                               | Demo account                               |
| ---------------- | ----------------------------------- | ------------------------------------------ |
| Customer         | Customer app (web, phone or laptop) | Amira Khalil, Abu Dhabi (`customer.amira`) |
| Product Business | Business portal, Manage Products    | Velvet Hue Cosmetics (`owner.velvet-hue`)  |
| Service Business | Business portal, Manage Services    | Luma Hair Studio (`owner.luma-hair`)       |
| Hybrid Business  | Business portal, both workspaces    | Oud & Orchid (`owner.oud-orchid`)          |
| Administrator    | Admin console, every tab            | Demo super admin (`admin.superadmin`)      |

Also: **New customer (registration)** and **New business (onboarding)**, explained in the portal.

## Tools in the portal

- **Test the admin sign-in with MFA:** issues a one-time password and authenticator QR for the
  demo super admin, then you sign in to the admin console the normal way.
- **Reset the demo data:** type `reset-demo-data`. Rebuilds the staging database with a fresh
  fictional marketplace in one to three minutes. Portal operators are kept.
- **Staging data and recent activity:** counts, last reset, who opened what.

## Testing checklists

### Customer (phone and laptop)

- [ ] Home offers **Shop Products** and **Book Services**; switch English / Arabic.
- [ ] Product discovery: categories, brands, search, product page with images and variants.
- [ ] Add to cart from two shops; promo code (`DEMOWELCOME` or a shop code such as `DEMO01GLOW`).
- [ ] Simulated checkout: choose success, then try decline on another order.
- [ ] Service discovery: categories, "Use my location", venue page, staff and reviews.
- [ ] Book an appointment: service, professional, time; see it under Appointments.
- [ ] Orders and appointments: details, status timeline, cancel within the policy.
- [ ] Saved products and saved venues.
- [ ] Write a review on a delivered order or completed booking.
- [ ] Notifications inbox after each step.
- [ ] Account settings: profile, addresses, language, two-step sign-in, sessions.
- [ ] Support: open a ticket and reply.
- [ ] Returns and refunds: request a return on a delivered order.

### Product Business (Velvet Hue Cosmetics)

- [ ] Dashboard figures.
- [ ] Products: create, edit, images, variants, submit for review.
- [ ] Inventory: adjust stock; low-stock and sold-out variants.
- [ ] Orders: the customer's new order appears; process, ship (tracking), deliver.
- [ ] Delivery zones and fees.
- [ ] Returns: approve or refuse; refund appears in finance.
- [ ] Promotions: create a business-funded code.
- [ ] Reviews: reply to a review.
- [ ] Finances: sales, 10% commission, processing fees, payouts (simulated).
- [ ] Settings, storefront, team invitations, notifications.

### Service Business (Luma Hair Studio)

- [ ] Services and add-ons, durations and prices.
- [ ] Staff (employees), shifts, breaks, leave.
- [ ] Calendar: the customer's new booking appears; check in, complete, no-show.
- [ ] Appointments: business cancellation refunds the customer in full.
- [ ] Branches and opening hours.
- [ ] Clients: notes and tags.
- [ ] Promotions, waitlist, reviews.
- [ ] Finances and settings.

### Hybrid Business (Oud & Orchid)

- [ ] Switch between **Manage Products** and **Manage Services**; each keeps its own tabs.
- [ ] One product order and one booking end to end.
- [ ] Shared business information (storefront, team, settings) is the same in both.
- [ ] Finances show product and service earnings together.

### Administrator

- [ ] Dashboard.
- [ ] Business approvals: the business under review, and any new business you created.
- [ ] Customers: look up, issue a one-time sign-up code, restrict and reinstate.
- [ ] Businesses, product moderation, service moderation, categories and brands.
- [ ] Orders and appointments placed by the demo customer.
- [ ] Payments (simulated), refunds, payouts, commissions, processing fees, reconciliation.
- [ ] Disputes and support tickets.
- [ ] Promotions and campaigns, featured items.
- [ ] Reviews moderation, notifications.
- [ ] Security (admins, roles, two-step), audit logs.
- [ ] Platform settings, maintenance mode, feature switches, pilot management.
- [ ] Test the admin sign-in with MFA from the portal.

### Cross-role flows

- [ ] Customer buys a product → Product Business sees the order → ships and delivers → Customer
      sees the status → Administrator sees the payment, commission and ledger entries.
- [ ] Customer books a service → Service Business sees it in the calendar → completes it →
      Customer reviews it → Administrator sees the booking and money.
- [ ] Cancellation and refund in both directions.
- [ ] New business onboarding → Administrator approves → business goes live.
- [ ] Customer support ticket → Administrator replies → Customer sees the reply.

## Simulated, incomplete or blocked on staging

- **Payments** are simulated (no card data, no money); real payment provider not approved.
- **Payouts** are recorded but never sent to a bank.
- **Email, SMS and phone push** are off (in-app notifications only); sign-up and reset codes are
  issued by an administrator.
- **Merchant document uploads** are off on staging (no approved malware-scanning host); demo
  businesses carry generated placeholder documents.
- **Product and service images** are generated colour placeholders, not photography.
- **Public registration** is invite-only (`@demo.jays.example` addresses).
- **Maps** are a list with distances (no map provider is approved).
- **Native app-store builds** are not part of staging; the customer app runs in the browser.
- The Render Free database **expires on 2 January 2027**; it must be recreated and reloaded.
- Background jobs run after ordinary requests (Hobby allows one cron a day, ADR-0044), so a
  scheduled effect (for example an expired hold) can wait for the next visit.
