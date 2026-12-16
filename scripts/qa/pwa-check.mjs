#!/usr/bin/env node
/**
 * Installable web app (PWA) and phone-size journey check for the customer app (QA brief section
 * 22). Runs in Chromium at 390 x 844 with touch and reports one line per check:
 * manifest and icons, installability (Chromium's own checks), service worker, session kept on
 * reload, browser back, offline start and recovery, optional update banner, and the phone
 * journeys (product to basket to checkout, service to booking times, account). It never claims a
 * physical device: this is a desktop browser emulating a phone.
 *
 *   WEB_URL      customer web app (default http://localhost:8081)
 *   API_URL      API base (default http://localhost:3000/v1)
 *   CREDENTIALS  demo-credentials.json (default apps/api/demo-credentials.json)
 *   EXTRA_HEADERS JSON headers for every request (hosted: Vercel bypass, staging access)
 *   UPDATE_SW    path to the served sw.js: when set, the check changes it to test the update banner
 *
 * Usage: node scripts/qa/pwa-check.mjs <out.json>
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
import { HOSTED, URLS, enterPersona, hostedContext, removeTester } from './hosted-auth.mjs';
const OUT = process.argv[2] ?? '/tmp/pwa-check.json';
const WEB = HOSTED ? URLS.web : (process.env.WEB_URL ?? 'http://localhost:8081');
const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const EXTRA = process.env.EXTRA_HEADERS ? JSON.parse(process.env.EXTRA_HEADERS) : {};
const CREDS = HOSTED
  ? []
  : JSON.parse(readFileSync(process.env.CREDENTIALS ?? 'apps/api/demo-credentials.json', 'utf8'))
      .accounts;
// CUSTOMER_EMAIL picks the demo customer (sign-ins are limited to 5 per account per 15 minutes).
const customer =
  CREDS.find((c) => c.email === process.env.CUSTOMER_EMAIL) ??
  CREDS.find((c) => c.role === 'customer');
const results = [];
const check = async (id, name, fn) => {
  try {
    const detail = await fn();
    results.push({ id, name, result: 'pass', detail: detail ?? '' });
  } catch (e) {
    results.push({ id, name, result: 'fail', detail: String(e?.message ?? e).slice(0, 300) });
  }
  const r = results.at(-1);
  console.log(
    `${r.result.toUpperCase().padEnd(4)} ${id} ${name}${r.detail ? ` (${r.detail})` : ''}`,
  );
};
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const rootText = (page) =>
  page.evaluate(() => document.getElementById('root')?.innerText ?? '').catch(() => '');
const waitText = async (page, re, ms = 15_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (re.test(await rootText(page))) return;
    await page.waitForTimeout(250);
  }
  throw new Error(
    `text ${re} not shown; screen: ${(await rootText(page)).slice(0, 120).replace(/\s+/g, ' ')}`,
  );
};

const browser = await chromium.launch();
const phone = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, locale: 'en-AE' };
const context = HOSTED
  ? await hostedContext(browser, phone)
  : await browser.newContext({ ...phone, extraHTTPHeaders: EXTRA });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await check(
  'PWA-01',
  'Manifest has name, start URL, standalone display and 192/512 icons',
  async () => {
    const res = await page.request.get(`${WEB}/manifest.webmanifest`);
    assert(res.ok(), `manifest ${res.status()}`);
    const m = await res.json();
    assert(m.name && m.short_name && m.start_url && m.display === 'standalone', 'missing fields');
    for (const size of ['192x192', '512x512']) {
      const icon = m.icons?.find((i) => i.sizes === size);
      assert(icon, `no ${size} icon`);
      const r = await page.request.get(new URL(icon.src, WEB).href);
      assert(
        r.ok() && /image\/png/.test(r.headers()['content-type'] ?? ''),
        `${size} icon ${r.status()}`,
      );
    }
    return `${m.name}, ${m.display}, theme ${m.theme_color}`;
  },
);

await page.goto(WEB + '/', { waitUntil: 'networkidle' });
await check('PWA-02', 'Service worker installs and controls the page after a reload', async () => {
  await page.waitForFunction(() => navigator.serviceWorker?.ready.then(() => true), null, {
    timeout: 20_000,
  });
  await page.reload({ waitUntil: 'networkidle' });
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  assert(controlled, 'page not controlled by the service worker');
  return 'active and controlling';
});

await check('PWA-03', 'Chromium finds no installability errors', async () => {
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert(installabilityErrors.length === 0, JSON.stringify(installabilityErrors));
  const manifest = await cdp.send('Page.getAppManifest');
  assert(!manifest.errors?.length, JSON.stringify(manifest.errors));
  await cdp.detach();
  return 'installable';
});

// Signed in: hosted through the demo portal tile, locally through the API, then handed to the
// app the way it keeps a session (sessionStorage, ADR-0042).
let refresh = null;
if (HOSTED) {
  await enterPersona(page, 'customer');
  refresh = await page.evaluate(() => sessionStorage.getItem('jays.refreshToken'));
} else {
  const login = await (
    await page.request.post(`${API}/auth/login`, {
      data: { identifier: customer.email, password: customer.password },
    })
  ).json();
  refresh = login?.refreshToken ?? login?.tokens?.refreshToken;
  await page.evaluate((t) => sessionStorage.setItem('jays.refreshToken', t), refresh);
}

await check(
  'PWA-04',
  'Session is kept when the page reloads (signed-in account screen)',
  async () => {
    assert(refresh, 'sign-in failed');
    await page.goto(WEB + '/account', { waitUntil: 'networkidle' });
    await waitText(page, /@demo\.jays\.example/);
    await page.reload({ waitUntil: 'networkidle' });
    await waitText(page, /@demo\.jays\.example/);
    return 'still signed in after reload';
  },
);

await check('PWA-05', 'A shared order link opens the order directly', async () => {
  const token = (await page.evaluate(() => sessionStorage.getItem('jays.refreshToken'))) ?? '';
  assert(token, 'no session');
  await page.goto(WEB + '/orders', { waitUntil: 'networkidle' });
  await waitText(page, /#[0-9A-F]{8}/);
  await page
    .getByText(/#[0-9A-F]{8}/)
    .first()
    .click();
  await page.waitForURL(/\/orders\/detail\?order=/, { timeout: 10_000 });
  const url = page.url();
  await page.reload({ waitUntil: 'networkidle' });
  await waitText(page, /Placed|تاريخ الطلب/);
  assert(page.url() === url, `address changed to ${page.url()}`);
  return new URL(url).pathname;
});

await check('PWA-06', 'Browser back returns to the previous screen', async () => {
  await page.goto(WEB + '/shop', { waitUntil: 'networkidle' });
  await waitText(page, /Shop|تسوّق/);
  await page.goto(WEB + '/cart', { waitUntil: 'networkidle' });
  await page.goBack({ waitUntil: 'networkidle' });
  assert(/\/shop$/.test(page.url()), `back went to ${page.url()}`);
  await waitText(page, /Search products and stores|ابحثي عن منتج أو متجر/);
  return 'cart -> back -> shop';
});

await check('PWA-07', 'Phone journey: product to basket to checkout', async () => {
  // The first product in search results, opened as a shopper would.
  await page.goto(WEB + '/shop/search', { waitUntil: 'networkidle' });
  // Product cards are buttons named "brand, title, price"; the price text itself may start with a
  // direction mark or a no-break space, so match the card by its name rather than its text.
  await page
    .getByRole('button', { name: /AED\s?\d|د\.إ/ })
    .first()
    .click({ timeout: 15_000 });
  await page.waitForURL(/\/shop\/product\?product=/, { timeout: 15_000 });
  const add = page.getByText(/^Add to basket|^أضيفي إلى السلة/).first();
  await add.waitFor({ timeout: 15_000 });
  await add.click();
  await page.waitForTimeout(1500);
  await page.goto(WEB + '/cart', { waitUntil: 'networkidle' });
  const checkout = page.getByText(/^Checkout ·|^إتمام الشراء ·/).first();
  await checkout.waitFor({ timeout: 15_000 });
  await checkout.click();
  await waitText(page, /Checkout|إتمام الشراء/);
  await page.waitForTimeout(800);
  return `basket checkout opened at ${new URL(page.url()).pathname}`;
});

await check('PWA-08', 'Phone journey: service to booking times', async () => {
  // The first service in search results, then its booking steps.
  await page.goto(WEB + '/services/search', { waitUntil: 'networkidle' });
  await page
    .getByText(/\d+ min|\d+ دقيقة/)
    .first()
    .click({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  if (!/\/services\/book/.test(page.url())) {
    await page
      .getByText(/^Book|^احجز/)
      .first()
      .click({ timeout: 15_000 });
  }
  await page.waitForURL(/\/services\/book\?/, { timeout: 15_000 });
  await waitText(page, /Date & time|Staff|التاريخ والوقت|المختص/);
  await waitText(
    page,
    /\d{1,2}:\d{2}|First free time|Next available|أول وقت متاح|أقرب موعد/,
    20_000,
  );
  return `${new URL(page.url()).pathname}: booking steps and times shown`;
});

await check(
  'PWA-09',
  'Starts offline from the installed shell and shows the offline notice',
  async () => {
    await page.goto(WEB + '/shop', { waitUntil: 'networkidle' });
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitText(page, /offline|غير متصل/i, 15_000);
    const text = await rootText(page);
    assert(text.length > 20, 'blank screen offline');
    return 'shell and offline notice shown';
  },
);

await check('PWA-10', 'Recovers when the network returns', async () => {
  await context.setOffline(false);
  const end = Date.now() + 15_000;
  while (Date.now() < end && /offline|غير متصل/i.test(await rootText(page)))
    await page.waitForTimeout(300);
  assert(!/offline|غير متصل/i.test(await rootText(page)), 'offline notice stayed');
  await page.reload({ waitUntil: 'networkidle' });
  await waitText(page, /Search products and stores|ابحثي عن منتج أو متجر/);
  return 'notice cleared, content reloads';
});

if (process.env.UPDATE_SW) {
  await check('PWA-11', 'Offers the new version when one is deployed', async () => {
    const original = readFileSync(process.env.UPDATE_SW, 'utf8');
    try {
      appendFileSync(process.env.UPDATE_SW, `\n// qa-update ${Date.now()}\n`);
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
      await waitText(page, /new version|إصدار جديد/i, 20_000);
    } finally {
      writeFileSync(process.env.UPDATE_SW, original);
    }
    return 'update banner shown';
  });
}

await check('PWA-12', 'No uncaught script errors during the run', async () => {
  assert(errors.length === 0, errors.slice(0, 3).join(' | '));
  return 'none';
});

writeFileSync(OUT, JSON.stringify({ web: WEB, at: new Date().toISOString(), results }, null, 2));
if (HOSTED && process.env.REMOVE_TESTER === '1') await removeTester(context);
await browser.close();
