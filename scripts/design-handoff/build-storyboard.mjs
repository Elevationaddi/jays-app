// Builds the design-handoff storyboard: 15 visual flows and mind maps, as HTML (Mermaid) and PDF.
//   npm i --prefix /tmp/mermaid --no-save mermaid@11.17.2      # free, open source; not a repo dependency
//   MERMAID_JS=/tmp/mermaid/node_modules/mermaid/dist/mermaid.min.js node scripts/design-handoff/build-storyboard.mjs
// Writes docs/design-handoff/storyboard/storyboard.html (loads Mermaid from a pinned CDN when opened)
// and storyboard.pdf (rendered with the local Mermaid copy in Chromium, A4 landscape).
// Statuses come from packages/domain and packages/contracts; screen IDs from screens.mjs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const OUT = 'docs/design-handoff/storyboard';
const MERMAID_VERSION = '11.17.2';

const D = [
  {
    title: '1. Platform architecture',
    note: 'Three apps, one API, five approved platforms only (Claude, including Claude Code and Claude Design; ChatGPT; Vercel; GitHub; Render; ADR-0041, ADR-0043). Vercel hosting and private Blob storage, PostgreSQL (Render Free for staging; no production database yet), in-app notifications, simulated payments. No email, SMS, push or maps provider.',
    src: `flowchart LR
  subgraph People
    CU["Customer"]
    BU["Business owner and staff"]
    AD["Platform admin"]
  end
  subgraph Apps
    CA["Customer app<br/>Expo: iOS, Android, web preview"]
    BP["Business portal<br/>Next.js on Vercel"]
    AC["Admin console<br/>Next.js on Vercel, authenticator code"]
  end
  API["API<br/>NestJS on Vercel functions<br/>OpenAPI v1"]
  subgraph Data["Data"]
    DB[("PostgreSQL: local, Render Free for staging<br/>ledger, orders, bookings, audit log,<br/>simulated payments, in-app notifications")]
    ST[("Vercel Blob, private store<br/>served through signed API links")]
  end
  subgraph Built["Built in, no provider"]
    PSP["Simulated payments<br/>signed webhooks, no card data"]
    EM["In-app notification centre<br/>customer inbox, business and admin Alerts,<br/>preferences; codes issued by support"]
    PU["Near me: distance in SQL<br/>no maps account"]
    SC["ClamAV malware scanner<br/>no approved host: uploads blocked in production"]
  end
  GH["GitHub: CI, staging workflows"]
  BK["Separate private GitHub repository<br/>encrypted backups, BACKUPS_ENABLED off"]
  CD["Claude Design<br/>visual design from this handoff"]
  CU --> CA --> API
  BU --> BP --> API
  AD --> AC --> API
  API --> DB
  API --> ST
  API <--> PSP
  API --> EM
  API --> PU
  API -.-> SC
  GH -.-> DB
  DB -. "daily, encrypted, when approved" .-> BK
  CD -.-> BP`,
  },
  {
    title: '2. Customer gateway',
    note: 'The two-way choice comes first and stays one tap away. Switching keeps the basket and each mode remembers its last screen.',
    src: `flowchart TB
  O["Open the app"] --> L{"Language"}
  L -->|device language| W["C-01 Welcome"]
  W --> E["Choose an emirate<br/>(or 'Use my location')"]
  E --> M{"Shop Products or Book Services?"}
  M -->|Shop Products| S["C-02 Shop home<br/>tabs: Home, Cart, My orders, Account"]
  M -->|Book Services| V["C-09 Services home<br/>tabs: Home, Appointments, Account"]
  S <-->|switch at the top| V
  S --> G{"Needs an account?"}
  V --> G
  G -->|checkout, booking, account| A["C-13 Sign in or register"] --> B["Back to where they were"]
  G -->|browsing| C["Continue as a guest"]`,
  },
  {
    title: '3. Shopping flow',
    note: 'One basket across many stores; each store delivers its own part. The order is paid only when the payment provider confirms it.',
    src: `flowchart TB
  H["C-02 Shop home"] --> SR["C-03 Search and filters"]
  H --> ST["C-04 Store"]
  H --> CD["C-31 Categories, C-32 Brands"] --> SR
  SR --> P["C-05 Product<br/>variant, price, stock,<br/>delivery and returns"]
  ST --> P
  P --> WL["C-06 Wishlist"]
  P -->|add| BK["C-07 Basket<br/>grouped by store"]
  BK --> CO["C-08 Checkout<br/>address, delivery per store,<br/>promotion code, VAT and fees"]
  CO --> PL["Place order<br/>(idempotent; stock reserved)"]
  PL --> CE["Simulated payment<br/>no card data, no money moved<br/>(a regulated provider later)"]
  CE --> PY{"Payment"}
  PY -->|provider confirms| OK["Paid: basket emptied<br/>C-18 Order detail"]
  PY -->|declined or expired| NO["Failed: stock released,<br/>try again"]`,
  },
  {
    title: '4. Booking flow',
    note: 'Only real availability is shown. A chosen slot is held briefly while paying; the booking is confirmed only after the provider confirms payment.',
    src: `flowchart TB
  H["C-09 Services home"] --> SR["C-10 Search<br/>category, venue or home, date"]
  H --> V["C-11 Venue"]
  H --> NM["C-33 Venues near me<br/>sorted by distance"] --> V
  H --> SV["C-34 Saved venues"] --> V
  SR --> V
  V --> B1["C-12 Service and add-ons"]
  B1 --> B2["Professional:<br/>any or named"]
  B2 --> B3["Date and real slots"]
  B3 --> L{"Where?"}
  L -->|venue| BR["Branch"]
  L -->|home| HA["Address in a covered area<br/>travel fee, minimum amount"]
  BR --> RV["Review: policy, promotion code, total"]
  HA --> RV
  RV --> HD["Slot held"] --> CE["Simulated payment"] --> PY{"Payment"}
  PY -->|confirmed| CF["Booking confirmed<br/>C-20 Appointment"]
  PY -->|failed or hold expired| RL["Slot released"]`,
  },
  {
    title: '5. Customer account',
    note: 'The account is the hub for everything personal.',
    src: `mindmap
  root((C-16 Account))
    Profile
      Name and language
      Addresses
    Shopping
      C-17 Orders
        C-18 Order detail
          Tracking per store
          Cancel or return
          Review
          C-24 Tax documents
      C-06 Wishlist
      C-34 Saved venues
    Services
      C-19 Appointments
        C-20 Appointment detail
          Reschedule or cancel
          Refund preview
          Review
    Help
      C-21 Support tickets
        C-22 New ticket
        C-23 Conversation
      C-25 Notifications
        In-app only
      C-35 Security and notifications
        Change password
        Devices
        Mute optional notices
    Privacy and legal
      C-26 Consents, export, deletion
      C-27 Legal documents
      C-29 Unsubscribe`,
  },
  {
    title: '6. Product business (Manage Products)',
    note: 'Products go live only after admin approval. Stock changes are transactional and never negative.',
    src: `mindmap
  root((Manage Products))
    Catalogue
      B-10 Products
      B-11 New product
      B-12 Editor
        Variants and prices
        Images
        Submit for review
    Stock
      B-13 Inventory
        Adjust with reason
        Low-stock alerts
    Delivery
      B-14 Zones per emirate
        Fee
        Free threshold
        Lead time
    Orders
      B-15 Orders
      B-16 Process, ship, deliver
    Returns
      B-17 Approve, receive, refund
    Shared
      Dashboard
      Storefront
      Reviews
      Finance
      Team
      B-33 Promotions
        B-39 Code history
      B-36 Alerts
      B-37 Settings
      B-41 My account
    Waiting
      B-40 Waitlist`,
  },
  {
    title: '7. Service business (Manage Services)',
    note: 'The calendar uses the same availability rules as customer booking, including travel time for home visits. No double booking.',
    src: `mindmap
  root((Manage Services))
    Calendar
      B-19 Day and week
        Per branch and staff
        Blocks
      B-20 Booking
        Check in
        Complete
        No-show
        Cancel
    Services
      B-21 Services list
      B-22 Duration, price, add-ons
        Staff
        Cancellation policy
        Venue or home
    Places
      B-23 Branches
        Hours and closures
      B-24 Home visits
        Areas and travel fee
        Licence and admin review
    People
      B-26 Staff
      B-27 Shifts and time off
    Showcase
      B-25 Portfolio
    Clients
      B-34 Clients
      B-35 Notes and tags
    Shared
      Dashboard
      Storefront
      Reviews
      Finance
      Team
      B-33 Promotions
        B-39 Code history
      B-36 Alerts
      B-37 Settings
      B-41 My account
    Waiting
      B-40 Waitlist`,
  },
  {
    title: '8. Hybrid business',
    note: 'One business, two modes, each approved separately. The switch moves between them; shared areas stay put.',
    src: `flowchart TB
  G["B-04 Gateway"] --> C1["Manage Products card<br/>status badge"]
  G --> C2["Manage Services card<br/>status badge"]
  C1 -->|approved| MP["Products workspace"]
  C2 -->|approved| MS["Services workspace"]
  C1 -->|not activated| AC1["Activate, then set up (B-06)"]
  C2 -->|not activated| AC2["Activate, then set up (B-06)"]
  MP <-->|"Manage Products | Manage Services switch"| MS
  subgraph SH["Shared by both"]
    D["Dashboard (figures of the current mode)"]
    S["Storefront"]
    R["Reviews"]
    F["Finance"]
    T["Team"]
    P["Promotions, clients"]
    AL["Alerts, settings, my account"]
  end
  MP --- SH
  MS --- SH`,
  },
  {
    title: '9. Admin console',
    note: 'Invite-only with an authenticator code. Each menu item is shown only to roles that can use it; every decision needs a reason and is audited.',
    src: `mindmap
  root((Admin console))
    Verification
      A-05 Businesses
      A-06 Business review
      A-10 Home services
      A-11 Home service review
    Catalogue
      A-07 Products
      A-08 Product review
      A-09 Services
      A-28 Categories, brands, content
    Activity
      A-12 Bookings
      A-13 Orders
    Finance
      A-14 Overview
      A-15 Payments
      A-17 Refunds
      A-18 Payouts
      A-19 Disputes
      A-20 Reconciliation
      A-21 Earnings
      A-22 Tax
    Customer care
      A-24 Support queue
      A-26 Reviews moderation
      A-27 Notifications
      A-35 Customers
      A-36 Restrict, codes
    Promotions
      A-37 Campaigns
      A-38 Promotion codes
      A-40 Featured
    Alerts
      A-39 Unread, history, preferences
    Platform
      A-29 Legal documents
      A-31 Operations
      A-32 Pilot
      A-33 Security and audit`,
  },
  {
    title: '10. Merchant onboarding',
    note: 'Business statuses: draft, submitted, under_review, approved, rejected, suspended. Each mode then has its own status: onboarding, pending_review, active, rejected, suspended.',
    src: `stateDiagram-v2
  [*] --> draft: B-05 create business
  draft --> submitted: B-06 licence, documents,<br/>legal acceptance, submit
  submitted --> under_review: A-06 start review
  under_review --> approved: approve (reason)
  under_review --> rejected: request changes (reason)
  rejected --> submitted: fix and resubmit
  approved --> suspended: suspend (reason)
  suspended --> approved: reactivate (reason)
  approved --> [*]
  note right of approved
    Each mode is approved separately.
    A suspended business keeps its
    fulfilment and support duties.
  end note`,
  },
  {
    title: '11. Order lifecycle',
    note: 'Order statuses: pending_payment, paid, failed, expired, partially_refunded, refunded. Each store part (merchant order): pending_payment, paid, processing, shipped, delivered, canceled.',
    src: `stateDiagram-v2
  [*] --> pending_payment: place order (stock reserved)
  pending_payment --> paid: provider confirms
  pending_payment --> failed: declined
  pending_payment --> expired: not paid in time
  failed --> [*]: stock released
  expired --> [*]: stock released
  state paid {
    [*] --> store_paid
    store_paid --> processing: business processes
    processing --> shipped: tracking entered
    shipped --> delivered
    store_paid --> canceled: cancel (refund)
    processing --> canceled
  }
  paid --> partially_refunded: some items refunded
  paid --> refunded: everything refunded
  partially_refunded --> refunded`,
  },
  {
    title: '12. Appointment lifecycle',
    note: 'Booking statuses: held, confirmed, checked_in, completed, canceled, no_show, expired. Home visits add travel: not_started, on_the_way, arrived.',
    src: `stateDiagram-v2
  [*] --> held: slot chosen
  held --> confirmed: payment confirmed
  held --> expired: hold ran out
  confirmed --> confirmed: reschedule (atomic)
  confirmed --> checked_in: business checks in
  checked_in --> completed
  confirmed --> no_show: client did not come
  confirmed --> canceled: client or business cancels
  completed --> [*]: review invited
  canceled --> [*]: refund by policy
  no_show --> [*]: no-show fee by policy
  expired --> [*]`,
  },
  {
    title: '13. Payment lifecycle',
    note: 'Simulated payment system (ADR-0041): no card data, no money moved; production refuses it. Its webhooks are signed, verified and processed once, and retried by the cron. Commission is on the price after a business-funded promotion. Payouts are simulated records.',
    src: `stateDiagram-v2
  [*] --> requires_payment: payment intent created
  requires_payment --> succeeded: signed webhook "succeeded"
  requires_payment --> failed: signed webhook "failed"
  succeeded --> refund_pending: refund requested
  refund_pending --> partially_refunded
  refund_pending --> refunded
  refund_pending --> refund_failed
  refund_failed --> refund_pending: retry
  state Earnings {
    [*] --> pending
    pending --> eligible: 7 days after delivery or completion
    eligible --> in_payout: weekly payout run
    in_payout --> paid_out
  }
  succeeded --> Earnings: ledger entries (commission 10%, proposed)`,
  },
  {
    title: '14. Refund and cancellation lifecycle',
    note: 'A refund shows as done only when the provider confirms it. Return statuses: requested, approved, rejected, received, refund_pending, refunded, refund_failed. Admin refund requests: pending_approval, approved, rejected.',
    src: `flowchart TB
  subgraph Products
    R1["Customer asks to return<br/>(within 14 days, eligible item)"] --> R2{"Business B-17"}
    R2 -->|reject with reason| RX["rejected"]
    R2 -->|approve| R3["approved"] --> R4["received"] --> R5["refund_pending"]
    C1["Customer cancels before shipping"] --> R5
  end
  subgraph Services
    S1["Client cancels"] --> S2{"More than 24 h before?<br/>(proposed policy)"}
    S2 -->|yes| S3["Full refund"]
    S2 -->|no| S4["Late cancellation fee"]
    S5["Business cancels"] --> S3
    S6["No-show"] --> S7["No-show fee by policy"]
  end
  subgraph Admin
    A1["A-17 Refund request"] --> A2{"pending_approval"}
    A2 -->|approved| R5
    A2 -->|rejected| AX["rejected"]
  end
  S3 --> R5
  S4 --> R5
  R5 --> R6{"Provider"}
  R6 -->|confirms| R7["refunded"]
  R6 -->|fails| R8["refund_failed: retry or escalate"]`,
  },
  {
    title: '15. Support and dispute',
    note: 'Ticket statuses: open, assigned, awaiting_reply, resolved, reopened. Priorities low to urgent; escalation to payment, security or operations. Support 9 AM to 9 PM daily, first response within 24 hours. Disputes (chargebacks): open, won, lost.',
    src: `flowchart LR
  subgraph Customer
    T1["C-22 New ticket<br/>order, booking, payment,<br/>account or other"]
    T5["C-23 Reply"]
  end
  subgraph Support["Admin support"]
    T2["open"] --> T3["assigned<br/>A-25, internal notes"]
    T3 --> T4["awaiting_reply"]
    T3 --> T6["resolved"]
    T6 --> T7["reopened"] --> T3
    T3 --> ES{"Escalate?"}
    ES -->|payment| FIN["Finance: refund request A-17"]
    ES -->|security| SEC["Security"]
    ES -->|operations| OPS["Operations"]
  end
  subgraph Disputes["Chargebacks"]
    D1["Provider opens dispute"] --> D2["A-19 open<br/>evidence deadline"]
    D2 --> D3["won"]
    D2 --> D4["lost: balance adjusted,<br/>payout hold if negative"]
  end
  T1 --> T2
  T4 --> T5 --> T3`,
  },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function html(mermaidSrc) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storyboard</title>
<style>
  :root { --text: #26221F; --muted: #5E5751; --border: #E4DED6; --surface: #FBF8F4; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, system-ui, sans-serif; color: var(--text); background: var(--surface); }
  .page { page-break-after: always; break-after: page; height: 208mm; overflow: hidden; padding: 22px 32px; display: flex; flex-direction: column; }
  .page:last-of-type { page-break-after: auto; break-after: auto; }
  h1 { font-size: 26px; margin: 0 0 6px; }
  h2 { font-size: 22px; margin: 0 0 6px; }
  p { margin: 0 0 14px; color: var(--muted); font-size: 13px; line-height: 1.5; max-width: 1000px; }
  .diagram { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 12px; overflow: hidden; }
  .diagram pre { margin: 0; width: 100%; height: 100%; }
  .diagram svg { width: 100%; height: 100%; max-width: none !important; }
  ol { columns: 2; font-size: 15px; line-height: 1.8; }
  .foot { font-size: 11px; color: var(--muted); margin-top: 8px; }
  @page { size: A4 landscape; margin: 0; }
</style>
</head>
<body>
<section class="page">
  <h1>Storyboard: flows and mind maps</h1>
  <p>Design handoff, 29 November 2026. Fifteen diagrams of how the marketplace works today, drawn from the code (statuses from the domain and contract packages, screen IDs from the screen inventory). Working name "JAYS"; nothing here is final branding. Screen IDs: C = customer app, B = business portal, A = admin console.</p>
  <ol>
${D.map((d) => `    <li>${esc(d.title.replace(/^\d+\.\s*/, ''))}</li>`).join('\n')}
  </ol>
  <p class="foot">Source: docs/design-handoff/storyboard/storyboard.html, built by scripts/design-handoff/build-storyboard.mjs with Mermaid ${MERMAID_VERSION} (open source).</p>
</section>
${D.map(
  (d) => `<section class="page">
  <h2>${esc(d.title)}</h2>
  <p>${esc(d.note)}</p>
  <div class="diagram"><pre class="mermaid">
${esc(d.src)}
  </pre></div>
</section>`,
).join('\n')}
${mermaidSrc}
<script>
  mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables: { primaryColor: '#F4EFF2', primaryBorderColor: '#6B3F5E', primaryTextColor: '#26221F', lineColor: '#5E5751', fontFamily: 'Inter, system-ui, sans-serif', cScale0: '#EADFE6', cScaleLabel0: '#26221F', cScale1: '#E4ECF2', cScaleLabel1: '#26221F', cScale2: '#E8F0E4', cScaleLabel2: '#26221F', cScale3: '#F3EBDD', cScaleLabel3: '#26221F', cScale4: '#EEE4F1', cScaleLabel4: '#26221F', cScale5: '#E1EEEC', cScaleLabel5: '#26221F', cScale6: '#F2E3E0', cScaleLabel6: '#26221F', cScale7: '#E9E9F3', cScaleLabel7: '#26221F', cScale8: '#EFEFE2', cScaleLabel8: '#26221F', cScale9: '#E2E9F0', cScaleLabel9: '#26221F', cScale10: '#F1E6EA', cScaleLabel10: '#26221F', cScale11: '#E6EFE9', cScaleLabel11: '#26221F' }, securityLevel: 'strict', flowchart: { htmlLabels: true, useMaxWidth: true }, mindmap: { useMaxWidth: true } });
  mermaid.run({ querySelector: '.mermaid' }).then(() => {
    // Scale every diagram to fill its box (Mermaid draws them at their natural, often tiny, size).
    for (const svg of document.querySelectorAll('.diagram svg')) {
      svg.removeAttribute('style');
      svg.setAttribute('width', '100%');
      svg.setAttribute('height', '100%');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    }
    document.body.dataset.ready = '1';
  });
</script>
</body>
</html>
`;
}

mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, 'storyboard.html'),
  html(
    `<script src="https://cdn.jsdelivr.net/npm/mermaid@${MERMAID_VERSION}/dist/mermaid.min.js"></script>`,
  ),
);

const local = process.env.MERMAID_JS;
if (!local) {
  console.log('wrote storyboard.html; set MERMAID_JS to also render the PDF');
  process.exit(0);
}
const { chromium } = require('playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1123, height: 794 } });
  await page.setContent(html(`<script>${readFileSync(local, 'utf8')}</script>`), {
    waitUntil: 'load',
  });
  await page.waitForSelector('body[data-ready="1"]', { timeout: 60_000 });
  const errors = await page.$$eval(
    '.mermaid',
    (els) =>
      els.filter((e) => !e.querySelector('svg') || e.textContent.includes('Syntax error')).length,
  );
  if (errors) throw new Error(`${errors} diagram(s) failed to render`);
  await page.pdf({
    path: join(OUT, 'storyboard.pdf'),
    format: 'A4',
    landscape: true,
    printBackground: true,
  });
  console.log(`wrote storyboard.html and storyboard.pdf (${D.length} diagrams)`);
} finally {
  await browser.close();
}
