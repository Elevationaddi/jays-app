# 4. Navigation architecture

How people move around each app today, and the rules a new design must keep. Screens are referred to by ID ([inventory](06-screen-inventory.md)).

## Customer app

```mermaid
flowchart LR
  subgraph Top["Top of main screens"]
    SW["Shop Products | Book Services switch"]
  end
  subgraph ShopTabs["Bottom tabs in Shop Products"]
    T1["Home (C-02)"]
    T2["Cart, with count (C-07)"]
    T3["My orders (C-17)"]
    T4["Account (C-16)"]
  end
  subgraph ServTabs["Bottom tabs in Book Services"]
    S1["Home (C-09)"]
    S2["Appointments (C-19)"]
    S3["Account (C-16)"]
  end
  SW --> ShopTabs
  SW --> ServTabs
```

Rules:

- **The two-way choice comes first.** C-01 offers Shop Products and Book Services as equal choices. The switch stays visible at the top of the main screens of both modes.
- **Switching never loses work.** Each mode remembers its last screen; the basket survives a switch and a sign-in.
- **Sign-in is asked only when needed** (checkout, booking, account screens) and returns the person to where they were.
- **Detail screens** have a back button labelled with where it goes ("← Account"; in Arabic the arrow points right).
- **Account (C-16)** is the hub for orders, appointments, wishlist, notifications, support, privacy and legal.
- **Notifications** open the related order, booking or ticket (deep links); a tapped push notification does the same.
- **Not settled:** the requirement asks for Search and Saved tabs as well (see [13-gaps.md](13-gaps.md)). The design should decide the final tab sets.

## Business portal

```mermaid
flowchart TB
  TOP["Top bar: working name, language, account, sign out"]
  NAME["Business name"]
  SWITCH["Manage Products | Manage Services (only when both modes are activated)"]
  subgraph Tabs["Tab row"]
    G["Workspaces (B-04)"]
    V["Verification (B-06)"]
    D["Dashboard (B-08)"]
    SF["Storefront (B-09)"]
    P["Products (B-10)"]
    I["Inventory (B-13)"]
    DL["Delivery (B-14)"]
    O["Orders (B-15)"]
    R["Returns (B-17)"]
    C["Calendar (B-19)"]
    S["Services (B-21)"]
    ST["Staff (B-26)"]
    RV["Reviews (B-18)"]
    F["Finance (B-28)"]
    TM["Team (B-30)"]
  end
  TOP --> NAME --> SWITCH --> Tabs
```

| Group           | Tabs                                                                    | Shown when                                                      |
| --------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------- |
| Shared          | Workspaces, Verification, Dashboard, Storefront, Reviews, Finance, Team | Always, if the member's capabilities allow                      |
| Manage Products | Products, Inventory, Delivery, Orders, Returns                          | In Manage Products                                              |
| Manage Services | Calendar, Services, Staff                                               | In Manage Services (and only if the services mode is activated) |

Rules:

- **The switch is the way between modes.** It links to `/business/{id}/mode/shop` or `/mode/services`, which remembers the choice (cookie) and opens the mode's first page the member may use (Products or Orders; Calendar or Services).
- **A page belongs to its mode.** Opening a mode page directly (for example a calendar link) shows that mode. Shared pages show the last chosen mode.
- **Capabilities decide the tabs.** A professional with "view own appointments" sees Calendar but not Services; a fulfilment member sees Orders but not Products.
- **The gateway (B-04)** shows each mode's status. Approved: "Open workspace". In setup: "Continue setup". Not activated: "Activate this mode" (owners) or a note that only owners can.
- **Switching business** is on the gateway. **Leaving a business** is at the bottom of the gateway.
- **Design need:** Manage Products still has 13 tabs (two rows on a laptop). A designed navigation (grouping, side menu or overflow menu) is expected.

## Admin console

```mermaid
flowchart LR
  subgraph Side["Side menu (a scrolling row on tablets and phones)"]
    direction TB
    M1["Dashboard"] --> M2["Businesses"] --> M3["Products"] --> M4["Services"] --> M5["Home services"] --> M6["Bookings"] --> M7["Orders"] --> M8["Support"] --> M9["Reviews"] --> M10["Notifications"] --> M11["Finance"] --> M12["Pilot"] --> M13["Content"] --> M14["Operations"] --> M15["Legal"] --> M16["Security"]
  end
  Side --> MAIN["Content (max 1,100 px wide)"]
  MAIN --> FTABS["Finance sub-tabs: Overview, Payments, Refunds, Payouts, Earnings, Disputes, Reconciliation, Tax"]
```

Rules:

- **Each menu item appears only for roles that can use it** (for example, Security for superadmin; Finance for finance and superadmin).
- **Lists open details** (business review, product review, payment detail, ticket); details link back to their list.
- **Every decision needs a reason** (approve, reject, suspend, refund, hide) and is written to the audit log.
- **Design need:** the 16 items are one flat list. Grouping them (Verification, Catalogue, Activity, Finance, Customer care, Platform), as in the [sitemap](03-sitemap.md), is suggested.

## Shared rules

- **Language switch** in the top bar of the portals (a cookie) and in the customer account (or the device language).
- **No dead ends.** Every empty state offers the next action; every error offers a retry or a way back.
- **Deep links are safe.** A link to something the person cannot see shows "not found" rather than revealing that it exists.
