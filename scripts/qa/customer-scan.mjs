// Responsive, Arabic, console/network and accessibility scan of the customer web app (founder QA
// brief of 16 December 2026, sections 12, 13, 15 and 16). Same checks as portal-scan.mjs.
//
//   node scripts/qa/customer-scan.mjs <out-dir>
//   WEB_URL      customer web app (default http://localhost:8081)
//   API_URL      API base ending in /v1 (default http://localhost:3000/v1)
//   CREDENTIALS  demo-credentials.json; the first customer account is used
//   EXTRA_HEADERS JSON of headers for the web and API hosts (hosted runs)

import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { HOSTED, URLS, enterPersona, hostedContext, removeTester } from './hosted-auth.mjs';

const OUT = process.argv[2] ?? '/tmp/qa-customer';
const WEB = HOSTED ? URLS.web : (process.env.WEB_URL ?? 'http://localhost:8081');
const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const CREDS = HOSTED
  ? []
  : JSON.parse(readFileSync(process.env.CREDENTIALS ?? 'apps/api/demo-credentials.json', 'utf8'))
      .accounts;
const AXE = readFileSync(process.env.AXE, 'utf8');
const EXTRA = process.env.EXTRA_HEADERS ? JSON.parse(process.env.EXTRA_HEADERS) : {};
const WIDTHS = [320, 375, 390, 414, 430, 768, 820, 1024, 1280, 1440, 1920];
// CUSTOMER_EMAIL picks the demo customer (sign-ins are limited to 5 per account per 15 minutes).
const customer =
  CREDS.find((c) => c.email === process.env.CUSTOMER_EMAIL) ??
  CREDS.find((c) => c.role === 'customer');
mkdirSync(OUT, { recursive: true });

async function api(path, token, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...EXTRA,
      ...(init.headers ?? {}),
    },
  });
  return res.ok ? res.json() : null;
}

const browser = await chromium.launch();
let login = null;
let ids = {};
// Hosted (scripts/qa/hosted-auth.mjs): one tab, signed in as the demo customer through the
// portal; the ids come from the screens themselves (no demo passwords on hosted staging).
let shared = null;
if (HOSTED) {
  const context = await hostedContext(browser, { locale: 'en-AE', serviceWorkers: 'block' });
  const page = await context.newPage();
  await enterPersona(page, 'customer');
  const openFirst = async (route, pattern, param) => {
    await page.goto(WEB + route, { waitUntil: 'networkidle' }).catch(() => null);
    await page.waitForTimeout(1500);
    const el = page.getByText(pattern).first();
    if (!(await el.count())) return null;
    await el.click().catch(() => null);
    await page.waitForTimeout(1500);
    return new URL(page.url()).searchParams.get(param);
  };
  ids = {
    order: await openFirst('/orders', /#[0-9A-F]{8}/, 'order'),
    booking: await openFirst(
      '/appointments',
      /^(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/,
      'booking',
    ),
    ticket: await openFirst('/support', /· \d{1,2} [A-Z][a-z]{2} \d{4}/, 'ticket'),
    product: await openFirst('/shop/search', /^AED \d|د\.إ/, 'product'),
  };
  shared = { context, page };
} else {
  login = await api('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ identifier: customer.email, password: customer.password }),
  });
  const access = login?.accessToken ?? login?.tokens?.accessToken;
  if (!access) throw new Error('customer sign-in failed (rate limited?): wait a few minutes');
  const first = (x) => (Array.isArray(x) ? x[0] : (x?.items?.[0] ?? x?.data?.[0]));
  const order = first(await api('/orders', access));
  const booking = first(await api('/bookings', access));
  const ticket = first(await api('/support/tickets', access));
  const product = first(await api('/products?limit=1', null));
  ids = {
    order: order?.orderId ?? order?.id,
    booking: booking?.bookingId ?? booking?.id,
    ticket: ticket?.ticketId ?? ticket?.id,
    product: product?.productId ?? product?.id,
  };
}

const ROUTES = [
  ['/', false],
  ['/shop', false],
  ['/services', false],
  ['/shop/categories', false],
  ['/shop/brands', false],
  ['/shop/search', false],
  ['/services/categories', false],
  ['/services/venues', false],
  ['/services/search', false],
  ids.product ? [`/shop/product?product=${ids.product}`, false] : null,
  ['/legal', false],
  ['/cart', true],
  ['/wishlist', true],
  ['/saved-venues', true],
  ['/orders', true],
  ids.order ? [`/orders/detail?order=${ids.order}`, true] : null,
  ['/appointments', true],
  ids.booking ? [`/appointments/detail?booking=${ids.booking}`, true] : null,
  ['/account', true],
  ['/account/security', true],
  ['/notifications', true],
  ['/privacy', true],
  ['/support', true],
  ['/support/new', true],
  ids.ticket ? [`/support/detail?ticket=${ids.ticket}`, true] : null,
].filter(Boolean);

function layoutProbe(phone) {
  const vw = window.innerWidth;
  const issues = { overflow: 0, offscreen: [], smallTargets: [] };
  const label = (el) =>
    `${el.tagName.toLowerCase()}[${el.getAttribute('role') ?? ''}] "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
  const scrollsSideways = (el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (/(auto|scroll|hidden)/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1)
        return true;
    }
    return false;
  };
  for (const el of document.querySelectorAll('#root *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      if (!scrollsSideways(el) && issues.offscreen.length < 8) issues.offscreen.push(label(el));
    }
  }
  if (phone) {
    for (const el of document.querySelectorAll(
      '[role=button], a[href], [role=link], [role=tab], [role=radio], [role=checkbox], input, [tabindex="0"]',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < 24 || r.height < 24) {
        if (issues.smallTargets.length < 8)
          issues.smallTargets.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
  }
  issues.overflow = Math.max(0, document.documentElement.scrollWidth - vw);
  return issues;
}

function latinProbe() {
  const out = [];
  const w = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const t = n.textContent.trim();
    if (!t || !n.parentElement) continue;
    if (n.parentElement.closest('input,textarea,[lang=en]')) continue;
    if (/[A-Za-z]{3,}/.test(t) && !/[؀-ۿ]/.test(t)) out.push(t.slice(0, 80));
  }
  const dirEl = document.querySelector('#root [dir], #root [style*="direction"]');
  return {
    latin: out,
    rtl: getComputedStyle(document.querySelector('#root > div') ?? document.body).direction,
  };
}

const results = [];
// The first sign-in also opens the browser session (the API rate-limits sign-ins).
let carried = login?.refreshToken ?? login?.tokens?.refreshToken ?? null;
async function switchLanguage(page, want) {
  await page
    .goto(WEB + '/account', { waitUntil: 'networkidle', timeout: 30_000 })
    .catch(() => null);
  await page.waitForTimeout(800);
  const isAr = await page.evaluate(() =>
    document.getElementById('root')?.innerText.includes('الحساب'),
  );
  if ((want === 'ar') === isAr) return;
  await page
    .getByText(want === 'ar' ? 'Language' : 'اللغة', { exact: true })
    .first()
    .click()
    .catch(() => null);
  await page.waitForTimeout(1500);
}
for (const lang of ['en', 'ar']) {
  const context =
    shared?.context ??
    (await browser.newContext({
      locale: lang === 'ar' ? 'ar-AE' : 'en-AE',
      serviceWorkers: 'block',
      extraHTTPHeaders: EXTRA,
    }));
  const page = shared?.page ?? (await context.newPage());
  const consoleErrors = [];
  const failed = [];
  page.removeAllListeners('console');
  page.removeAllListeners('pageerror');
  page.removeAllListeners('response');
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text().slice(0, 200)));
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on(
    'response',
    (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.request().method()} ${r.url()}`),
  );
  // Signed-in pages: the refresh token goes where the web app keeps it (sessionStorage, ADR-0042).
  let signedIn = false;
  for (const [route, needsAuth] of ROUTES) {
    if (needsAuth && !signedIn && HOSTED) {
      signedIn = true;
      if (lang === 'ar') await switchLanguage(page, 'ar');
    }
    if (needsAuth && !signedIn) {
      // Sign in once per run (the API rate-limits sign-ins); the next language reuses the session.
      let refresh = carried;
      if (!refresh) {
        const fresh = await api('/auth/login', null, {
          method: 'POST',
          body: JSON.stringify({ identifier: customer.email, password: customer.password }),
        });
        refresh = fresh?.refreshToken ?? fresh?.tokens?.refreshToken;
      }
      if (!refresh) throw new Error('customer sign-in failed (rate limited?)');
      await page.goto(WEB + '/');
      await page.evaluate((t) => sessionStorage.setItem('jays.refreshToken', t), refresh);
      signedIn = true;
      // Signed-in screens follow the account's language: choose Arabic from the account page,
      // which saves it to the profile (QA F-BUG-002), and choose English again at the end.
      if (lang === 'ar') await switchLanguage(page, 'ar');
    }
    consoleErrors.length = 0;
    failed.length = 0;
    const row = { app: 'customer', lang, route, signedIn: needsAuth, widths: {} };
    await page.setViewportSize({ width: 390, height: 844 });
    const t0 = Date.now();
    await page
      .goto(WEB + route, { waitUntil: 'networkidle', timeout: 30_000 })
      .catch((e) => (row.loadError = String(e).slice(0, 120)));
    await page.waitForTimeout(800);
    row.loadMs = Date.now() - t0;
    // Signed-in users get their profile language; switch with the header button when needed.
    // Signed-out screens: the welcome header's language button (signed-in screens follow the
    // account language chosen above; the account page shows "العربية" as the current value).
    if (lang === 'ar' && !needsAuth) {
      const toggle = page.getByText('العربية', { exact: true }).first();
      if (await toggle.isVisible().catch(() => false)) {
        await toggle.click().catch(() => null);
        await page.waitForTimeout(500);
      }
    }
    row.url = page.url();
    row.heading = (
      await page
        .evaluate(() => document.getElementById('root')?.innerText.slice(0, 80))
        .catch(() => '')
    ).replace(/\s+/g, ' ');
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w <= 430 ? 844 : 900 });
      await page.waitForTimeout(120);
      const r = await page.evaluate(layoutProbe, w <= 430).catch(() => null);
      if (r && (r.overflow || r.offscreen.length || r.smallTargets.length)) row.widths[w] = r;
      if (w === 390 || w === 1440) {
        await page.addScriptTag({ content: AXE }).catch(() => null);
        row[`axe${w}`] = await page
          .evaluate(async () =>
            (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map(
              (x) => ({
                id: x.id,
                impact: x.impact,
                n: x.nodes.length,
                html: x.nodes[0]?.html?.slice(0, 160),
              }),
            ),
          )
          .catch(() => []);
        await page
          .screenshot({ path: `${OUT}/${lang}-${w}-${route.replace(/[^a-z]+/gi, '_')}.png` })
          .catch(() => null);
      }
    }
    if (lang === 'ar') row.arabic = await page.evaluate(latinProbe).catch(() => null);
    row.consoleErrors = [...consoleErrors];
    row.failed = [...failed];
    results.push(row);
    process.stderr.write('.');
  }
  if (lang === 'ar') await switchLanguage(page, 'en');
  carried = await page
    .evaluate(() => sessionStorage.getItem('jays.refreshToken'))
    .catch(() => null);
  if (!shared) await context.close();
}
if (shared && process.env.REMOVE_TESTER === '1') await removeTester(shared.context);
await browser.close();
writeFileSync(`${OUT}/results.json`, JSON.stringify({ ids, results }, null, 1));
console.log(`routes scanned: ${results.length}`, JSON.stringify(ids));
