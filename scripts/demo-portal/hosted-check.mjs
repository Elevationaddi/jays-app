// Hosted verification of the staging demo portal (ADR-0050), run from a Vercel Sandbox because the
// staging hosts are only reachable from there and from testers' browsers.
//
//   BYPASS_ADMIN, BYPASS_BUSINESS, BYPASS_WEB  Vercel "Protection Bypass for Automation" secrets
//                                              (created for the run, revoked afterwards)
//   OPERATOR_LABEL                             portal operator to create (default "Claude verification")
//   REMOVE_OPERATOR=1                          remove that operator at the end (default on)
//   OPERATOR_SECRET_FILE                       keep the operator's authenticator secret in this
//                                              file (mode 0600, never committed) and sign in with
//                                              it on later runs instead of first-time set-up
//   ENROLL_URL                                 a one-time tester enrolment link: enrol with it
//                                              (secret kept in OPERATOR_SECRET_FILE), then sign in
//   OPERATOR_SECRET                            the kept secret itself (instead of the file)
//   INVITE_LABEL                               after signing in, add a tester with this name and
//                                              print their one-time enrolment link
//   RESET=1                                    run the protected reset even when data exists
//   SETUP_ONLY=1                               stop after sign-in, invite and reset
//
// It needs an empty operator list (first-time set-up), enrols an operator with a computed TOTP
// code, loads demo data if the database has none, opens every persona on a laptop and a phone
// viewport, visits every tab, checks the switcher, checks that unauthorised access is refused,
// then runs the cross-role API flows in flows.mjs. Prints a JSON report on the last line.

import { chromium, devices } from 'playwright';
import { runFlows } from './flows.mjs';
import { freshTotp } from './totp.mjs';

const PORTAL = process.env.PORTAL_URL ?? 'https://jays-demo-portal.vercel.app';
const ADMIN = process.env.ADMIN_URL ?? 'https://jays-staging-admin.vercel.app';
const BUSINESS = process.env.BUSINESS_URL ?? 'https://jays-staging-business.vercel.app';
const WEB = process.env.WEB_URL ?? 'https://jays-staging-web.vercel.app';
const API = process.env.API_URL ?? 'https://jays-staging-api.vercel.app/v1';
const LABEL = process.env.OPERATOR_LABEL ?? 'Claude verification';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
// SHOTS=<dir> saves a JPEG of every page the run lands on (persona landing pages and tabs).
const SHOTS = process.env.SHOTS ?? null;
let shotPrefix = '';
async function shot(p, name) {
  if (!SHOTS) return;
  const { mkdir } = await import('node:fs/promises');
  await mkdir(SHOTS, { recursive: true });
  const slug = `${shotPrefix}${name}`.replace(/[^a-z0-9_-]+/gi, '-').replace(/-+$/, '');
  await p
    .screenshot({ path: `${SHOTS}/${slug}.jpg`, type: 'jpeg', quality: 60, fullPage: false })
    .catch(() => null);
}

const bypass = {
  [new URL(PORTAL).host]: process.env.BYPASS_ADMIN,
  [new URL(ADMIN).host]: process.env.BYPASS_ADMIN,
  [new URL(BUSINESS).host]: process.env.BYPASS_BUSINESS,
  [new URL(WEB).host]: process.env.BYPASS_WEB,
};

const report = { started: new Date().toISOString(), checks: [], flows: [] };
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
};
const ERROR_TEXT =
  /application error|something went wrong|could not be found|unexpected error|internal server error|staging backend unavailable/i;

async function withBypass(context) {
  // Only our own hosts are intercepted: intercepting every request (third-party scripts too)
  // made navigations time out from a Vercel Sandbox.
  await context.route(
    (url) => Boolean(bypass[url.host]),
    (route) => {
      const secret = bypass[new URL(route.request().url()).host];
      return route.continue({
        headers: { ...route.request().headers(), 'x-vercel-protection-bypass': secret },
      });
    },
  );
  // Redirects between the apps (portal -> app handoff) are not intercepted, so each host also
  // gets Vercel's bypass cookie up front.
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
// Cold starts on Hobby can take longer than Playwright's 30 s default.
{
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (opts) => {
    const c = await newContext(opts);
    c.setDefaultNavigationTimeout(90_000);
    c.setDefaultTimeout(60_000);
    return c;
  };
}

// 1. Without Vercel sign-in nothing is served (portal, business portal, customer app).
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  for (const [name, url] of [
    ['portal', `${PORTAL}/demo-portal`],
    ['business', `${BUSINESS}/business/gateway`],
    ['customer', `${WEB}/`],
    ['admin', `${ADMIN}/`],
  ]) {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => null);
    const finalUrl = page.url();
    const blocked =
      !res ||
      res.status() === 401 ||
      res.status() === 403 ||
      /vercel\.com\/(login|sso)/.test(finalUrl);
    check(
      `Unauthenticated visitor is stopped by Vercel sign-in: ${name}`,
      blocked,
      `${res?.status()} ${new URL(finalUrl).host}`,
    );
  }
  // The API refuses requests without the staging access header, and bogus handoff codes.
  // Plain fetch: Playwright's request context has hung on this call from a Vercel Sandbox.
  const api = await fetch(`${API}/staging/demo-portal/state`, {
    signal: AbortSignal.timeout(60_000),
  });
  check(
    'API refuses requests without the staging access header',
    api.status === 401,
    String(api.status),
  );
  await ctx.close();
}

// 2. Signed in to Vercel but not to the portal: no persona opens.
{
  const ctx = await browser.newContext();
  await withBypass(ctx);
  const page = await ctx.newPage();
  await page.goto(`${PORTAL}/demo-portal`);
  await page.goto(`${PORTAL}/demo-portal/go/admin`);
  check(
    'Without a portal sign-in, "open Administrator" goes back to the portal sign-in',
    new URL(page.url()).host === new URL(PORTAL).host && /demo-portal/.test(page.url()),
    page.url(),
  );
  await page.goto(`${BUSINESS}/demo/enter?code=${'x'.repeat(43)}`);
  const text = await page.textContent('body');
  check(
    'A made-up handoff code opens nothing in the business portal',
    !/dashboard/.test(page.url()) && !/\/business\/[0-9a-f-]{36}/.test(page.url()),
    `${page.url()} ${text?.slice(0, 80).replace(/\s+/g, ' ')}`,
  );
  await page.goto(`${ADMIN}/demo/enter?code=${'y'.repeat(43)}`);
  check(
    'A made-up handoff code opens nothing in the admin console',
    /sign-in|demo-portal|error/.test(page.url()),
    page.url(),
  );
  await ctx.close();
}

// 3. Portal operator: first-time set-up, enrolment with a TOTP code, sign-in.
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await withBypass(ctx);
const page = await ctx.newPage();
await page.goto(`${PORTAL}/`);
check('Portal address opens the portal', /\/demo-portal/.test(page.url()), page.url());
let secret;
const SECRET_FILE = process.env.OPERATOR_SECRET_FILE ?? null;
const { readFile, writeFile } = await import('node:fs/promises');
let saved =
  process.env.OPERATOR_SECRET ??
  (SECRET_FILE ? await readFile(SECRET_FILE, 'utf8').catch(() => null) : null);
if (process.env.ENROLL_URL) {
  await page.goto(process.env.ENROLL_URL, { waitUntil: 'networkidle' });
  saved = (await page.textContent('.secret'))?.replace(/\s+/g, '') ?? null;
  if (!saved) throw new Error('enrolment link did not show a secret');
  await page.fill('#code', await freshTotp(saved));
  await page.getByRole('button', { name: 'Confirm and sign in' }).click();
  await page.waitForURL(/\/demo-portal(\?|$)/);
  if (SECRET_FILE) await writeFile(SECRET_FILE, saved, { mode: 0o600 });
  check('Tester enrolment through a one-time link', true, LABEL);
  await page.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
}
const alreadyIn = await page
  .locator('#operators')
  .isVisible()
  .catch(() => false);
if (alreadyIn) {
  secret = saved?.trim();
} else if (
  await page
    .getByRole('heading', { name: 'First-time set-up' })
    .isVisible()
    .catch(() => false)
) {
  await page.fill('#label', LABEL);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL(/\/demo-portal\/enroll\//);
  secret = (await page.textContent('.secret'))?.replace(/\s+/g, '');
  await page.fill('#code', await freshTotp(secret));
  await page.getByRole('button', { name: 'Confirm and sign in' }).click();
  await page.waitForURL(/\/demo-portal(\?|$)/);
  if (SECRET_FILE) await writeFile(SECRET_FILE, secret, { mode: 0o600 });
  check('First-time set-up and authenticator enrolment', true, LABEL);
} else if (saved) {
  secret = saved.trim();
  await page.fill('#label', LABEL);
  await page.fill('#code', await freshTotp(secret));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForLoadState('networkidle');
  const inPortal = await page
    .locator('#operators')
    .isVisible()
    .catch(() => false);
  check('Sign-in with the authenticator code of the kept verification operator', inPortal);
  if (!inPortal) {
    console.log(JSON.stringify(report));
    process.exit(1);
  }
} else {
  check(
    'First-time set-up available',
    false,
    'an operator is already enrolled; this run cannot sign in',
  );
  console.log(JSON.stringify(report));
  process.exit(1);
}

if (process.env.INVITE_LABEL) {
  await page.goto(`${PORTAL}/demo-portal#operators`, { waitUntil: 'networkidle' });
  await page.fill('#new-label', process.env.INVITE_LABEL);
  await page.getByRole('button', { name: 'Add tester' }).click();
  await page.waitForURL(/invite=/);
  const link = (await page.locator('#operators .secret').textContent())?.trim();
  console.log(`INVITE ${link}`);
  check('Tester invited with a one-time enrolment link', Boolean(link), process.env.INVITE_LABEL);
}

// A wrong code is refused (and the right one, already used, is not replayed).
{
  const other = await browser.newContext();
  await withBypass(other);
  const p = await other.newPage();
  await p.goto(`${PORTAL}/demo-portal`);
  await p.fill('#label', LABEL);
  await p.fill('#code', '000000');
  await p.getByRole('button', { name: 'Sign in' }).click();
  await p.waitForLoadState('networkidle');
  const signedIn = await p
    .getByRole('heading', { name: 'Customer' })
    .isVisible()
    .catch(() => false);
  check('Portal refuses a wrong authenticator code', !signedIn, p.url());
  await other.close();
}

// 4. Demo data.
if (
  process.env.RESET === '1' ||
  (await page
    .getByText('The staging database has no demo data yet')
    .isVisible()
    .catch(() => false))
) {
  await page.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
  await page.fill('#confirm', 'reset-demo-data');
  const started = Date.now();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page
    .locator('.alert.success, .alert.error')
    .first()
    .waitFor({ timeout: 320_000 })
    .catch(() => null);
  const outcome = await page
    .locator('.alert.success, .alert.error')
    .first()
    .textContent()
    .catch(() => '');
  console.log(`reset: ${outcome}`);
  await page.goto(`${PORTAL}/demo-portal`);
  await shot(page, 'portal-after-reset');
  const loaded = !(await page.getByText('The staging database has no demo data yet').isVisible());
  check(
    'Protected reset loads the demo marketplace on hosted staging',
    loaded,
    `${Math.round((Date.now() - started) / 1000)} s`,
  );
} else {
  check('Demo data already loaded', true);
}
await shot(page, 'portal-home');
if (process.env.SETUP_ONLY === '1') {
  console.log(JSON.stringify(report));
  await browser.close();
  process.exit(0);
}

// 5. Every persona, on a laptop and a phone.
async function visit(p, url) {
  const res = await p.goto(url, { waitUntil: 'networkidle', timeout: 60_000 }).catch((e) => e);
  await p.waitForTimeout(800);
  await shot(p, new URL(url).pathname.replace(/\/business\/[0-9a-f-]{36}/, '') || 'home');
  // Visible text only: textContent also holds the page's inline scripts (translation strings).
  const body = (await p.innerText('body').catch(() => '')) ?? '';
  const status = res instanceof Error ? 0 : (res?.status() ?? 0);
  const bad = body.match(ERROR_TEXT)?.[0];
  return {
    ok: status > 0 && status < 400 && !bad,
    status: bad ? `${status} "${bad}"` : status,
    body,
  };
}

async function crawlLinks(p, origin, limit = 30) {
  const hrefs = await p.$$eval('nav a[href], aside a[href], header a[href]', (as) =>
    as.map((a) => a.href),
  );
  const seen = new Set();
  const out = [];
  for (const href of hrefs) {
    const u = new URL(href);
    if (u.origin !== origin || seen.has(u.pathname) || /sign-?out|logout|demo/.test(u.pathname))
      continue;
    seen.add(u.pathname);
    out.push(u.href);
    if (out.length >= limit) break;
  }
  const failed = [];
  for (const href of out) {
    const r = await visit(p, href);
    if (!r.ok) failed.push(`${new URL(href).pathname} (${r.status})`);
  }
  return { visited: out.length, failed };
}

const PERSONAS = [
  ['customer', WEB],
  ['business_product', BUSINESS],
  ['business_service', BUSINESS],
  ['business_hybrid', BUSINESS],
  ['admin', ADMIN],
  ['business_new', BUSINESS],
  ['customer_new', WEB],
];

for (const [label, device] of [
  ['laptop', { viewport: { width: 1366, height: 900 } }],
  ['phone', devices['iPhone 13']],
]) {
  const dctx = await browser.newContext({ ...device });
  await withBypass(dctx);
  await dctx.addCookies(await ctx.cookies(PORTAL));
  const p = await dctx.newPage();
  for (const [persona, appUrl] of PERSONAS) {
    if (ONLY && !ONLY.includes(persona)) continue;
    const name = `${persona} (${label})`;
    try {
      await p.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
      await p.click(`a.demo-tile[href="/demo-portal/go/${persona}"]`);
      await p.waitForURL((u) => u.origin === new URL(appUrl).origin, { timeout: 60_000 });
      await p.waitForLoadState('networkidle');
      await p.waitForTimeout(2500);
      shotPrefix = `${label}-${persona}-`;
      await shot(p, 'landing');
      const body = (await p.innerText('body')) ?? '';
      const url = new URL(p.url());
      let ok = !ERROR_TEXT.test(body);
      let detail = url.pathname;
      if (persona === 'customer') {
        ok &&= /Shop Products/.test(body) && /Book Services/.test(body);
        const tabs = [
          '/',
          '/orders',
          '/appointments',
          '/cart',
          '/wishlist',
          '/saved-venues',
          '/notifications',
          '/support',
          '/account',
        ];
        const failed = [];
        for (const t of tabs) {
          const r = await visit(p, WEB + t);
          if (!r.ok || /Sign in to|Log in/i.test(r.body.slice(0, 400))) failed.push(t);
        }
        ok &&= failed.length === 0;
        detail += `; tabs ${tabs.length - failed.length}/${tabs.length}${failed.length ? ` failed ${failed.join(',')}` : ''}`;
      } else if (persona === 'customer_new') {
        ok &&= /register|create|sign up|welcome/i.test(body + url.pathname);
      } else if (persona === 'business_new') {
        ok &&= /gateway|onboarding|create/i.test(url.pathname + body.slice(0, 2000));
      } else {
        ok &&=
          persona === 'admin'
            ? !/sign-in/.test(url.pathname)
            : /\/business\/[0-9a-f-]{36}\//.test(url.pathname);
        const crawl = await crawlLinks(p, url.origin);
        ok &&= crawl.failed.length === 0 && crawl.visited > 3;
        detail += `; tabs ${crawl.visited - crawl.failed.length}/${crawl.visited}${crawl.failed.length ? ` failed ${crawl.failed.join(', ')}` : ''}`;
        if (persona === 'business_hybrid') {
          const html = await p.content();
          ok &&= /Manage Products|Manage Services|workspace/i.test(html);
        }
      }
      // The switcher is present and "Return to Demo Portal" works from inside the app.
      const switcher = p
        .locator('.demo-switcher, [aria-label="Demo accounts"], [data-testid="demo-switcher"]')
        .first();
      const hasSwitcher = await switcher.count().then((n) => n > 0);
      ok &&= hasSwitcher;
      check(`Open ${name}`, ok, detail + (hasSwitcher ? '' : '; no switcher'));
    } catch (error) {
      check(
        `Open ${name}`,
        false,
        error instanceof Error ? error.message.split('\n')[0] : String(error),
      );
    }
  }
  // Return to portal and switch, from the business portal.
  try {
    await p.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
    await p.click('a.demo-tile[href="/demo-portal/go/business_product"]');
    await p.waitForURL((u) => u.origin === new URL(BUSINESS).origin);
    await p.locator('.demo-switcher summary').click();
    await p.getByRole('link', { name: 'Switch to Administrator' }).click();
    await p.waitForURL((u) => u.origin === new URL(ADMIN).origin, { timeout: 60_000 });
    await p.locator('.demo-switcher summary').click();
    await p.getByRole('link', { name: 'Switch to Customer' }).click();
    await p.waitForURL((u) => u.origin === new URL(WEB).origin, { timeout: 60_000 });
    await p.waitForTimeout(2500);
    await p.getByText('Demo', { exact: true }).first().click();
    await p.getByText('Return to Demo Portal').click();
    await p.waitForURL(/demo-portal/, { timeout: 60_000 });
    check(`Switcher: business -> admin -> customer -> portal (${label})`, true);
  } catch (error) {
    check(
      `Switcher: business -> admin -> customer -> portal (${label})`,
      false,
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    );
  }
  await dctx.close();
}

// 5b. Arabic: each app opens right-to-left in Arabic, on a phone.
if (!ONLY || ONLY.includes('arabic')) {
  const actx = await browser.newContext({ ...devices['iPhone 13'], locale: 'ar-AE' });
  await withBypass(actx);
  await actx.addCookies(await ctx.cookies(PORTAL));
  const p = await actx.newPage();
  for (const [persona, appUrl] of [
    ['customer', WEB],
    ['business_hybrid', BUSINESS],
    ['admin', ADMIN],
  ]) {
    try {
      await p.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
      await p.click(`a.demo-tile[href="/demo-portal/go/${persona}"]`);
      await p.waitForURL((u) => u.origin === new URL(appUrl).origin, { timeout: 60_000 });
      await p.waitForLoadState('networkidle');
      await p.waitForTimeout(2500);
      shotPrefix = `arabic-${persona}-`;
      await shot(p, 'landing');
      const dir = await p.evaluate(() => {
        const rtl = (el) => el && getComputedStyle(el).direction === 'rtl';
        // The customer app (React Native Web) mirrors each row itself and sets right-to-left
        // per text element rather than on the document.
        return (
          document.documentElement.dir === 'rtl' ||
          rtl(document.body) ||
          [...document.querySelectorAll('[dir="rtl"], div, span')].some(
            (el) => rtl(el) && /[\u0600-\u06FF]/.test(el.textContent ?? ''),
          )
        );
      });
      const body = (await p.innerText('body')) ?? '';
      const arabic = /[\u0600-\u06FF]{3,}/.test(body);
      check(
        `Arabic, right to left: ${persona} (phone)`,
        dir && arabic && !ERROR_TEXT.test(body),
        `${dir ? 'rtl' : 'ltr'}; ${arabic ? 'Arabic text' : 'no Arabic text'}`,
      );
    } catch (error) {
      check(
        `Arabic, right to left: ${persona} (phone)`,
        false,
        error instanceof Error ? error.message.split('\n')[0] : String(error),
      );
    }
  }
  shotPrefix = '';
  await actx.close();
}

// 6. Cross-role flows through the API with the same one-time codes the portal issues.
const webIndex = await (await ctx.request.get(`${WEB}/`)).text();
const bundlePath = webIndex.match(/src="(\/_expo\/static\/js\/web\/[^"]+\.js)"/)?.[1];
const bundle = bundlePath ? await (await ctx.request.get(WEB + bundlePath)).text() : '';
const stagingToken =
  bundle.match(/["']x-staging-access["']\s*:\s*["']([A-Za-z0-9_-]{32,})["']/)?.[1] ??
  bundle.match(
    /EXPO_PUBLIC_STAGING_ACCESS_TOKEN["']?\s*[:=]\s*["']([A-Za-z0-9_-]{32,})["']/,
  )?.[1] ??
  null;
check('Found the staging access header the customer app uses', !!stagingToken);

async function login(persona) {
  const res = await ctx.request.get(`${PORTAL}/demo-portal/go/${persona}`, {
    maxRedirects: 0,
    headers: { referer: `${PORTAL}/demo-portal`, 'sec-fetch-site': 'same-origin' },
  });
  const location = res.headers()['location'] ?? '';
  const code = decodeURIComponent(location.match(/code=([^&#]+)/)?.[1] ?? '');
  const app = location.startsWith(WEB)
    ? 'customer'
    : location.startsWith(BUSINESS)
      ? 'business'
      : 'admin';
  if (!code) throw new Error(`no handoff for ${persona}: ${res.status()} ${location}`);
  const redeem = await fetch(`${API}/staging/demo-portal/handoffs/redeem`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-staging-access': stagingToken },
    body: JSON.stringify({ code, app }),
  });
  const body = await redeem.json();
  if (!redeem.ok) throw new Error(`redeem ${persona}: ${redeem.status} ${JSON.stringify(body)}`);
  // A code works once.
  const again = await fetch(`${API}/staging/demo-portal/handoffs/redeem`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-staging-access': stagingToken },
    body: JSON.stringify({ code, app }),
  });
  if (again.ok) throw new Error('a handoff code was accepted twice');
  return { token: body.tokens.accessToken, businessId: body.businessId };
}

if (stagingToken && (!ONLY || ONLY.includes('flows'))) {
  report.flows = await runFlows({ api: API, headers: { 'x-staging-access': stagingToken }, login });
  check('Handoff codes are single use', report.flows.length > 0);
}

// 7. Leave no operator behind: the founder enrols with the first-time set-up.
if (process.env.REMOVE_OPERATOR !== '0') {
  await page.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
  const remove = page.getByRole('button', { name: 'Remove my access' });
  if (await remove.count()) {
    await remove.click();
    await page.waitForLoadState('networkidle');
  }
  await page.goto(`${PORTAL}/demo-portal`, { waitUntil: 'networkidle' });
  check(
    'Verification operator removed; portal is back at first-time set-up',
    await page.getByRole('heading', { name: 'First-time set-up' }).isVisible(),
  );
}

await browser.close();
report.finished = new Date().toISOString();
console.log(JSON.stringify(report));
