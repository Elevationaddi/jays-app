// Hosted QA crawl of the staging demo (founder QA brief, 16 Dec 2026; docs/qa/README.md).
//
// Signs in to the demo portal as a tester operator, opens each persona through the portal's
// one-time handoff, then walks every page it can reach from that persona's navigation
// (breadth first, same origin), on each requested device and language. On every page it
// records: HTTP status, visible error text, console errors, uncaught page errors, failed API
// calls (4xx/5xx), horizontal overflow, buttons and links with no accessible name, load time,
// and the result of a safe interaction pass (tabs, view switches, filters, sort and
// open/close controls; nothing that saves, deletes or pays, which the scenarios cover).
//
//   BYPASS_ADMIN, BYPASS_BUSINESS, BYPASS_WEB   Vercel protection-bypass secrets (temporary)
//   OPERATOR_LABEL, OPERATOR_SECRET_FILE         the tester operator and its kept secret
//   ENROLL_URL                                    a one-time tester invite (first run only)
//   PERSONAS=customer,business_product,...        default: all five
//   PASSES=desktop-en,phone-en,phone-ar,tablet-en default: desktop-en,phone-ar
//   MAX_PAGES=60                                  per persona and pass
//   OUT=/tmp/qa                                   JSONL results + JPEG screenshots
//   HANDOFF_ONLY=<persona>                        print a one-time handoff URL and stop
//
// Results: $OUT/results.jsonl (one line per page), $OUT/summary.json.

/* global document, getComputedStyle, CSS */
import { chromium, devices } from 'playwright';
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { freshTotp } from './totp.mjs';

const PORTAL = process.env.PORTAL_URL ?? 'https://jays-demo-portal.vercel.app';
const ADMIN = process.env.ADMIN_URL ?? 'https://jays-staging-admin.vercel.app';
const BUSINESS = process.env.BUSINESS_URL ?? 'https://jays-staging-business.vercel.app';
const WEB = process.env.WEB_URL ?? 'https://jays-staging-web.vercel.app';
const LABEL = process.env.OPERATOR_LABEL ?? 'Claude QA';
const SECRET_FILE = process.env.OPERATOR_SECRET_FILE ?? null;
const OUT = process.env.OUT ?? '/tmp/qa';
const MAX_PAGES = Number(process.env.MAX_PAGES ?? 60);
const PERSONAS = (
  process.env.PERSONAS ?? 'customer,business_product,business_service,business_hybrid,admin'
).split(',');
const PASSES = (process.env.PASSES ?? 'desktop-en,phone-ar').split(',');

const APP_OF = {
  customer: WEB,
  customer_new: WEB,
  business_product: BUSINESS,
  business_service: BUSINESS,
  business_hybrid: BUSINESS,
  business_new: BUSINESS,
  admin: ADMIN,
};
const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  laptop: { viewport: { width: 1280, height: 800 } },
  tablet: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  phone: devices['iPhone 13'],
  small: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true },
};

const bypass = {
  [new URL(PORTAL).host]: process.env.BYPASS_ADMIN,
  [new URL(ADMIN).host]: process.env.BYPASS_ADMIN,
  [new URL(BUSINESS).host]: process.env.BYPASS_BUSINESS,
  [new URL(WEB).host]: process.env.BYPASS_WEB,
};
const OWN_HOSTS = new Set(Object.keys(bypass));
const API_HOST = 'jays-staging-api.vercel.app';

const ERROR_TEXT =
  /application error|something went wrong|could not be found|unexpected error|internal server error|staging backend unavailable|\bundefined\b|\bNaN\b|\[object Object\]|stack trace|TypeError|ReferenceError/i;
// Never clicked by the crawl: they change data, leave the app or end the session.
const UNSAFE =
  /delete|remove|cancel|refund|reject|suspend|approve|confirm|pay|place order|book now|submit|save|send|publish|sign out|log ?out|reset|deactivate|archive|accept|decline|complete|mark|no-show|block|issue|create|add|upload|export|download|clear|switch to|return to demo|حذف|إلغاء|تأكيد|حفظ|إرسال|دفع|تسجيل الخروج/i;
// Clicked and then undone (Escape) to prove they respond.
const SAFE =
  /^(day|week|month|today|next|previous|prev|back|more|less|show|hide|view|details|filter|filters|sort|all|open|close|menu|list|grid|calendar|tab|العربية|english|اليوم|الأسبوع|الشهر)/i;

await mkdir(`${OUT}/shots`, { recursive: true });
const results = [];
const record = async (row) => {
  results.push(row);
  await appendFile(`${OUT}/results.jsonl`, `${JSON.stringify(row)}\n`);
  const flags = [
    row.status >= 400 || row.status === 0 ? `HTTP ${row.status}` : '',
    row.errorText ? `text "${row.errorText}"` : '',
    row.pageErrors.length ? `${row.pageErrors.length} page errors` : '',
    row.consoleErrors.length ? `${row.consoleErrors.length} console errors` : '',
    row.apiFailures.length ? `API ${row.apiFailures.map((f) => f.status).join(',')}` : '',
    row.overflowX ? `overflow ${row.overflowX}px` : '',
    row.unnamed.length ? `${row.unnamed.length} unnamed controls` : '',
    row.interactions.filter((i) => !i.ok).length
      ? `${row.interactions.filter((i) => !i.ok).length} interaction failures`
      : '',
  ].filter(Boolean);
  console.log(
    `${flags.length ? 'ISSUE' : 'OK   '} ${row.pass} ${row.persona} ${row.path} ${row.ms}ms ${flags.join('; ')}`,
  );
};

async function withBypass(context) {
  await context.route(
    (url) => Boolean(bypass[url.host]),
    (route) =>
      route.continue({
        headers: {
          ...route.request().headers(),
          'x-vercel-protection-bypass': bypass[new URL(route.request().url()).host],
        },
      }),
  );
  const warm = await context.newPage();
  for (const [host, secret] of Object.entries(bypass)) {
    if (!secret) continue;
    await warm
      .goto(
        `https://${host}/robots.txt?x-vercel-protection-bypass=${secret}&x-vercel-set-bypass-cookie=samesitenone`,
      )
      .catch(() => null);
  }
  await warm.close();
}

const browser = await chromium.launch();
async function newContext(opts) {
  const c = await browser.newContext(opts);
  c.setDefaultNavigationTimeout(90_000);
  c.setDefaultTimeout(30_000);
  await withBypass(c);
  return c;
}

// Portal operator sign-in (tester invite on the first run, kept secret afterwards).
const opCtx = await newContext({ viewport: { width: 1366, height: 900 } });
const op = await opCtx.newPage();
let secret =
  process.env.OPERATOR_SECRET ??
  (SECRET_FILE ? await readFile(SECRET_FILE, 'utf8').catch(() => null) : null);
if (process.env.ENROLL_URL && !secret) {
  await op.goto(process.env.ENROLL_URL, { waitUntil: 'networkidle' });
  secret = (await op.textContent('.secret'))?.replace(/\s+/g, '') ?? null;
  if (!secret) throw new Error('the invite link showed no secret (used or expired?)');
  await op.fill('#code', await freshTotp(secret));
  await op.getByRole('button', { name: 'Confirm and sign in' }).click();
  await op.waitForURL(/\/demo-portal(\?|$)/);
  if (SECRET_FILE) await writeFile(SECRET_FILE, secret, { mode: 0o600 });
  console.log(`enrolled ${LABEL}`);
} else {
  await op.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
  if (
    !(await op
      .locator('#operators')
      .isVisible()
      .catch(() => false))
  ) {
    if (!secret) throw new Error('no operator secret and no ENROLL_URL');
    await op.fill('#label', LABEL);
    await op.fill('#code', await freshTotp(secret.trim()));
    await op.getByRole('button', { name: 'Sign in' }).click();
    await op.waitForLoadState('networkidle');
  }
}
if (
  !(await op
    .locator('#operators')
    .isVisible()
    .catch(() => false))
) {
  throw new Error('portal sign-in failed');
}
const portalCookies = await opCtx.cookies(PORTAL);

// A one-time handoff URL for a persona (what the portal tile redirects to).
async function handoffUrl(persona) {
  const res = await opCtx.request.get(`${PORTAL}/demo-portal/go/${persona}`, {
    maxRedirects: 0,
    headers: { referer: `${PORTAL}/demo-portal`, 'sec-fetch-site': 'same-origin' },
  });
  const location = res.headers()['location'];
  if (!location) throw new Error(`no handoff for ${persona}: ${res.status()}`);
  return location;
}

if (process.env.HANDOFF_ONLY) {
  for (const persona of process.env.HANDOFF_ONLY.split(',')) {
    console.log(`HANDOFF ${persona} ${await handoffUrl(persona)}`);
  }
  await browser.close();
  process.exit(0);
}

function normalise(u) {
  const url = new URL(u);
  url.hash = '';
  // One sample per detail route: ids collapse so /orders/<a> and /orders/<b> count once.
  return `${url.origin}${url.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id')}`;
}

async function inspect(p) {
  return p.evaluate(() => {
    const doc = document.documentElement;
    const overflowX = Math.max(0, doc.scrollWidth - doc.clientWidth);
    const unnamed = [];
    for (const el of document.querySelectorAll('button, a[href], [role="button"], input, select')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const name =
        el.getAttribute('aria-label') ||
        el.getAttribute('aria-labelledby') ||
        el.getAttribute('title') ||
        (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) ||
        el.closest('label')?.textContent ||
        el.getAttribute('placeholder') ||
        (el.tagName === 'INPUT' && ['submit', 'button'].includes(el.type) ? el.value : '') ||
        el.textContent ||
        el.querySelector('img[alt]')?.getAttribute('alt');
      if (!name || !name.trim()) unnamed.push(el.outerHTML.slice(0, 120));
    }
    const wide = [];
    if (overflowX > 2) {
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (
          r.right > doc.clientWidth + 2 &&
          r.width > 0 &&
          getComputedStyle(el).position !== 'fixed'
        )
          wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
        if (wide.length > 4) break;
      }
    }
    return {
      overflowX: overflowX > 2 ? overflowX : 0,
      wide,
      unnamed: unnamed.slice(0, 10),
      title: document.title,
      dir: doc.dir || getComputedStyle(document.body).direction,
      buttons: document.querySelectorAll('button, [role="button"]').length,
      links: document.querySelectorAll('a[href]').length,
    };
  });
}

async function safeInteractions(p, watch) {
  const out = [];
  const candidates = await p
    .locator('[role="tab"], button, [role="button"], summary, select')
    .all()
    .catch(() => []);
  let tried = 0;
  for (const el of candidates) {
    if (tried >= 12) break;
    const visible = await el.isVisible().catch(() => false);
    if (!visible) continue;
    const tag = await el.evaluate((n) => n.tagName.toLowerCase()).catch(() => '');
    const role = (await el.getAttribute('role').catch(() => null)) ?? '';
    const text = (
      (await el.innerText().catch(() => '')) ||
      (await el.getAttribute('aria-label').catch(() => '')) ||
      ''
    )
      .trim()
      .slice(0, 40);
    if (UNSAFE.test(text)) continue;
    if (tag === 'select') {
      const options = await el
        .locator('option')
        .allTextContents()
        .catch(() => []);
      if (options.length < 2) continue;
      tried++;
      const before = watch.snapshot();
      await el.selectOption({ index: 1 }).catch(() => null);
      await p.waitForTimeout(700);
      out.push({ control: `select "${options[1].slice(0, 30)}"`, ...watch.since(before) });
      continue;
    }
    if (role !== 'tab' && tag !== 'summary' && !SAFE.test(text)) continue;
    tried++;
    const before = watch.snapshot();
    const urlBefore = p.url();
    await el
      .click({ timeout: 5000 })
      .catch((e) => watch.note(`click failed: ${e.message.split('\n')[0]}`));
    await p.waitForTimeout(700);
    const result = { control: `${role || tag} "${text}"`, ...watch.since(before) };
    const body = (await p.innerText('body').catch(() => '')) ?? '';
    const bad = body.match(ERROR_TEXT)?.[0];
    if (bad) {
      result.ok = false;
      result.detail = `error text "${bad}" after click`;
    }
    out.push(result);
    await p.keyboard.press('Escape').catch(() => null);
    if (p.url() !== urlBefore) await p.goBack({ waitUntil: 'networkidle' }).catch(() => null);
  }
  return out;
}

function watcher(p) {
  const events = [];
  p.on('console', (m) => {
    if (m.type() === 'error') events.push({ kind: 'console', text: m.text().slice(0, 300) });
  });
  p.on('pageerror', (e) => events.push({ kind: 'pageerror', text: String(e).slice(0, 300) }));
  p.on('response', (r) => {
    const u = new URL(r.url());
    if (r.status() >= 400 && (u.host === API_HOST || OWN_HOSTS.has(u.host)))
      events.push({
        kind: 'api',
        status: r.status(),
        text: `${r.request().method()} ${u.pathname}`,
      });
  });
  p.on('requestfailed', (r) => {
    const u = new URL(r.url());
    if (OWN_HOSTS.has(u.host) || u.host === API_HOST)
      events.push({
        kind: 'failed',
        text: `${r.method()} ${u.pathname} ${r.failure()?.errorText}`,
      });
  });
  return {
    snapshot: () => events.length,
    note: (text) => events.push({ kind: 'note', text }),
    since(n) {
      const slice = events.slice(n);
      const bad = slice.filter((e) => e.kind !== 'console' || !/favicon|manifest/i.test(e.text));
      return {
        ok: !bad.some(
          (e) =>
            e.kind === 'pageerror' || (e.kind === 'api' && e.status >= 500) || e.kind === 'note',
        ),
        events: bad,
      };
    },
    all: events,
  };
}

for (const pass of PASSES) {
  const [deviceName, lang] = pass.split('-');
  for (const persona of PERSONAS) {
    const ctx = await newContext({
      ...DEVICES[deviceName],
      locale: lang === 'ar' ? 'ar-AE' : 'en-GB',
    });
    await ctx.addCookies(portalCookies);
    const p = await ctx.newPage();
    const watch = watcher(p);
    let origin;
    try {
      await p.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
      await p.click(`a.demo-tile[href="/demo-portal/go/${persona}"]`);
      await p.waitForURL((u) => u.origin === new URL(APP_OF[persona]).origin, { timeout: 90_000 });
      await p.waitForLoadState('networkidle');
      await p.waitForTimeout(2000);
      origin = new URL(p.url()).origin;
      if (lang === 'ar') {
        // Each app keeps its own language switch; use it when the locale alone did not switch.
        const body = (await p.innerText('body').catch(() => '')) ?? '';
        if (!/[؀-ۿ]{4,}/.test(body)) {
          const toggle = p.getByRole('button', { name: /العربية|Arabic/ }).first();
          if (await toggle.count()) await toggle.click().catch(() => null);
          else {
            const link = p.getByRole('link', { name: /العربية|Arabic/ }).first();
            if (await link.count()) await link.click().catch(() => null);
          }
          await p.waitForTimeout(1500);
        }
      }
    } catch (error) {
      await record({
        pass,
        persona,
        path: '(entry)',
        status: 0,
        ms: 0,
        errorText: String(error).slice(0, 200),
        pageErrors: [],
        consoleErrors: [],
        apiFailures: [],
        overflowX: 0,
        unnamed: [],
        interactions: [],
      });
      await ctx.close();
      continue;
    }

    const queue = [p.url()];
    const seen = new Set();
    let pages = 0;
    while (queue.length && pages < MAX_PAGES) {
      const url = queue.shift();
      const key = normalise(url);
      if (seen.has(key)) continue;
      seen.add(key);
      pages++;
      const mark = watch.snapshot();
      const t0 = Date.now();
      let status = 0;
      try {
        const res = await p.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
        status = res?.status() ?? 200;
      } catch (e) {
        watch.note(`navigation: ${String(e).split('\n')[0]}`);
      }
      await p.waitForTimeout(600);
      const ms = Date.now() - t0;
      const body = (await p.innerText('body').catch(() => '')) ?? '';
      const errorText = body.match(ERROR_TEXT)?.[0] ?? null;
      const facts = await inspect(p).catch(() => ({ overflowX: 0, unnamed: [], wide: [] }));
      const path = new URL(p.url()).pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id');
      const slug = `${pass}-${persona}${path}`.replace(/[^a-z0-9]+/gi, '-').slice(0, 120);
      await p
        .screenshot({ path: `${OUT}/shots/${slug}.jpg`, type: 'jpeg', quality: 55 })
        .catch(() => null);
      const loaded = watch.since(mark).events;
      // New links: nav first, then in-page links (detail pages).
      const hrefs = await p.$$eval('a[href]', (as) => as.map((a) => a.href)).catch(() => []);
      for (const h of hrefs) {
        try {
          const u = new URL(h);
          if (u.origin !== origin) continue;
          if (/sign-?out|logout|demo\/|demo-portal|\/legal\/|\.pdf$|download/i.test(u.pathname))
            continue;
          if (!seen.has(normalise(u.href))) queue.push(u.href);
        } catch {
          // not a URL
        }
      }
      const interactions = await safeInteractions(p, watch).catch((e) => [
        { control: 'pass', ok: false, detail: String(e).slice(0, 120) },
      ]);
      // Back on the page for the next navigation.
      await record({
        pass,
        persona,
        path,
        url: p.url(),
        status,
        ms,
        errorText,
        title: facts.title,
        dir: facts.dir,
        arabic: /[؀-ۿ]{4,}/.test(body),
        englishLeft:
          lang === 'ar'
            ? (body.match(/\b[A-Z][a-z]{3,}(?: [a-z]{3,}){2,}/g) ?? []).slice(0, 5)
            : [],
        pageErrors: loaded.filter((e) => e.kind === 'pageerror').map((e) => e.text),
        consoleErrors: loaded.filter((e) => e.kind === 'console').map((e) => e.text),
        apiFailures: loaded.filter((e) => e.kind === 'api' || e.kind === 'failed'),
        notes: loaded.filter((e) => e.kind === 'note').map((e) => e.text),
        overflowX: facts.overflowX,
        wide: facts.wide,
        unnamed: facts.unnamed,
        buttons: facts.buttons,
        links: facts.links,
        interactions,
        shot: `${slug}.jpg`,
      });
    }
    await ctx.close();
  }
}

const issues = results.filter(
  (r) =>
    r.status >= 400 ||
    r.status === 0 ||
    r.errorText ||
    r.pageErrors.length ||
    r.apiFailures.some((f) => f.status >= 500 || f.kind === 'failed') ||
    r.overflowX ||
    r.interactions.some((i) => !i.ok),
);
const summary = {
  finished: new Date().toISOString(),
  pages: results.length,
  issues: issues.length,
  byPersona: Object.fromEntries(
    PERSONAS.map((persona) => [persona, results.filter((r) => r.persona === persona).length]),
  ),
  interactions: results.reduce((n, r) => n + r.interactions.length, 0),
};
await writeFile(`${OUT}/summary.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));
await browser.close();
