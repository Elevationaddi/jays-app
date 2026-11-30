# 5. Journey maps

Fifteen journeys cover every screen (J14 and J15 added on 30 November 2026). Each lists the steps, the screen for each step, what the person needs at that moment, and where it can go wrong. Screen IDs link to the [inventory](06-screen-inventory.md).

## Journeys by role

| Role                                                                 | Journeys                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Customer**                                                         | [J01 Choose Shop Products or Book Services](#j01-choose-shop-products-or-book-services), [J02 Discover and buy a product](#j02-discover-and-buy-a-product) (card payment: C-08, C-30), [J03 Discover and book a service](#j03-discover-and-book-a-service) (card payment: C-12, C-30), [J04 Account, orders, appointments and after-sales](#j04-customer-account-orders-appointments-and-after-sales), [J05 Support and notifications](#j05-customer-support-and-notifications), [J13 Privacy, legal documents and consent](#j13-privacy-legal-documents-and-consent), [J15 Account security and notifications](#j15-account-security-and-the-notification-centre) |
| **Business** (product, service and hybrid)                           | [J06 Sign-up, gateway and onboarding](#j06-business-sign-up-gateway-and-onboarding), [J07 Manage Products](#j07-manage-products) (product and hybrid), [J08 Manage Services](#j08-manage-services) (service and hybrid), [J09 Finance, reviews and team](#j09-business-finance-reviews-and-team), [J13 Legal documents](#j13-privacy-legal-documents-and-consent), [J14 Hybrid business](#j14-hybrid-business-one-workspace-for-products-and-services), [J15 Account security](#j15-account-security-and-the-notification-centre)                                                                                                                                  |
| **Admin** (super, operations, compliance, catalog, finance, support) | [J10 Approvals](#j10-admin-approvals), [J11 Finance](#j11-admin-finance), [J12 Support, moderation, content and operations](#j12-admin-support-moderation-content-and-operations), [J13 Legal document editing](#j13-privacy-legal-documents-and-consent), [J15 Admin alerts](#j15-account-security-and-the-notification-centre)                                                                                                                                                                                                                                                                                                                                   |

A hybrid business uses J07 and J08 from the same workspace, switching with **Manage Products | Manage Services** (J14).

## J01 Choose Shop Products or Book Services

```mermaid
journey
  title J01 Choose a mode
  section First open
    See two equal choices (C-01): 4: Customer
    Pick an emirate or use location: 3: Customer
  section Either mode
    Shop home (C-02): 4: Customer
    Services home (C-09): 4: Customer
    Switch at the top at any time: 5: Customer
```

| Step          | Screen                 | Needs                                                       | Can go wrong                               |
| ------------- | ---------------------- | ----------------------------------------------------------- | ------------------------------------------ |
| Open the app  | C-01                   | Both choices equally prominent; language follows the device | Location refused: manual emirate list      |
| Choose a mode | C-02 or C-09           | The mode is clear; the switch is visible                    | Emirate switched off: shown as unavailable |
| Switch mode   | Switch on main screens | Return to where they were in the other mode                 | Basket must survive                        |

## J02 Discover and buy a product

```mermaid
flowchart LR
  A["Shop home C-02"] --> B["Search and filter C-03"] --> C["Product C-05"]
  A --> S["Store C-04"] --> C
  C -->|choose variant| D["Basket C-07"]
  C --> W["Wishlist C-06"]
  D --> E{"Signed in?"}
  E -->|no| F["Sign in C-13 / verify C-14"] --> G
  E -->|yes| G["Checkout C-08: address, delivery per store, totals"]
  G --> H["Place order (idempotent)"] --> I["Pay"]
  I -->|provider confirms| J["Order paid, basket emptied"]
  I -->|declined| K["Order failed, stock released"]
```

| Step     | Screen           | Needs                                                                           | Can go wrong                                                                                                                                   |
| -------- | ---------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Find     | C-02, C-03, C-04 | Filters that are easy to clear; results paginated                               | No results: suggest clearing filters                                                                                                           |
| Decide   | C-05             | Variant, price, stock, delivery and returns policy, reviews                     | Out of stock: cannot add                                                                                                                       |
| Basket   | C-07             | Grouped by store; totals                                                        | Price changed or stock dropped: flagged                                                                                                        |
| Checkout | C-08             | Address, delivery option per store, VAT and delivery in the total before paying | Store does not deliver to the emirate                                                                                                          |
| Pay      | C-08             | Clear waiting state until the provider confirms                                 | Declined: retry; time-out: the order page shows the final state. Payments are simulated (no card data); a promotion code can be applied first. |

## J03 Discover and book a service

```mermaid
flowchart LR
  A["Services home C-09"] --> B["Search C-10"] --> C["Venue C-11"]
  A --> C
  A --> N["Venues near me C-33"] --> C
  A --> S["Saved venues C-34"] --> C
  C --> D["Book C-12: service, add-ons"]
  D --> E["Professional: any or named"] --> F["Date and real slots"]
  F --> G{"At venue or at home?"}
  G -->|home| H["Address in a covered area; travel fee"]
  G -->|venue| I["Branch"]
  H --> J["Review: policy and total"]
  I --> J
  J --> K["Pay (slot held briefly)"] --> L["Confirmed only after provider confirms"]
```

| Step        | Screen           | Needs                                               | Can go wrong                       |
| ----------- | ---------------- | --------------------------------------------------- | ---------------------------------- |
| Find        | C-09, C-10, C-11 | Duration and price per service; at venue or at home | No venues in the emirate           |
| Choose time | C-12             | Only real slots; time zone Asia/Dubai               | Slot taken meanwhile: pick another |
| Home visit  | C-12             | Covered area, travel fee, minimum amount            | Address outside coverage           |
| Pay         | C-12             | Cancellation policy before paying                   | Hold expires; declined payment     |

## J04 Customer account, orders, appointments and after-sales

| Step         | Screen     | Needs                                                                            | Can go wrong                              |
| ------------ | ---------- | -------------------------------------------------------------------------------- | ----------------------------------------- |
| Account hub  | C-16       | Everything personal in one place                                                 | —                                         |
| Orders       | C-17       | Status per store (Processing, Shipped, Delivered)                                | —                                         |
| Order detail | C-18       | Tracking per store; cancel where allowed; return within 14 days; review; invoice | Return window passed; item not returnable |
| Appointments | C-19, C-20 | Upcoming first; refund preview before cancelling; reschedule                     | Late cancellation fee applies             |
| Documents    | C-24       | Tax invoice or credit note                                                       | Draft tax rules notice                    |
| Password     | C-15       | Reset with a code issued by support (no email provider)                          | Code expired                              |

## J05 Customer support and notifications

| Step          | Screen     | Needs                                                   | Can go wrong                          |
| ------------- | ---------- | ------------------------------------------------------- | ------------------------------------- |
| Inbox         | C-25       | Newest first; unread highlighted; open the related item | Empty: explained                      |
| Open a ticket | C-22       | Category, the order or booking, message, attachments    | Attachment refused (type, size, scan) |
| Conversation  | C-21, C-23 | Status and replies                                      | —                                     |

## J06 Business sign-up, gateway and onboarding

```mermaid
flowchart LR
  A["Register B-02"] --> B["Verify code B-03"] --> C["Gateway B-04"]
  C --> D["New business B-05: names, emirate, modes"]
  D --> E["Onboarding B-06: licence, documents, legal acceptance"]
  E --> F["Submit for review"] --> G{"Admin decision A-06"}
  G -->|approved| H["Mode active: Open workspace"]
  G -->|changes requested| E
  C -->|approved mode| H
  C -->|mode not activated| I["Activate this mode"] --> E
```

| Step            | Screen           | Needs                                                       | Can go wrong                               |
| --------------- | ---------------- | ----------------------------------------------------------- | ------------------------------------------ |
| Register        | B-01, B-02, B-03 | Merchant terms accepted                                     | Email not verified                         |
| Create business | B-05             | Products, services or both                                  | —                                          |
| Verify          | B-06             | A checklist with what is missing; review status and reasons | Uploads wait for the scanner in production |
| Choose mode     | B-04             | Status per mode; one button to open an approved mode        | Only owners can activate a mode            |

## J07 Manage Products

```mermaid
flowchart LR
  A["Products B-10"] --> B["New product B-11"] --> C["Editor B-12: variants, prices, images"] --> D["Submit for review"]
  D --> E{"Admin A-08"} -->|approved| F["Listed"]
  E -->|rejected| C
  G["Inventory B-13"] --> F
  H["Delivery zones B-14"] --> F
  I["Orders B-15"] --> J["Order B-16: process, ship with tracking, deliver"]
  K["Returns B-17: approve, receive and refund, or reject"]
```

## J08 Manage Services

```mermaid
flowchart LR
  A["Branches B-23"] --> B["Services B-21 / editor B-22"]
  C["Staff B-26 / editor B-27: shifts, time off"] --> B
  D["Home services B-24: areas, travel fee, licence"] --> E{"Admin A-11"}
  B --> F["Calendar B-19: day and week, blocks"]
  F --> G["Booking B-20: check in, complete, no-show, cancel"]
  H["Portfolio B-25"]
```

## J09 Business finance, reviews and team

| Step          | Screen | Needs                                                             | Can go wrong                                 |
| ------------- | ------ | ----------------------------------------------------------------- | -------------------------------------------- |
| Finance       | B-28   | Balance, earnings, commission, payouts; set up the payout account | Payout account not complete; payouts on hold |
| Tax documents | B-29   | Commission invoices and credit notes                              | Draft tax notice                             |
| Reviews       | B-18   | Reply; report abuse                                               | Cannot delete reviews                        |
| Team          | B-30   | Invite, set permissions, remove                                   | Cannot remove or demote the last owner       |

## J10 Admin approvals

```mermaid
flowchart LR
  A["Sign in with code A-01"] --> B["Dashboard A-04: queues"]
  B --> C["Businesses A-05"] --> D["Review A-06: documents, approve, reject, request changes, suspend"]
  B --> E["Products A-07"] --> F["Review A-08"]
  B --> G["Services A-09"]
  B --> H["Home services A-10"] --> I["Review A-11"]
  D --> J["Reason required, audited"]
  F --> J
  I --> J
```

## J11 Admin finance

| Step             | Screen           | Needs                                   |
| ---------------- | ---------------- | --------------------------------------- |
| Overview         | A-14             | Balances, items needing attention       |
| Payments         | A-15, A-16       | Provider status, events, ledger entries |
| Refunds          | A-17             | Pending approval first                  |
| Payouts          | A-18             | Runs, holds, failures (test mode only)  |
| Disputes         | A-19             | Evidence deadlines                      |
| Reconciliation   | A-20             | Provider against ledger differences     |
| Earnings and tax | A-21, A-22, A-23 | Eligibility; draft tax documents        |

## J12 Admin support, moderation, content and operations

| Step                 | Screen     | Needs                                                                     |
| -------------------- | ---------- | ------------------------------------------------------------------------- |
| Support              | A-24, A-25 | Queue by status, priority and age; internal notes; assignment; resolution |
| Reviews              | A-26       | Keep or remove reported reviews, with a reason                            |
| Notifications        | A-27       | Delivery log, failures, templates                                         |
| Content              | A-28       | Categories, brands, home-page content                                     |
| Activity             | A-12, A-13 | Bookings and orders across businesses                                     |
| Operations and pilot | A-31, A-32 | Emirates on or off; pilot targets and the commission waiver               |
| Security             | A-33       | Invite, suspend or reactivate admins; audit log                           |

## J13 Privacy, legal documents and consent

| Step                   | Screen           | Needs                               | Can go wrong                                                                            |
| ---------------------- | ---------------- | ----------------------------------- | --------------------------------------------------------------------------------------- |
| Accept terms           | C-13, B-02       | Current version linked              | —                                                                                       |
| Read documents         | C-27, C-28, B-31 | Draft notice until legal review     | —                                                                                       |
| Consents               | C-26             | Marketing per channel, with history | —                                                                                       |
| Export data            | C-26             | A download of personal data         | —                                                                                       |
| Delete account         | C-26             | Grace period; cancel within it      | Open orders, bookings, returns or memberships block it (leave a business on B-04 first) |
| Unsubscribe            | C-29             | One tap from the link               | Link expired                                                                            |
| Edit documents (admin) | A-29, A-30       | Versions in English and Arabic      | Publishing refused in production before review                                          |

## J14 Hybrid business: one workspace for products and services

A business that sells products and offers services (for example a salon with a shop) has one account, one team, one finance view and one storefront, and switches between the two ways of working. The demo data has three hybrid businesses (DEMO_DATA.md).

```mermaid
flowchart LR
  A["Gateway B-04: both modes shown"] --> B{"Mode approved?"}
  B -->|products| C["Manage Products: B-10 to B-17"]
  B -->|services| D["Manage Services: B-19 to B-27, waitlist B-40"]
  B -->|not yet| E["Activate this mode: onboarding B-06"] --> F["Admin review A-06, per mode"]
  C <-->|"switch: Manage Products | Manage Services"| D
  C --> G["Shared: dashboard B-08, storefront B-09, finance B-28, team B-30, promotions B-33, clients B-34, alerts B-36, settings B-37, my account B-41"]
  D --> G
```

| Step                    | Screen                 | Needs                                                                                     | Can go wrong                                                                 |
| ----------------------- | ---------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Choose a mode           | B-04                   | Status of each mode; open an approved one; activate the other                             | One mode approved and the other still in review: only the approved one opens |
| Switch                  | Workspace header       | One switch, always visible; keeps the same business                                       | Staff without access to a mode do not see its tabs                           |
| Sell products           | B-10 to B-17           | Catalogue, stock, delivery zones, orders and returns                                      | Shop mode suspended by admin: products hidden, services carry on             |
| Take bookings           | B-19 to B-27, B-40     | Branches, staff, services, calendar, waitlist                                             | Services mode suspended: bookings stop, the shop carries on                  |
| Shared areas            | B-08, B-28, B-33, B-34 | One balance with product and service earnings apart; codes for products, services or both | Commission can differ per mode; a commission change notice names the mode    |
| Customers see one venue | C-04, C-11             | The same business as a store in Shop and a venue in Services                              | —                                                                            |

## J15 Account security and the notification centre

| Step                       | Screen     | Needs                                                                                                       | Can go wrong                                                                          |
| -------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Change password (customer) | C-35       | Current password, new password; other devices are signed out                                                | Wrong current password; same password; too many tries (wait)                          |
| Change password (business) | B-41       | The same, in the business portal                                                                            | As above                                                                              |
| Devices                    | C-35, B-41 | Each signed-in device with when it was last used; sign one out                                              | The current device cannot be signed out from this list (use Sign out)                 |
| Forgot password (business) | B-38       | Ask for a code, enter it with a new password                                                                | No email provider: support hands over the code (assisted delivery)                    |
| Notice preferences         | C-35, B-41 | Mute reminders, review replies, back in stock and waitlist notices                                          | Order, booking, refund, support and security notices cannot be muted                  |
| Inbox and alerts           | C-25, B-36 | Unread first, mark read, open the related item                                                              | —                                                                                     |
| Admin alerts               | A-39       | Unread count in the menu; new businesses, escalated tickets, disputes, reconciliation mismatches; mark read | An admin sees only alerts their role can act on; muted types are hidden for them only |
