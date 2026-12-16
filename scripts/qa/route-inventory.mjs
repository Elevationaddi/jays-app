// Route and interaction inventory generated from the application code (founder final-QA brief,
// 16 Dec 2026, sections 2 and 3). No crawler limits: every route file and every interactive element
// in the source is listed, so nothing depends on what a crawler happened to reach.
//
//   node scripts/qa/route-inventory.mjs [outDir=docs/qa]
//
// Writes:
//   route-inventory.csv        one row per route (admin, business, customer, portal), with its file,
//                              dynamic parameters, kind, whether any other code links to it, and counts
//                              of the interactive elements on the route's own file
//   interaction-inventory.csv  one row per interactive element (button, link, form, input, select,
//                              checkbox, upload, download/export, confirm dialog, pressable, switch ...)
//                              with its label key and handler, in the route file or a component it uses
//
// The label is the nearest translation key (tr/t('...')), aria-label or accessibilityLabel after the
// element. Elements inside shared components are listed once, under the component file, with the
// routes that import it.

import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, dirname, sep } from 'node:path';

const ROOT = new URL('../..', import.meta.url).pathname;
const OUT = process.argv[2] ?? join(ROOT, 'docs/qa');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name === 'dist' || name.startsWith('.'))
      continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

const csv = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// ---- Interactive elements -----------------------------------------------------------------------

const PATTERNS = [
  ['form', /<form\b/g],
  ['button', /<button\b/g],
  ['link', /<(?:Link|a)\b[^>]*\bhref=/g],
  ['upload', /<input\b[^>]*type=["']file["']/g],
  ['checkbox', /<input\b[^>]*type=["']checkbox["']/g],
  ['radio', /<input\b[^>]*type=["']radio["']/g],
  ['date/time input', /<input\b[^>]*type=["'](?:date|time|datetime-local)["']/g],
  ['search input', /<input\b[^>]*type=["']search["']/g],
  [
    'input',
    /<input\b(?![^>]*type=["'](?:hidden|file|checkbox|radio|date|time|datetime-local|search)["'])/g,
  ],
  ['select', /<select\b/g],
  ['textarea', /<textarea\b/g],
  ['details/disclosure', /<details\b/g],
  ['dialog', /<dialog\b|\bconfirm\(|ConfirmButton|ConfirmDialog/g],
  ['download/export', /\bdownload\b(?==|\s)|href=\{?[`'"][^`'"]*(?:export|download|\.csv|\.pdf)/g],
  [
    'pressable',
    /<(?:Pressable|TouchableOpacity|TouchableHighlight|Button|Cta|BackArrow|BackRow|BackHeader|ListRow|SearchTrigger|Heart)\b/g,
  ],
  ['text input', /<(?:TextInput|Field|CodeBoxes)\b/g],
  ['switch/checkbox/radio', /<(?:Switch|Toggle|Checkbox|Check|Radio|RadioCard)\b/g],
  [
    'chips/tabs/segment/picker',
    /<(?:ChipRow|Chips|UnderlineTabs|Tabs|ModeSegment|ModeSwitch|Picker|Stepper)\b/g,
  ],
  ['modal/sheet', /<Modal\b|BottomSheet|<Sheet\b/g],
];

function labelNear(src, at) {
  const win = src.slice(at, at + 700);
  const end = win.search(/<\/(?:button|Link|a|form|Pressable|select|label)>|\/>\s*\n\s*<(?!\/)/);
  const scope = end > 0 ? win.slice(0, end + 40) : win;
  const key =
    scope.match(/\b(?:tr|t)\(\s*[`'"]([^`'"]+)[`'"]/)?.[1] ??
    scope.match(/(?:aria-label|accessibilityLabel)=\{?\s*(?:(?:tr|t)\()?[`'"]([^`'"]+)/)?.[1] ??
    scope.match(/>\s*([A-Za-z][^<{]{2,40})</)?.[1]?.trim() ??
    '';
  const handler =
    scope.match(/\b(?:action|formAction)=\{([A-Za-z0-9_.]+)/)?.[1] ??
    scope.match(/\bonPress=\{\s*\(?\)?\s*=?>?\s*([A-Za-z0-9_.]+)/)?.[1] ??
    scope.match(/\bonClick=\{\s*\(?\)?\s*=?>?\s*([A-Za-z0-9_.]+)/)?.[1] ??
    scope.match(/\bhref=\{?\s*[`'"]([^`'"]+)/)?.[1] ??
    scope.match(/\bname=["']([^"']+)/)?.[1] ??
    '';
  const type = scope.match(/\btype=["'](submit|button|reset)["']/)?.[1] ?? '';
  return { key, handler, type };
}

function elementsOf(file) {
  const src = readFileSync(file, 'utf8');
  const found = [];
  for (const [kind, re] of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) {
      const line = src.slice(0, m.index).split('\n').length;
      found.push({ kind, line, ...labelNear(src, m.index) });
    }
  }
  // An <input> that is also counted as a specific kind is listed once.
  return found.sort((a, b) => a.line - b.line);
}

// ---- Next.js apps (admin, business; the portal lives in admin) ----------------------------------

function nextRoutes(app, appDir) {
  const files = walk(appDir);
  const rows = [];
  for (const f of files) {
    const base = f.split(sep).pop();
    if (base !== 'page.tsx' && base !== 'route.ts') continue;
    let route =
      '/' +
      relative(appDir, dirname(f))
        .split(sep)
        .filter((s) => !/^\(.*\)$/.test(s))
        .join('/');
    route = route.replace(/\/$/, '') || '/';
    const params = [...route.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    const src = readFileSync(f, 'utf8');
    const kind =
      base === 'route.ts'
        ? /csv|export|download|pdf/i.test(route + src)
          ? 'download/export endpoint'
          : 'endpoint'
        : /redirect\(/.test(src) && src.length < 600
          ? 'redirect'
          : params.length
            ? 'detail (dynamic)'
            : 'page';
    rows.push({
      app: route.startsWith('/demo-portal') ? 'portal' : app,
      route,
      file: relative(ROOT, f),
      params: params.join(' '),
      kind,
      src,
    });
  }
  return rows;
}

// Routes entered from outside the app's own navigation, checked by hand (16 Dec 2026).
const EXTERNAL_ENTRY = {
  'business /demo/enter': 'demo portal handoff lands here',
  'business /join': 'staff invitation link built by apps/api invitations.service.ts',
};

function linkedFrom(appFiles, route) {
  // A route counts as linked when another file builds an href to it (dynamic parts as wildcards).
  const pattern = route
    .replace(/\[[^\]]+\]/g, '[^/\'"`?]+')
    .replace(/\//g, '\\/')
    .replace(/\$\{[^}]+\}/g, '[^/]+');
  const tail = route
    .split('/')
    .filter((s) => s && !s.startsWith('['))
    .slice(-1)[0];
  if (!tail) return 'root';
  const re = new RegExp(`[\`'"/]${tail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[\`'"/?#]|$)`);
  void pattern;
  return appFiles.some((f) => (!f.route || f.route !== route ? re.test(f.src) : false))
    ? 'yes'
    : 'no';
}

const routes = [];
const interactions = [];

for (const [app, dir] of [
  ['admin', 'apps/admin/src/app'],
  ['business', 'apps/business/src/app'],
]) {
  const appDir = join(ROOT, dir);
  const all = walk(join(ROOT, dirname(dir))).map((f) => ({
    file: f,
    src: readFileSync(f, 'utf8'),
  }));
  for (const r of nextRoutes(app, appDir)) {
    const els = r.kind.includes('endpoint') ? [] : elementsOf(join(ROOT, r.file));
    const count = (k) => els.filter((e) => e.kind === k).length;
    routes.push({
      ...r,
      linked: EXTERNAL_ENTRY[`${app} ${r.route}`]
        ? `by design (${EXTERNAL_ENTRY[`${app} ${r.route}`]})`
        : r.kind.includes('endpoint')
          ? linkedFrom(all, r.route)
          : linkedFrom(
              all.filter((x) => x.file !== join(ROOT, r.file)),
              r.route,
            ),
      forms: count('form'),
      buttons: count('button'),
      links: count('link'),
      inputs:
        count('input') +
        count('select') +
        count('textarea') +
        count('checkbox') +
        count('radio') +
        count('date/time input') +
        count('search input'),
      uploads: count('upload'),
      exports: count('download/export'),
      dialogs: count('dialog') + count('details/disclosure'),
    });
    for (const e of els) interactions.push({ app: r.app, route: r.route, file: r.file, ...e });
  }
  // Shared components (listed once, with the routes that import them).
  for (const x of all) {
    if (!/\/components\//.test(x.file) || !x.file.endsWith('.tsx')) continue;
    const els = elementsOf(x.file);
    if (!els.length) continue;
    const name = x.file
      .split(sep)
      .pop()
      .replace(/\.tsx$/, '');
    const users = routes
      .filter((r) => r.app !== 'customer' && r.src && new RegExp(`\\b${name}\\b`).test(r.src))
      .map((r) => r.route);
    for (const e of els)
      interactions.push({
        app,
        route: users.length ? `component used by ${users.length} route(s)` : 'component',
        file: relative(ROOT, x.file),
        ...e,
      });
  }
}

// ---- Customer app (React Native Web; routes are the state machine's screens) --------------------

{
  const stateSrc = readFileSync(join(ROOT, 'apps/customer/src/state.ts'), 'utf8');
  const appSrc = readFileSync(join(ROOT, 'apps/customer/src/App.tsx'), 'utf8');
  const histSrc = readFileSync(join(ROOT, 'apps/customer/src/web-history.ts'), 'utf8');
  const priv =
    (histSrc.match(/PRIVATE_ROUTES[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? '').match(/'[^']+'/g) ?? [];
  const list =
    (stateSrc.match(/export type Route =([\s\S]*?);/)?.[1] ?? '').match(/'[^']+'/g) ?? [];
  const screensDir = join(ROOT, 'apps/customer/src/screens');
  const allCustomer = walk(join(ROOT, 'apps/customer/src')).map((f) => ({
    file: f,
    src: readFileSync(f, 'utf8'),
  }));
  for (const q of list) {
    const route = q.slice(1, -1);
    // Screen component rendered for this route in App.tsx.
    const block = appSrc.match(
      new RegExp(`case ${q.replace(/\//g, '\\/')}:[\\s\\S]*?return <([A-Za-z]+)`),
    );
    const screen =
      block?.[1] ??
      (route === '/welcome'
        ? 'WelcomeScreen'
        : route === '/auth'
          ? 'AuthScreen'
          : route === '/auth/verify'
            ? 'VerifyScreen'
            : route === '/auth/reset'
              ? 'ResetScreen'
              : 'ModeHome');
    const file = readdirSync(screensDir)
      .map((n) => join(screensDir, n))
      .find((p) => new RegExp(`(?:function|const)\\s+${screen}\\b`).test(readFileSync(p, 'utf8')));
    const navRefs = allCustomer.filter(
      (x) =>
        new RegExp(`route:\\s*${q.replace(/\//g, '\\/')}|${q.replace(/\//g, '\\/')}`).test(x.src) &&
        !/state\.ts$|web-history\.ts$|App\.tsx$/.test(x.file),
    ).length;
    const detailAction = {
      '/shop/product': 'openProduct',
      '/orders/detail': 'openOrder',
      '/appointments/detail': 'openBooking',
      '/support/detail': 'openTicket',
      '/support/new': 'newTicket',
      '/documents/detail': 'openDocument',
      '/legal/detail': 'openLegal',
      '/services/book': 'openService|startBooking',
      '/shop/store': 'openStore',
      '/services/store': 'openStore',
      '/unsubscribe': 'openUnsubscribe',
      '/pay': 'openPay',
      '/auth/verify': 'challenge',
      '/shop/search': "type: 'search'",
      '/services/search': 'searchServices',
    }[route];
    const actionRefs = detailAction
      ? allCustomer.filter(
          (x) => new RegExp(detailAction).test(x.src) && /screens|components/.test(x.file),
        ).length
      : 0;
    const els = file ? elementsOf(file) : [];
    routes.push({
      app: 'customer',
      route,
      file: file ? relative(ROOT, file) : '(App.tsx)',
      params: detailAction ? 'record id' : '',
      kind: priv.includes(q)
        ? 'link-only (email/payment link)'
        : detailAction
          ? 'detail (dynamic)'
          : 'page',
      linked: navRefs + actionRefs > 0 ? 'yes' : priv.includes(q) ? 'by design (link-only)' : 'no',
      forms: 0,
      buttons: els.filter((e) => e.kind === 'pressable').length,
      links: els.filter((e) => e.kind === 'chips/tabs/segment/picker').length,
      inputs: els.filter((e) => e.kind === 'text input' || e.kind === 'switch/checkbox/radio')
        .length,
      uploads: 0,
      exports: 0,
      dialogs: els.filter((e) => e.kind === 'modal/sheet').length,
      screen,
    });
  }
  const seen = new Set();
  for (const x of allCustomer) {
    if (!/\/(screens|components)\//.test(x.file) || !x.file.endsWith('.tsx') || seen.has(x.file))
      continue;
    seen.add(x.file);
    const used = routes
      .filter((r) => r.app === 'customer' && r.file === relative(ROOT, x.file))
      .map((r) => r.route);
    for (const e of elementsOf(x.file))
      interactions.push({
        app: 'customer',
        route: used.length ? used.join(' ') : 'component',
        file: relative(ROOT, x.file),
        ...e,
      });
  }
}

// Hosted evidence: HOSTED_RESULTS=a.jsonl,b.jsonl (qa-crawl results) marks each route with what the
// hosted crawl saw there (persona, pass, OK or its issues). Routes the crawl never reached stay blank.
const APP_OF_PERSONA = (p) =>
  p.startsWith('customer') ? 'customer' : p.startsWith('business') ? 'business' : p;
const routeRe = (route) =>
  new RegExp(
    `^${route
      .split('/')
      .map((seg) => (/^\[.+\]$/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|\\]/g, '\\$&')))
      .join('/')}/?$`,
  );
if (process.env.HOSTED_RESULTS) {
  const rows = process.env.HOSTED_RESULTS.split(',').flatMap((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l)),
  );
  for (const r of routes) {
    const re = routeRe(r.route);
    const seen = rows.filter(
      (x) =>
        APP_OF_PERSONA(x.persona) === (r.app === 'portal' ? 'admin' : r.app) &&
        re.test(x.path.split('?')[0]),
    );
    const bad = seen.filter(
      (x) =>
        x.status >= 400 ||
        x.status === 0 ||
        x.errorText ||
        x.pageErrors?.length ||
        x.apiFailures?.length ||
        x.interactions?.some((i) => !i.ok),
    );
    r.hosted = seen.length
      ? `${bad.length ? 'ISSUE' : 'OK'} ${[...new Set(seen.map((x) => `${x.persona}/${x.pass}`))].join(' ')}`
      : '';
    r.hostedClicks = seen.reduce((n, x) => n + (x.interactions?.length ?? 0), 0);
  }
}

mkdirSync(OUT, { recursive: true });
const RCOLS = [
  'app',
  'route',
  'kind',
  'params',
  'linked',
  'hosted',
  'hostedClicks',
  'forms',
  'buttons',
  'links',
  'inputs',
  'uploads',
  'exports',
  'dialogs',
  'file',
];
writeFileSync(
  join(OUT, 'route-inventory.csv'),
  [
    RCOLS.join(','),
    ...routes
      .sort((a, b) => (a.app + a.route).localeCompare(b.app + b.route))
      .map((r) => RCOLS.map((c) => csv(r[c])).join(',')),
  ].join('\n') + '\n',
);
const ICOLS = ['app', 'route', 'file', 'line', 'kind', 'type', 'key', 'handler'];
writeFileSync(
  join(OUT, 'interaction-inventory.csv'),
  [ICOLS.join(','), ...interactions.map((r) => ICOLS.map((c) => csv(r[c])).join(','))].join('\n') +
    '\n',
);
const by = (k) => routes.reduce((m, r) => ((m[r[k]] = (m[r[k]] ?? 0) + 1), m), {});
console.log(
  JSON.stringify(
    {
      routes: routes.length,
      byApp: by('app'),
      byKind: by('kind'),
      notLinked: routes
        .filter((r) => r.linked === 'no' || r.linked === false)
        .map((r) => `${r.app} ${r.route}`),
      interactions: interactions.length,
      interactionsByKind: interactions.reduce(
        (m, r) => ((m[r.kind] = (m[r.kind] ?? 0) + 1), m),
        {},
      ),
    },
    null,
    1,
  ),
);
