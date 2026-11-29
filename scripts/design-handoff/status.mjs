// Completeness register for the design handoff (docs/design-handoff/13-gaps.md).
// "working": the screen loads with the demo data in English and Arabic and its workflow runs end
// to end against the local stack (mock providers). Portal screens also passed the automated audit
// (no accessibility violations, no broken links, no sideways overflow at 390 px).
// "partial": works, but part of the workflow is missing or only works with a mock.
// "redirect": no interface of its own.
// Every gap names what is missing and what it depends on. Nothing here is a design opinion.

export const STATUS = {
  'C-01': { status: 'working' },
  'C-02': { status: 'working' },
  'C-03': { status: 'working' },
  'C-04': { status: 'working' },
  'C-05': { status: 'working' },
  'C-06': { status: 'working' },
  'C-07': { status: 'working' },
  'C-08': {
    status: 'partial',
    gaps: [
      "Card entry with Stripe is built (ADR-0040): the Payment Element on the web, and on phones the card payment page (C-30) opened in the browser. It has been tested only with Stripe faked locally; it has not run against a real Stripe test account yet (needs the founder's Stripe test keys, FOUNDER_SETUP_GUIDE.md).",
      'Apple Pay and Google Pay are not offered. A native Payment Sheet on phones is not built (the browser page is used instead).',
    ],
  },
  'C-09': { status: 'working' },
  'C-10': { status: 'working' },
  'C-11': { status: 'working' },
  'C-12': {
    status: 'partial',
    gaps: [
      'Same as checkout (C-08): Stripe card entry built, not yet run against a real Stripe test account.',
    ],
  },
  'C-13': {
    status: 'partial',
    gaps: [
      'Email and password only. Sign in with Apple or Google and phone OTP are not available (no SMS by founder decision).',
      'Web preview: the session is kept in memory only, so a page reload signs the person out (phones keep it in the secure store).',
    ],
  },
  'C-14': { status: 'working' },
  'C-15': { status: 'working' },
  'C-16': { status: 'working' },
  'C-17': { status: 'working' },
  'C-18': { status: 'working' },
  'C-19': { status: 'working' },
  'C-20': { status: 'working' },
  'C-21': { status: 'working' },
  'C-22': {
    status: 'partial',
    gaps: [
      'Attachments depend on the malware scanner. Production keeps uploads blocked until a scanner is hosted (ADR-0032, ADR-0036).',
    ],
  },
  'C-23': { status: 'working' },
  'C-24': { status: 'working' },
  'C-25': {
    status: 'partial',
    gaps: [
      'Push on the device: Android only, and only in a build made with the Firebase project file (EXPO_PUBLIC_PUSH_ENABLED=true). iOS needs the Firebase iOS SDK added to the app (ADR-0039). Web push is not offered. The in-app inbox works everywhere.',
    ],
  },
  'C-26': { status: 'working' },
  'C-27': {
    status: 'partial',
    gaps: ['Legal texts are drafts for private testing, not reviewed by a lawyer.'],
  },
  'C-28': {
    status: 'partial',
    gaps: ['Legal texts are drafts for private testing, not reviewed by a lawyer.'],
  },
  'C-29': { status: 'working' },
  'C-30': {
    status: 'partial',
    gaps: [
      'Built and checked in the browser with Stripe faked (smoke test). Not yet run against a real Stripe test account or opened from a real phone.',
    ],
  },
  'B-01': { status: 'working' },
  'B-02': { status: 'working' },
  'B-03': { status: 'working' },
  'B-04': {
    status: 'working',
    notes: [
      'Fixed in this round: the active mode button was a disabled "Open workspace · Coming in a later release". It now opens the mode, and the workspace has a Manage Products | Manage Services switch.',
    ],
  },
  'B-05': { status: 'working' },
  'B-06': {
    status: 'partial',
    gaps: [
      'Document uploads depend on the malware scanner. Production keeps them blocked until a scanner is hosted (ADR-0032, ADR-0036).',
    ],
  },
  'B-07': { status: 'redirect' },
  'B-08': { status: 'working' },
  'B-09': { status: 'working' },
  'B-10': { status: 'working' },
  'B-11': { status: 'working' },
  'B-12': {
    status: 'partial',
    gaps: [
      'Image uploads depend on the malware scanner in production (ADR-0036). Sharp re-encoding is built and tested locally but has not run on Vercel yet.',
    ],
  },
  'B-13': { status: 'working' },
  'B-14': { status: 'working' },
  'B-15': { status: 'working' },
  'B-16': {
    status: 'partial',
    gaps: [
      'Delivery partner integration is a mock adapter: tracking numbers and status changes are entered by the business, not received from a courier.',
    ],
  },
  'B-17': { status: 'working' },
  'B-18': { status: 'working' },
  'B-19': { status: 'working' },
  'B-20': { status: 'working' },
  'B-21': { status: 'working' },
  'B-22': { status: 'working' },
  'B-23': { status: 'working' },
  'B-24': { status: 'working' },
  'B-25': {
    status: 'partial',
    gaps: ['Portfolio images depend on the malware scanner in production (ADR-0036).'],
  },
  'B-26': { status: 'working' },
  'B-27': { status: 'working' },
  'B-28': {
    status: 'partial',
    gaps: [
      'Payout onboarding uses Stripe Connect in test mode only. No live payouts until the founder approves (CLAUDE.md, ADR-0030).',
      'VAT figures follow proposed defaults that a tax adviser has not confirmed.',
    ],
  },
  'B-29': {
    status: 'partial',
    gaps: ['Tax document layout and wording are not confirmed by a tax adviser.'],
  },
  'B-30': { status: 'working' },
  'B-31': {
    status: 'partial',
    gaps: ['Legal texts are drafts for private testing, not reviewed by a lawyer.'],
  },
  'B-32': { status: 'redirect' },
  'A-01': { status: 'working' },
  'A-02': { status: 'working' },
  'A-03': { status: 'redirect' },
  'A-04': { status: 'working' },
  'A-05': { status: 'working' },
  'A-06': { status: 'working' },
  'A-07': { status: 'working' },
  'A-08': { status: 'working' },
  'A-09': { status: 'working' },
  'A-10': { status: 'working' },
  'A-11': { status: 'working' },
  'A-12': { status: 'working' },
  'A-13': { status: 'working' },
  'A-14': { status: 'working' },
  'A-15': { status: 'working' },
  'A-16': { status: 'working' },
  'A-17': { status: 'working' },
  'A-18': {
    status: 'partial',
    gaps: [
      'Payouts run against Stripe test mode or the mock provider only. Releasing real payouts needs founder approval.',
    ],
  },
  'A-19': { status: 'working' },
  'A-20': { status: 'working' },
  'A-21': { status: 'working' },
  'A-22': {
    status: 'partial',
    gaps: ['Tax settings are proposed defaults, not confirmed by a tax adviser.'],
  },
  'A-23': { status: 'working' },
  'A-24': { status: 'working' },
  'A-25': { status: 'working' },
  'A-26': { status: 'working' },
  'A-27': { status: 'working' },
  'A-28': { status: 'working' },
  'A-29': { status: 'working' },
  'A-30': { status: 'working' },
  'A-31': { status: 'working' },
  'A-32': { status: 'working' },
  'A-33': {
    status: 'working',
    notes: [
      'Added in this round: suspend (signs the admin out everywhere) and reactivate, with a reason.',
    ],
  },
  'A-34': { status: 'redirect' },
};

/** Cross-cutting gaps that are not tied to one screen. */
export const GLOBAL_GAPS = [
  'Customer app web preview has no address per screen (state routing): links cannot open a specific screen except unsubscribe links, and the browser back button does not move between screens.',
  'Customer app has no tablet or desktop layout; on wide screens it shows the phone column centred.',
  'Business workspace in Manage Products mode still shows 13 tabs in two rows on a laptop. The information architecture is ready for a designed navigation (grouping, a side menu or an overflow menu).',
  'Branding is a working name ("JAYS") with proposed colours; nothing is final or registered (founder decision D1).',
  'Notification emails use plain templates; their design is part of the visual design work.',
];

/**
 * Items in the approved requirements (docs/02-customer.md, docs/03-business.md) that were not found
 * in the code. Each was searched for; none has a screen or an endpoint yet.
 */
export const NOT_BUILT = [
  'Customer: separate category and brand pages (/shop/category, /shop/brand). Category and brand are filters on product search instead.',
  'Customer: map view of venues and distance sorting. Venue search is a list.',
  'Customer: saved venues (the wishlist covers products only).',
  'Customer: promotion codes in the basket.',
  'Customer: saved payment methods through the payment provider (card entry now exists, C-08 and C-30).',
  'Business: a Clients list for service businesses (own customers, booking history, consent flags).',
  'Business: seller-funded promotions (coupons with dates, limits and eligible items). The only promotion is the platform pilot commission waiver.',
  'Business: a Settings page (notification preferences, support contact). Team and legal documents exist elsewhere.',
  'Admin: a Customers screen (search accounts, support history, restrict abusive accounts, privacy requests with masked personal data). Customer privacy requests run from the customer app only.',
  'Admin: platform promotions (coupons with funding and usage caps). Only the pilot commission waiver exists (A-32).',
  'Admin: one Settings screen. Its parts exist separately: switching emirates on or off for customers and branches in Operations (A-31), notification templates (A-27), legal versions (A-29).',
  'Customer tab bars differ from the requirement (Shop: Home, Categories/Search, Saved, Cart, Account; Services: Explore, Search, Saved, Appointments, Account). Built: Shop: Home, Cart, My orders, Account; Services: Home, Appointments, Account. The navigation design should settle this.',
];
