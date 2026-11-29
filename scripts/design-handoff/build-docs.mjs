// Generates the per-screen parts of the design handoff from data/screens.json (built by
// build-inventory.mjs) and the completeness register (status.mjs):
//   docs/design-handoff/screens/{customer,business,admin}.md
//   docs/design-handoff/06-screen-inventory.md
//   docs/design-handoff/08-screen-api-map.md
//   docs/design-handoff/13-gaps.md
// Run after build-inventory.mjs:  node scripts/design-handoff/build-docs.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCREENS } from './screens.mjs';
import { GLOBAL_GAPS, NOT_BUILT, STATUS } from './status.mjs';

const DIR = 'docs/design-handoff';
const data = JSON.parse(readFileSync(join(DIR, 'data/screens.json'), 'utf8'));
const audit = JSON.parse(readFileSync(join(DIR, 'data/audit-portals.json'), 'utf8'));
const screens = data.screens;

const APPS = {
  customer: { title: 'Customer app', file: 'customer.md' },
  business: { title: 'Business portal', file: 'business.md' },
  admin: { title: 'Admin console', file: 'admin.md' },
};
// The founder's brief asks for implemented / incomplete / proposed (29 November 2026).
const STATUS_LABEL = { working: 'Implemented', partial: 'Incomplete', redirect: 'Redirect only' };

const esc = (s) =>
  String(s ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ');
const list = (items, empty = 'None.') =>
  items && items.length ? items.map((i) => `- ${i}`).join('\n') : empty;
const inline = (items, empty = 'None') => (items && items.length ? items.join(', ') : empty);
const anchor = (s) =>
  `${s.id} ${s.name}`
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/ /g, '-');

function auditLine(s) {
  if (s.app === 'customer') {
    return 'Not covered by the automated portal audit (Expo app). Checked by screenshot review in both languages.';
  }
  const views = audit.filter((f) => f.id === s.id);
  if (!views.length) return 'Redirect: no page of its own.';
  const issues = views.flatMap((v) => v.issues.filter((i) => i.kind !== 'english-in-arabic'));
  const data = views.some((v) => v.issues.some((i) => i.kind === 'english-in-arabic'));
  return `${views.length} page views (English and Arabic, 1440 px and 390 px): ${
    issues.length
      ? issues.map((i) => i.kind).join(', ')
      : 'no accessibility violations, no broken links, no sideways overflow'
  }.${data ? ' Latin text on Arabic pages is fictional demo data (names, reviews, codes), not interface text.' : ''}`;
}

function layout(s) {
  if (s.app === 'customer') {
    return [
      '- **Phone:** the reference layout (screenshots are an iPhone 13, 390 × 844).',
      '- **Tablet:** same single column, centred; no tablet layout yet.',
      '- **Desktop (web preview):** same single column, centred; no desktop layout yet.',
    ].join('\n');
  }
  return [
    '- **Desktop:** the reference layout (screenshots at 1440 px).',
    s.app === 'admin'
      ? '- **Tablet and phone (≤ 800 px):** the side menu becomes a scrolling row above the content; tables scroll sideways inside their card.'
      : '- **Tablet and phone (≤ 800 px):** the mode switch and tab row wrap; two-column forms stack; tables scroll sideways inside their card.',
    '- Verified at 390 px: no sideways page scroll.',
  ].join('\n');
}

function screenSection(s) {
  const st = STATUS[s.id] ?? { status: 'working' };
  const states = s.states ?? {};
  const stateLines = [
    ['Loading', states.loading],
    ['Empty', states.empty],
    ['Error', states.error],
    ['Success', states.success],
    ['Disabled', states.disabled],
    ['Confirmation', states.confirm],
    ['No access', states.noAccess],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `- **${k}:** ${v}`);
  const fields = s.fields ?? [];
  const reg = SCREENS.find((x) => x.id === s.id) ?? {};
  const isGuest = reg.guest || s.user === 'Guest';
  const shots = s.screenshots
    ? `[English](../${s.screenshots.en}) · [Arabic](../${s.screenshots.ar})`
    : 'None (redirect).';
  return `### ${s.id} ${s.name}

| | |
|---|---|
| **ID** | ${s.id} |
| **Who uses it** | ${esc(s.user)} |
| **Route** | \`${s.route}\` |
| **Source** | \`${s.file ?? '—'}\`${s.component ? ` (\`${s.component}\`)` : ''} |
| **Priority** | ${s.priority} |
| **Status** | ${STATUS_LABEL[st.status]} |
| **Journeys** | ${esc(inline(s.journeyNames))} |

**Purpose.** ${s.purpose}

**Screenshots.** ${shots}

**Sections and headings.** ${esc(inline(s.headings))}

**Navigation and links.** ${esc(inline(s.links))}

**Buttons.** ${esc(inline(s.buttons))}

**Forms and fields.** ${s.forms ?? 0} form(s). Fields: ${esc(inline(fields))}.

**Dropdowns and choices.** ${s.selects ?? 0} dropdown(s)${(s.components ?? []).some((c) => /Chips/.test(c)) ? '; chip pickers' : ''}.

**Search and filtering.** ${esc(inline(s.search))}

**Cards, lists and tables.** ${s.cards ?? 0} card(s), ${s.lists ?? 0} list(s), ${s.tables ?? 0} table(s).

**Modals and panels.** ${esc(inline(s.modals))}

**Data and APIs.**
${list((s.api ?? []).map((a) => `\`${a.method} ${a.path}\` (${a.name})`))}

**Permissions.** ${isGuest ? 'None (public page, before sign-in).' : esc(inline(s.permissions, 'Any signed-in user of this app.'))}

**Validation.** ${esc(inline(s.validation, 'Server-side validation only; errors come back as translated messages.'))}

**States.**
${stateLines.length ? stateLines.join('\n') : '- No special states.'}

**Layouts.**
${layout(s)}

**Arabic and right-to-left.** ${s.rtl}

**Automated checks.** ${auditLine(s)}

**Gaps.**
${list(st.gaps, 'None found.')}
${st.notes?.length ? `\n**Changed in this round.**\n${list(st.notes)}\n` : ''}`;
}

mkdirSync(join(DIR, 'screens'), { recursive: true });
for (const [app, meta] of Object.entries(APPS)) {
  const mine = screens.filter((s) => s.app === app);
  const body = `# ${meta.title}: screen specifications

Generated by \`scripts/design-handoff/build-docs.mjs\` from the code (\`data/screens.json\`) and the completeness register (\`scripts/design-handoff/status.mjs\`). Labels are the English interface text; every label exists in Arabic too (see [10-language-and-rtl.md](../10-language-and-rtl.md)). Field names are the form field names or labels in the code.

${mine.map((s) => `- [${s.id} ${s.name}](#${anchor(s)})`).join('\n')}

${mine.map(screenSection).join('\n---\n\n')}`;
  writeFileSync(join(DIR, 'screens', meta.file), body);
}

// Inventory summary.
const counts = (app) => {
  const mine = screens.filter((s) => s.app === app);
  const by = (k) => mine.filter((s) => (STATUS[s.id]?.status ?? 'working') === k).length;
  return `| ${APPS[app].title} | ${mine.length} | ${by('working')} | ${by('partial')} | ${by('redirect')} |`;
};
writeFileSync(
  join(DIR, '06-screen-inventory.md'),
  `# 6. Screen inventory

${screens.length} screens: every route in the three apps. The full machine-readable inventory (37 columns) is [screen-inventory.csv](screen-inventory.csv); the detailed specification of each screen is in [screens/](screens/).

| App | Screens | Implemented | Incomplete | Redirect only |
|---|---|---|---|---|
${['customer', 'business', 'admin'].map(counts).join('\n')}

**Implemented** means the screen loads with the demo data in English and Arabic and its workflow runs end to end against the local stack (with mock or faked payment, email and push providers; no real provider has been used). **Incomplete** screens work but miss part of the workflow, or have only been tested with a faked provider; see [13-gaps.md](13-gaps.md). **Proposed** items are in the requirements but have no screen yet; they are listed at the end of [13-gaps.md](13-gaps.md) and need the founder's confirmation before they are designed or built.

| ID | Screen | App | Route | Who | Priority | Status | Journeys |
|---|---|---|---|---|---|---|---|
${screens
  .map(
    (s) =>
      `| [${s.id}](screens/${APPS[s.app].file}#${anchor(s)}) | ${esc(s.name)} | ${APPS[s.app].title} | \`${s.route}\` | ${esc(s.user)} | ${s.priority} | ${STATUS_LABEL[STATUS[s.id]?.status ?? 'working']} | ${(s.journeys ?? []).join(', ')} |`,
  )
  .join('\n')}
`,
);

// Screen to API map.
const byEndpoint = new Map();
for (const s of screens) {
  for (const a of s.api ?? []) {
    const key = `${a.method} ${a.path}`;
    if (!byEndpoint.has(key)) byEndpoint.set(key, new Set());
    byEndpoint.get(key).add(s.id);
  }
}
writeFileSync(
  join(DIR, '08-screen-api-map.md'),
  `# 8. Screen-to-API mapping

Every API call a screen makes, found in the code (\`@jays/api-client\` method names resolved to their HTTP routes). The API reference with request and response schemas is \`apps/api/openapi.json\` (generated from code with \`pnpm openapi\`).

## By screen

| Screen | Calls |
|---|---|
${screens
  .filter((s) => s.api?.length)
  .map(
    (s) =>
      `| ${s.id} ${esc(s.name)} | ${s.api.map((a) => `\`${a.method} ${a.path}\``).join('<br>')} |`,
  )
  .join('\n')}

## By endpoint

| Endpoint | Used by |
|---|---|
${[...byEndpoint.entries()]
  .sort(([a], [b]) => a.split(' ')[1].localeCompare(b.split(' ')[1]))
  .map(([k, ids]) => `| \`${k}\` | ${[...ids].join(', ')} |`)
  .join('\n')}
`,
);

// Gaps.
const partial = screens.filter((s) => STATUS[s.id]?.status === 'partial');
writeFileSync(
  join(DIR, '13-gaps.md'),
  `# 13. Incomplete screens and proposed items

How this was checked: every screen was opened with the fictional demo data in English and Arabic; portal screens were also audited automatically at 1440 px and 390 px (axe-core WCAG 2.1 AA, every internal link, sideways overflow, right-to-left and English text left on Arabic pages). A feature was not counted as complete because an endpoint or a screen file exists: each workflow was followed to its end.

## Fixed in this round

- **Business gateway (B-04):** the "Open workspace" button of an approved mode was disabled with "Coming in a later release", so neither mode could be opened from the gateway. It now opens the mode.
- **Business workspace navigation:** all 15 tabs were shown flat, with no separation between products and services. The workspace now has a **Manage Products | Manage Services** switch; the tab row shows the shared tabs plus only the current mode's tabs, and remembers the last mode.
- **Phone layouts:** 137 page views had sideways scrolling at 390 px (tab rows that did not wrap, tables, two-column forms, the admin side menu, hidden table labels). Now 0.
- **Arabic pages:** raw codes were shown untranslated (payment status in admin bookings, admin account status, audit actor types).
- **Customer orders list:** "1 items · 1 stores" now reads "1 item · 1 store", and a paid order shows where each store's part is (Processing, Shipped, Delivered) instead of only "Paid".
- **Account removal:** business staff can leave a business (needed before deleting their account), and admins can be suspended and signed out everywhere (A-33).
- **Card entry (29 November):** checkout (C-08) and booking (C-12) now take a card with Stripe's Payment Element in test mode, through the new card payment page (C-30) on phones. Tested with Stripe faked; not yet against a real Stripe test account.

## Incomplete screens (${partial.length})

| Screen | What is missing |
|---|---|
${partial.map((s) => `| ${s.id} ${esc(s.name)} | ${STATUS[s.id].gaps.map(esc).join('<br>')} |`).join('\n')}

## Across the product

${list(GLOBAL_GAPS)}

## Proposed: in the requirements, no screen yet (needs founder confirmation)

${list(NOT_BUILT)}
`,
);

console.log(
  `wrote screens/*.md, 06, 08 and 13 for ${screens.length} screens (${partial.length} partial)`,
);
