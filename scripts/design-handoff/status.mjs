// Completeness register for the design handoff (docs/design-handoff/13-gaps.md), 30 November 2026.
// Classification from the founder's brief of 30 November 2026:
// "tested": Implemented and tested. The screen loads with the demo data in English and Arabic and
//   its workflow runs end to end against the local stack (portal screens also passed the automated
//   audit). Nothing is deployed, so no screen has been tested on hosted staging yet.
// "hosted": Implemented but awaiting hosted testing. Its key behaviour depends on something only a
//   hosted deployment or a real device shows (direct upload to Vercel Blob, device location).
// "simulated": works end to end against the simulated payment system, which production refuses.
// "incomplete": part of the workflow is missing.
// "redirect": Intentionally redirected. No interface of its own, by design (reason in notes).
// "platform": Blocked by approved platform limitations. Works locally and on staging, but cannot go
//   live because no approved platform can provide what it needs (for example a malware scanner host).
// "optional": Optional future functionality. Inactive optional code, kept for a later approval.
// `gate` names what production still needs for the screen, if anything.
// Platforms: only Claude, ChatGPT, Vercel, GitHub and Render (ADR-0041, ADR-0043).

export const STATUS_LABEL = {
  tested: 'Implemented and tested',
  hosted: 'Implemented but awaiting hosted testing',
  simulated: 'Simulated',
  incomplete: 'Incomplete',
  redirect: 'Intentionally redirected',
  platform: 'Blocked by approved platform limitations',
  optional: 'Optional future functionality',
};
export const STATUS_ORDER = Object.keys(STATUS_LABEL);

export const STATUS = {
  'C-01': { status: 'tested' },
  'C-02': { status: 'tested' },
  'C-03': { status: 'tested' },
  'C-04': { status: 'tested' },
  'C-05': { status: 'tested' },
  'C-06': { status: 'tested' },
  'C-07': { status: 'tested' },
  'C-08': {
    status: 'simulated',
    gate: 'Regulated payment provider',
    gaps: [
      "Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). Promotion codes apply to each business's part of the basket (ADR-0042).",
    ],
  },
  'C-09': { status: 'tested' },
  'C-10': { status: 'tested' },
  'C-11': { status: 'tested' },
  'C-12': {
    status: 'simulated',
    gate: 'Regulated payment provider',
    gaps: [
      'Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). A promotion code takes the discount off the service price only.',
    ],
  },
  'C-13': {
    status: 'tested',
    notes: [
      'Resolved: the web build now keeps the sign-in across a page reload (refresh token in sessionStorage for that tab). Limitation: email and password only. Sign-up and password codes are issued by support because no email provider is authorized; Apple, Google and phone sign-in are not offered (no SMS; those accounts are outside the five platforms).',
    ],
  },
  'C-14': {
    status: 'tested',
    gate: 'Email provider (self-service codes)',
    notes: [
      'Codes are handed over by support (assisted delivery) because no email provider is authorized.',
    ],
  },
  'C-15': {
    status: 'tested',
    gate: 'Email provider (self-service codes)',
    notes: [
      'Codes are handed over by support (assisted delivery) because no email provider is authorized.',
    ],
  },
  'C-16': { status: 'tested' },
  'C-17': { status: 'tested' },
  'C-18': { status: 'tested' },
  'C-19': { status: 'tested' },
  'C-20': { status: 'tested' },
  'C-21': { status: 'tested' },
  'C-22': {
    status: 'platform',
    gate: 'Malware scanner host',
    gaps: [
      'Ticket attachments: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).',
    ],
  },
  'C-23': { status: 'tested' },
  'C-24': { status: 'tested' },
  'C-25': {
    status: 'tested',
    notes: [
      'Resolved: notifications are in-app only under the five-platform rule, and the inbox works everywhere. Phone push is an inactive optional adapter (no push provider is authorized).',
    ],
  },
  'C-26': { status: 'tested' },
  'C-27': {
    status: 'tested',
    gate: 'Lawyer approval',
    gaps: [
      'Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.',
    ],
  },
  'C-28': {
    status: 'tested',
    gate: 'Lawyer approval',
    gaps: [
      'Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.',
    ],
  },
  'C-29': { status: 'tested' },
  'C-30': {
    status: 'optional',
    gate: 'Regulated payment provider',
    gaps: [
      'Card page of the inactive optional Stripe adapter. It is not used with simulated payments; it matters only once a regulated payment provider is authorized.',
    ],
  },
  'C-31': { status: 'tested' },
  'C-32': { status: 'tested' },
  'C-33': {
    status: 'hosted',
    notes: [
      'Uses the device location. Tested in a desktop browser with a fixed location; location permission on physical phones has not been tested.',
    ],
  },
  'C-34': { status: 'tested' },
  'C-35': {
    status: 'tested',
    notes: ['New on 30 November 2026 (ADR-0043): change password, devices and notice preferences.'],
  },
  'B-01': { status: 'tested' },
  'B-02': { status: 'tested' },
  'B-03': {
    status: 'tested',
    gate: 'Email provider (self-service codes)',
    notes: [
      'Codes are handed over by support (assisted delivery) because no email provider is authorized.',
    ],
  },
  'B-04': { status: 'tested' },
  'B-05': { status: 'tested' },
  'B-06': {
    status: 'platform',
    gate: 'Malware scanner host',
    gaps: [
      'Business documents: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).',
    ],
  },
  'B-07': {
    status: 'redirect',
    notes: [
      'Reviewed 30 November 2026 and kept: an older per-mode address. Verification is per business, not per mode, so it forwards to the onboarding page (B-06); a separate page would only repeat it.',
    ],
  },
  'B-08': { status: 'tested' },
  'B-09': {
    status: 'hosted',
    notes: [
      'Logo and banner go from the browser straight to the private Vercel Blob store. Locally this runs against the storage adapter used in tests; the real Blob upload can only be confirmed on hosted staging.',
    ],
  },
  'B-10': { status: 'tested' },
  'B-11': { status: 'tested' },
  'B-12': {
    status: 'platform',
    gate: 'Malware scanner host',
    gaps: [
      'Product images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041). Images are re-encoded with Sharp and stored in the private Vercel Blob store.',
    ],
  },
  'B-13': { status: 'tested' },
  'B-14': { status: 'tested' },
  'B-15': { status: 'tested' },
  'B-16': {
    status: 'tested',
    notes: [
      'Resolved: the business enters the courier and tracking number and moves the order through its statuses, which is the approved fulfilment flow. An automatic courier feed is an optional adapter for later.',
    ],
  },
  'B-17': { status: 'tested' },
  'B-18': { status: 'tested' },
  'B-19': { status: 'tested' },
  'B-20': { status: 'tested' },
  'B-21': { status: 'tested' },
  'B-22': { status: 'tested' },
  'B-23': { status: 'tested' },
  'B-24': { status: 'tested' },
  'B-25': {
    status: 'platform',
    gate: 'Malware scanner host',
    gaps: [
      'Portfolio images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).',
    ],
  },
  'B-26': { status: 'tested' },
  'B-27': { status: 'tested' },
  'B-28': {
    status: 'simulated',
    gate: 'Regulated payment provider; tax adviser',
    gaps: [
      'Payout accounts and weekly payouts are simulated records, not bank transfers. VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.',
    ],
  },
  'B-29': {
    status: 'tested',
    gate: 'Tax adviser',
    gaps: [
      'VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.',
    ],
  },
  'B-30': { status: 'tested' },
  'B-31': {
    status: 'tested',
    gate: 'Lawyer approval',
    gaps: [
      'Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.',
    ],
  },
  'B-32': {
    status: 'redirect',
    notes: [
      'Reviewed 30 November 2026 and kept: the portal root forwards to the gateway (B-04), which asks a signed-out visitor to sign in (B-01). A page here would add a click and nothing else.',
    ],
  },
  'B-33': { status: 'tested' },
  'B-34': { status: 'tested' },
  'B-35': { status: 'tested' },
  'B-36': { status: 'tested' },
  'B-37': { status: 'tested' },
  'B-38': {
    status: 'tested',
    gate: 'Email provider (self-service codes)',
    notes: [
      'New on 30 November 2026 (ADR-0043). Codes are handed over by support (assisted delivery) because no email provider is authorized.',
    ],
  },
  'B-39': { status: 'tested', notes: ['New on 30 November 2026 (ADR-0043).'] },
  'B-40': { status: 'tested', notes: ['New on 30 November 2026 (ADR-0043).'] },
  'B-41': { status: 'tested', notes: ['New on 30 November 2026 (ADR-0043).'] },
  'A-01': { status: 'tested' },
  'A-02': { status: 'tested' },
  'A-03': {
    status: 'tested',
    notes: [
      'Reviewed: a real page (scan the authenticator QR code and confirm), reached only from a valid invitation link, so it redirects without one and has no screenshot.',
    ],
  },
  'A-04': { status: 'tested' },
  'A-05': { status: 'tested' },
  'A-06': { status: 'tested' },
  'A-07': { status: 'tested' },
  'A-08': { status: 'tested' },
  'A-09': { status: 'tested' },
  'A-10': { status: 'tested' },
  'A-11': { status: 'tested' },
  'A-12': { status: 'tested' },
  'A-13': { status: 'tested' },
  'A-14': { status: 'tested' },
  'A-15': { status: 'tested' },
  'A-16': { status: 'tested' },
  'A-17': { status: 'tested' },
  'A-18': {
    status: 'simulated',
    gate: 'Regulated payment provider',
    gaps: [
      'Payout runs, holds, disputes and reconciliation work on simulated payments only. Releasing real payouts needs a regulated provider and founder approval.',
    ],
  },
  'A-19': { status: 'tested' },
  'A-20': { status: 'tested' },
  'A-21': { status: 'tested' },
  'A-22': {
    status: 'tested',
    gate: 'Tax adviser',
    gaps: [
      'VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.',
    ],
  },
  'A-23': { status: 'tested' },
  'A-24': { status: 'tested' },
  'A-25': { status: 'tested' },
  'A-26': { status: 'tested' },
  'A-27': { status: 'tested' },
  'A-28': { status: 'tested' },
  'A-29': { status: 'tested' },
  'A-30': { status: 'tested' },
  'A-31': { status: 'tested' },
  'A-32': { status: 'tested' },
  'A-33': { status: 'tested' },
  'A-34': {
    status: 'redirect',
    notes: [
      'Reviewed 30 November 2026 and kept: the console root forwards to the dashboard (A-04), which asks anyone not signed in to sign in with the authenticator (A-01).',
    ],
  },
  'A-35': { status: 'tested' },
  'A-36': { status: 'tested' },
  'A-37': { status: 'tested' },
  'A-38': { status: 'tested' },
  'A-39': { status: 'tested', notes: ['New on 30 November 2026 (ADR-0043).'] },
  'A-40': {
    status: 'tested',
    notes: [
      'New on 30 November 2026 (ADR-0043). Featuring is editorial, never paid placement (proposed rule).',
    ],
  },
};

/** Cross-cutting gaps that are not tied to one screen. */
export const GLOBAL_GAPS = [
  'Customer app web preview has addresses only for links opened from outside (orders, appointments, payment, unsubscribe); the browser back button does not move between screens.',
  'Customer app has no tablet or desktop layout; on wide screens it shows the phone column centred.',
  'Business workspace in Manage Products mode shows many tabs in two rows on a laptop (now including Promotions, Clients, Alerts and Settings). The information architecture is ready for a designed navigation.',
  'Branding is a working name ("JAYS") with proposed colours; nothing is final or registered (founder decision D1).',
  'No email, SMS or phone push: every notification is in the in-app centre (customer inbox, business Alerts, admin Alerts), with unread counts, history and preferences. Sign-up and password codes are issued by support (production blocker for self-service recovery).',
  'Nothing is deployed, so no screen has been tested on hosted staging, with real payments, real notifications or on physical devices.',
  'Production blockers across the product: no production database (Render Free is for staging only), no malware scanner host, no regulated payment provider, no email provider (LAUNCH_CHECKLIST.md).',
];

/**
 * Items in the approved requirements that are deliberately not built, each waiting for a decision.
 */
export const NOT_BUILT = [
  'Admin marketplace-wide promotion codes and campaign budgets: they are platform-funded, so they wait for the same tax and ledger review (ADR-0043).',
  'Commission-change notices for platform-wide fee rules: only business-specific rules notify the business today (ADR-0043).',
  'Native phone push and email notifications: no push or email provider is authorized (ADR-0041). The adapters stay inactive.',
  'Platform-funded discounts (the platform paying for a discount): they change who bears the discount, the VAT base and the ledger, so they wait for a tax adviser and a ledger design (ADR-0042). Campaigns are built with business-funded codes.',
  'A map view of venues: no maps account is authorized. "Near me" is a list sorted by distance (ADR-0041).',
  'Saved payment methods: they need a regulated payment provider.',
  'Admin: one Settings screen. Its parts exist separately: emirates in Operations (A-31), notification templates (A-27), legal versions (A-29).',
  'Customer tab bars differ from the requirement (Shop: Home, Categories/Search, Saved, Cart, Account; Services: Explore, Search, Saved, Appointments, Account). Categories, brands, venues near me and saved venues now exist as screens reached from the homes and Account; the tab bars themselves are part of the navigation design.',
];
