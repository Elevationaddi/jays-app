// Completeness register for the design handoff (docs/design-handoff/13-gaps.md), 29 November 2026.
// "implemented": the screen loads with the demo data in English and Arabic and its workflow runs
// end to end against the local stack. Portal screens also passed the automated audit.
// "simulated": works end to end against the simulated payment system, which production refuses.
// "incomplete": part of the workflow is missing.
// "blocker": works on staging but cannot go live until a named production blocker is resolved.
// "redirect": no interface of its own.
// Platforms: only Claude, ChatGPT, Vercel, GitHub and Render (ADR-0041).

export const STATUS = {
  'C-01': { status: 'implemented' },
  'C-02': { status: 'implemented' },
  'C-03': { status: 'implemented' },
  'C-04': { status: 'implemented' },
  'C-05': { status: 'implemented' },
  'C-06': { status: 'implemented' },
  'C-07': { status: 'implemented' },
  'C-08': {
    status: 'simulated',
    gaps: [
      "Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). Promotion codes apply to each business's part of the basket (ADR-0042).",
    ],
  },
  'C-09': { status: 'implemented' },
  'C-10': { status: 'implemented' },
  'C-11': { status: 'implemented' },
  'C-12': {
    status: 'simulated',
    gaps: [
      'Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). A promotion code takes the discount off the service price only.',
    ],
  },
  'C-13': {
    status: 'implemented',
    notes: [
      'Resolved: the web build now keeps the sign-in across a page reload (refresh token in sessionStorage for that tab). Limitation: email and password only. Sign-up and password codes are issued by support because no email provider is authorized; Apple, Google and phone sign-in are not offered (no SMS; those accounts are outside the five platforms).',
    ],
  },
  'C-14': { status: 'implemented' },
  'C-15': { status: 'implemented' },
  'C-16': { status: 'implemented' },
  'C-17': { status: 'implemented' },
  'C-18': { status: 'implemented' },
  'C-19': { status: 'implemented' },
  'C-20': { status: 'implemented' },
  'C-21': { status: 'implemented' },
  'C-22': {
    status: 'blocker',
    gaps: [
      'Ticket attachments: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).',
    ],
  },
  'C-23': { status: 'implemented' },
  'C-24': { status: 'implemented' },
  'C-25': {
    status: 'implemented',
    notes: [
      'Resolved: notifications are in-app only under the five-platform rule, and the inbox works everywhere. Phone push is an inactive optional adapter (no push provider is authorized).',
    ],
  },
  'C-26': { status: 'implemented' },
  'C-27': {
    status: 'blocker',
    gaps: [
      'Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.',
    ],
  },
  'C-28': {
    status: 'blocker',
    gaps: [
      'Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.',
    ],
  },
  'C-29': { status: 'implemented' },
  'C-30': {
    status: 'blocker',
    gaps: [
      'Card page of the inactive optional Stripe adapter. It is not used with simulated payments; it matters only once a regulated payment provider is authorized.',
    ],
  },
  'C-31': { status: 'implemented' },
  'C-32': { status: 'implemented' },
  'C-33': { status: 'implemented' },
  'C-34': { status: 'implemented' },
  'B-01': { status: 'implemented' },
  'B-02': { status: 'implemented' },
  'B-03': { status: 'implemented' },
  'B-04': { status: 'implemented' },
  'B-05': { status: 'implemented' },
  'B-06': {
    status: 'blocker',
    gaps: [
      'Business documents: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).',
    ],
  },
  'B-07': { status: 'redirect' },
  'B-08': { status: 'implemented' },
  'B-09': { status: 'implemented' },
  'B-10': { status: 'implemented' },
  'B-11': { status: 'implemented' },
  'B-12': {
    status: 'blocker',
    gaps: [
      'Product images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041). Images are re-encoded with Sharp and stored in the private Vercel Blob store.',
    ],
  },
  'B-13': { status: 'implemented' },
  'B-14': { status: 'implemented' },
  'B-15': { status: 'implemented' },
  'B-16': {
    status: 'implemented',
    notes: [
      'Resolved: the business enters the courier and tracking number and moves the order through its statuses, which is the approved fulfilment flow. An automatic courier feed is an optional adapter for later.',
    ],
  },
  'B-17': { status: 'implemented' },
  'B-18': { status: 'implemented' },
  'B-19': { status: 'implemented' },
  'B-20': { status: 'implemented' },
  'B-21': { status: 'implemented' },
  'B-22': { status: 'implemented' },
  'B-23': { status: 'implemented' },
  'B-24': { status: 'implemented' },
  'B-25': {
    status: 'blocker',
    gaps: [
      'Portfolio images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).',
    ],
  },
  'B-26': { status: 'implemented' },
  'B-27': { status: 'implemented' },
  'B-28': {
    status: 'simulated',
    gaps: [
      'Payout accounts and weekly payouts are simulated records, not bank transfers. VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.',
    ],
  },
  'B-29': {
    status: 'blocker',
    gaps: [
      'VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.',
    ],
  },
  'B-30': { status: 'implemented' },
  'B-31': {
    status: 'blocker',
    gaps: [
      'Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.',
    ],
  },
  'B-32': { status: 'redirect' },
  'B-33': { status: 'implemented' },
  'B-34': { status: 'implemented' },
  'B-35': { status: 'implemented' },
  'B-36': { status: 'implemented' },
  'B-37': { status: 'implemented' },
  'A-01': { status: 'implemented' },
  'A-02': { status: 'implemented' },
  'A-03': {
    status: 'implemented',
    notes: [
      'Reviewed: a real page (scan the authenticator QR code and confirm), reached only from a valid invitation link, so it redirects without one and has no screenshot.',
    ],
  },
  'A-04': { status: 'implemented' },
  'A-05': { status: 'implemented' },
  'A-06': { status: 'implemented' },
  'A-07': { status: 'implemented' },
  'A-08': { status: 'implemented' },
  'A-09': { status: 'implemented' },
  'A-10': { status: 'implemented' },
  'A-11': { status: 'implemented' },
  'A-12': { status: 'implemented' },
  'A-13': { status: 'implemented' },
  'A-14': { status: 'implemented' },
  'A-15': { status: 'implemented' },
  'A-16': { status: 'implemented' },
  'A-17': { status: 'implemented' },
  'A-18': {
    status: 'simulated',
    gaps: [
      'Payout runs, holds, disputes and reconciliation work on simulated payments only. Releasing real payouts needs a regulated provider and founder approval.',
    ],
  },
  'A-19': { status: 'implemented' },
  'A-20': { status: 'implemented' },
  'A-21': { status: 'implemented' },
  'A-22': {
    status: 'blocker',
    gaps: [
      'VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.',
    ],
  },
  'A-23': { status: 'implemented' },
  'A-24': { status: 'implemented' },
  'A-25': { status: 'implemented' },
  'A-26': { status: 'implemented' },
  'A-27': { status: 'implemented' },
  'A-28': { status: 'implemented' },
  'A-29': { status: 'implemented' },
  'A-30': { status: 'implemented' },
  'A-31': { status: 'implemented' },
  'A-32': { status: 'implemented' },
  'A-33': { status: 'implemented' },
  'A-34': { status: 'redirect' },
  'A-35': { status: 'implemented' },
  'A-36': { status: 'implemented' },
  'A-37': { status: 'implemented' },
  'A-38': { status: 'implemented' },
};

/** Cross-cutting gaps that are not tied to one screen. */
export const GLOBAL_GAPS = [
  'Customer app web preview has addresses only for links opened from outside (orders, appointments, payment, unsubscribe); the browser back button does not move between screens.',
  'Customer app has no tablet or desktop layout; on wide screens it shows the phone column centred.',
  'Business workspace in Manage Products mode shows many tabs in two rows on a laptop (now including Promotions, Clients, Alerts and Settings). The information architecture is ready for a designed navigation.',
  'Branding is a working name ("JAYS") with proposed colours; nothing is final or registered (founder decision D1).',
  'No email, SMS or phone push: every notification is in the app and the business portal Alerts. Sign-up and password codes are issued by support (production blocker for self-service recovery).',
  'Production blockers across the product: no production database (Render Free is for staging only), no malware scanner host, no regulated payment provider, no email provider (LAUNCH_CHECKLIST.md).',
];

/**
 * Items in the approved requirements that are deliberately not built, each waiting for a decision.
 */
export const NOT_BUILT = [
  'Platform-funded discounts (the platform paying for a discount): they change who bears the discount, the VAT base and the ledger, so they wait for a tax adviser and a ledger design (ADR-0042). Campaigns are built with business-funded codes.',
  'A map view of venues: no maps account is authorized. "Near me" is a list sorted by distance (ADR-0041).',
  'Saved payment methods: they need a regulated payment provider.',
  'Admin: one Settings screen. Its parts exist separately: emirates in Operations (A-31), notification templates (A-27), legal versions (A-29).',
  'Customer tab bars differ from the requirement (Shop: Home, Categories/Search, Saved, Cart, Account; Services: Explore, Search, Saved, Appointments, Account). Categories, brands, venues near me and saved venues now exist as screens reached from the homes and Account; the tab bars themselves are part of the navigation design.',
];
