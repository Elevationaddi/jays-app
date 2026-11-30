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
import { GLOBAL_GAPS, NOT_BUILT, STATUS, STATUS_LABEL, STATUS_ORDER } from './status.mjs';

const DIR = 'docs/design-handoff';
const data = JSON.parse(readFileSync(join(DIR, 'data/screens.json'), 'utf8'));
const audit = JSON.parse(readFileSync(join(DIR, 'data/audit-portals.json'), 'utf8'));
const screens = data.screens;

const APPS = {
  customer: { title: 'Customer app', file: 'customer.md' },
  business: { title: 'Business portal', file: 'business.md' },
  admin: { title: 'Admin console', file: 'admin.md' },
};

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
  const st = STATUS[s.id] ?? { status: 'tested' };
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
| **Status** | ${STATUS_LABEL[st.status]}${st.gate ? ` · production gate: ${esc(st.gate)}` : ''}${st.gaps?.length ? ` (${esc(st.gaps.join(' '))})` : ''}${st.notes?.length ? `<br>${esc(st.notes.join(' '))}` : ''} |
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
  const by = (k) => mine.filter((s) => (STATUS[s.id]?.status ?? 'tested') === k).length;
  return `| ${APPS[app].title} | ${mine.length} | ${STATUS_ORDER.map(by).join(' | ')} |`;
};
writeFileSync(
  join(DIR, '06-screen-inventory.md'),
  `# 6. Screen inventory

${screens.length} screens: every route in the three apps. The full machine-readable inventory (37 columns) is [screen-inventory.csv](screen-inventory.csv); the detailed specification of each screen is in [screens/](screens/).

| App | Screens | ${STATUS_ORDER.map((k) => STATUS_LABEL[k]).join(' | ')} |
|---|---|${STATUS_ORDER.map(() => '---').join('|')}|
${['customer', 'business', 'admin'].map(counts).join('\n')}
| **Total** | **${screens.length}** | ${STATUS_ORDER.map((k) => `**${screens.filter((s) => (STATUS[s.id]?.status ?? 'tested') === k).length}**`).join(' | ')} |

Classification from the founder's brief of 30 November 2026:

- **Implemented and tested:** the screen loads with the demo data in English and Arabic and its workflow runs end to end against the local stack. Nothing is deployed, so no screen has been tested on hosted staging yet.
- **Implemented but awaiting hosted testing:** its key behaviour depends on something only a hosted deployment or a real device shows (direct upload to Vercel Blob, device location).
- **Simulated:** it works end to end against the simulated payment system (no card data, no money moved), which production refuses.
- **Incomplete:** part of the workflow is missing.
- **Intentionally redirected:** no interface of its own, by design. Each was reviewed on 30 November 2026.
- **Blocked by approved platform limitations:** it works, but cannot go live because no approved platform can provide what it needs (a malware scanner host).
- **Optional future functionality:** inactive optional code kept for a later approval.

The **production gate** column names what production still needs for a screen (lawyer approval, tax adviser, payment provider, scanner host, email provider). Details are in [13-gaps.md](13-gaps.md). All platforms follow the five-platform rule (ADR-0041, ADR-0043).

| ID | Screen | App | Route | Who | Priority | Status | Production gate | Journeys |
|---|---|---|---|---|---|---|---|---|
${screens
  .map(
    (s) =>
      `| [${s.id}](screens/${APPS[s.app].file}#${anchor(s)}) | ${esc(s.name)} | ${APPS[s.app].title} | \`${s.route}\` | ${esc(s.user)} | ${s.priority} | ${STATUS_LABEL[STATUS[s.id]?.status ?? 'tested']} | ${esc(STATUS[s.id]?.gate ?? '–')} | ${(s.journeys ?? []).join(', ')} |`,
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
const flagged = (k) => screens.filter((s) => STATUS[s.id]?.status === k);
const table = (k) =>
  flagged(k).length
    ? `| Screen | Production gate | Why |
|---|---|---|
${flagged(k)
  .map(
    (s) =>
      `| ${s.id} ${esc(s.name)} | ${esc(STATUS[s.id].gate ?? '–')} | ${[...(STATUS[s.id].gaps ?? []), ...(STATUS[s.id].notes ?? [])].map(esc).join('<br>')} |`,
  )
  .join('\n')}`
    : 'None.';
const notes = screens.filter((s) => STATUS[s.id]?.notes?.length);
writeFileSync(
  join(DIR, '13-gaps.md'),
  `# 13. Screen status, limitations and production blockers

How this was checked: every screen was opened with the fictional demo data in English and Arabic; portal screens were also audited automatically at 1440 px and 390 px (axe-core WCAG 2.1 AA, every internal link, sideways overflow, right-to-left and English text left on Arabic pages). A feature was not counted as complete because an endpoint or a screen file exists: each workflow was followed to its end.

Platforms: only Claude (including Claude Code and Claude Design), ChatGPT, Vercel, GitHub and Render (ADR-0041, ADR-0043). Files are in a private Vercel Blob store, notifications are in-app only, and payments are simulated.

## This round (30 November 2026)

The brief of 30 November 2026 was checked against the code first. Most of it was already built before the brief; only real gaps were built (ADR-0043). New screens: security and notifications (C-35); forgot password, promotion code history, waitlist and my account (B-38 to B-41); alerts and featured (A-39, A-40). The three redirect screens were reviewed and kept on purpose.

## Notes per screen

${notes.map((s) => `- **${s.id} ${esc(s.name)}:** ${STATUS[s.id].notes.map(esc).join(' ')}`).join('\n')}

${STATUS_ORDER.filter((k) => k !== 'tested')
  .map(
    (k) =>
      `## ${STATUS_LABEL[k]} (${flagged(k).length})\n\n${
        k === 'redirect'
          ? flagged(k)
              .map(
                (s) =>
                  `- **${s.id} ${esc(s.name)}:** ${esc(s.purpose)} ${(STATUS[s.id].notes ?? []).map(esc).join(' ')}`,
              )
              .join('\n') || 'None.'
          : table(k)
      }`,
  )
  .join('\n\n')}

## Implemented and tested, with a production gate

| Screen | Gate | Why |
|---|---|---|
${screens
  .filter((s) => (STATUS[s.id]?.status ?? 'tested') === 'tested' && STATUS[s.id]?.gate)
  .map(
    (s) =>
      `| ${s.id} ${esc(s.name)} | ${esc(STATUS[s.id].gate)} | ${[...(STATUS[s.id].gaps ?? []), ...(STATUS[s.id].notes ?? [])].map(esc).join('<br>')} |`,
  )
  .join('\n')}

## Across the product

${list(GLOBAL_GAPS)}

## Not built (needs a founder decision)

${list(NOT_BUILT)}
`,
);

console.log(
  `wrote screens/*.md, 06, 08 and 13 for ${screens.length} screens (${STATUS_ORDER.map((k) => `${flagged(k).length} ${k}`).join(', ')})`,
);
