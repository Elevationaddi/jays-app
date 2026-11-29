# 3. Sitemap

Every screen, by app. IDs match the [screen inventory](06-screen-inventory.md). The diagrams are Mermaid (they render on GitHub and in the [storyboard PDF](storyboard/storyboard.pdf)).

## Customer app

The app uses in-app navigation, not web addresses; the routes are its internal screen names.

```mermaid
flowchart TB
  C01["C-01 Welcome and mode gateway"]
  C01 --> SHOP["Shop Products"]
  C01 --> SERV["Book Services"]
  SHOP --> C02["C-02 Shop home"]
  C02 --> C03["C-03 Product search and filters"]
  C02 --> C04["C-04 Store"]
  C03 --> C05["C-05 Product detail"]
  C04 --> C05
  C05 --> C06["C-06 Wishlist"]
  C05 --> C07["C-07 Basket"]
  C07 --> C08["C-08 Checkout"]
  SERV --> C09["C-09 Services home"]
  C09 --> C10["C-10 Service search and filters"]
  C09 --> C11["C-11 Venue"]
  C10 --> C11
  C11 --> C12["C-12 Book a service"]
  C02 --> C31["C-31 All categories"] --> C03
  C02 --> C32["C-32 Brands A to Z"] --> C03
  C09 --> C31
  C09 --> C33["C-33 Venues near me"] --> C11
  C09 --> C34["C-34 Saved venues"] --> C11
  C16 --> C34
  ACC["Account tab"] --> C16["C-16 Account"]
  C16 --> C17["C-17 Orders"] --> C18["C-18 Order detail"] --> C24["C-24 Tax document"]
  C16 --> C19["C-19 Appointments"] --> C20["C-20 Appointment detail"]
  C16 --> C21["C-21 Support"] --> C22["C-22 New ticket"]
  C21 --> C23["C-23 Conversation"]
  C16 --> C25["C-25 Notifications"]
  C16 --> C26["C-26 Privacy and data"]
  C16 --> C27["C-27 Legal documents"] --> C28["C-28 Legal document"]
  AUTH["When sign-in is needed"] --> C13["C-13 Sign in and register"] --> C14["C-14 Verify email code"]
  C13 --> C15["C-15 Reset password"]
  EMAIL["Unsubscribe link"] --> C29["C-29 Unsubscribe"]
  PAY["Card page (inactive Stripe adapter)"] --> C30["C-30 Card payment page"]
```

## Business portal

```mermaid
flowchart TB
  B01["B-01 Sign in"] --> B04
  B02["B-02 Register"] --> B03["B-03 Verify email"] --> B04
  B04["B-04 Gateway: Manage Products or Manage Services"]
  B04 --> B05["B-05 New business"] --> B06["B-06 Onboarding and verification"]
  B04 --> MP["Manage Products"]
  B04 --> MS["Manage Services"]
  subgraph Shared["Shared by both modes"]
    B08["B-08 Dashboard"]
    B09["B-09 Storefront"]
    B18["B-18 Reviews"]
    B28["B-28 Finance"] --> B29["B-29 Tax document"]
    B30["B-30 Team"]
    B33["B-33 Promotions"]
    B34["B-34 Clients"] --> B35["B-35 Client detail"]
    B36["B-36 Alerts"]
    B37["B-37 Settings"]
    B06
  end
  subgraph Products["Manage Products"]
    B10["B-10 Products"] --> B11["B-11 New product"]
    B10 --> B12["B-12 Product editor"]
    B13["B-13 Inventory"]
    B14["B-14 Delivery zones"]
    B15["B-15 Orders"] --> B16["B-16 Order detail and fulfilment"]
    B17["B-17 Returns"]
  end
  subgraph Services["Manage Services"]
    B19["B-19 Calendar"] --> B20["B-20 Booking detail"]
    B21["B-21 Services"] --> B22["B-22 Service editor"]
    B21 --> B23["B-23 Branch editor"]
    B21 --> B24["B-24 Home services"]
    B21 --> B25["B-25 Portfolio"]
    B26["B-26 Staff"] --> B27["B-27 Staff editor"]
  end
  MP --> Products
  MS --> Services
  LEGAL["Footer and sign-up"] --> B31["B-31 Legal document"]
```

B-07 (onboarding for one mode) and B-32 (root) only redirect.

## Admin console

```mermaid
flowchart TB
  A01["A-01 Sign in with authenticator"] --> A04["A-04 Dashboard"]
  A02["A-02 Accept invitation"] --> A03["A-03 Set up authenticator"] --> A04
  A04 --> VER["Verification"]
  VER --> A05["A-05 Businesses"] --> A06["A-06 Business review"]
  VER --> A10["A-10 Home services"] --> A11["A-11 Home service review"]
  A04 --> CAT["Catalogue"]
  CAT --> A07["A-07 Products"] --> A08["A-08 Product review"]
  CAT --> A09["A-09 Services"]
  CAT --> A28["A-28 Content: categories, brands, home"]
  A04 --> OPS["Marketplace activity"]
  OPS --> A12["A-12 Bookings"]
  OPS --> A13["A-13 Orders"]
  A04 --> FIN["A-14 Finance overview"]
  FIN --> A15["A-15 Payments"] --> A16["A-16 Payment detail"]
  FIN --> A17["A-17 Refunds"]
  FIN --> A18["A-18 Payouts"]
  FIN --> A19["A-19 Disputes"]
  FIN --> A20["A-20 Reconciliation"]
  FIN --> A21["A-21 Earnings"]
  FIN --> A22["A-22 Tax"] --> A23["A-23 Tax document"]
  A04 --> SUP["Customer care"]
  SUP --> A24["A-24 Support queue"] --> A25["A-25 Support ticket"]
  SUP --> A26["A-26 Reviews moderation"]
  SUP --> A27["A-27 Notifications"]
  SUP --> A35["A-35 Customers"] --> A36["A-36 Customer detail"]
  A04 --> PROMO["Promotions"]
  PROMO --> A37["A-37 Campaigns"]
  PROMO --> A38["A-38 Promotion codes"]
  A04 --> PLAT["Platform"]
  PLAT --> A29["A-29 Legal documents"] --> A30["A-30 Legal document editor"]
  PLAT --> A31["A-31 Operations"]
  PLAT --> A32["A-32 Pilot"]
  PLAT --> A33["A-33 Security"]
```

A-34 (root) only redirects. The grouping above (Verification, Catalogue, Finance…) is a suggested information architecture; today the admin menu is one flat list (see [04-navigation.md](04-navigation.md)).
