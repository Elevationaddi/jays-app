// Screenshots of the business portal or admin console (Next.js dev servers) for each approved
// design screen id, to compare side by side with the Claude Design prototype renders.
//
//   node scripts/design-rebuild/capture-portal.mjs business apps/api/demo-credentials.json [B-08 …]
// Env: OUT_DIR (default /tmp/joie-capture), BUSINESS_URL (http://localhost:3001),
//      BUSINESS_EMAIL (owner.oud-orchid@demo.jays.example), API_URL (http://localhost:3000/v1).
// Signs in through the API and hands the tokens to the portal as its own session cookies (local
// demo accounts only).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createApiClient } from '../../packages/api-client/dist/index.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [app, credsFile, ...only] = process.argv.slice(2);
const OUT = process.env.OUT_DIR ?? '/tmp/joie-capture';
const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const BASE = process.env.BUSINESS_URL ?? 'http://localhost:3001';
const accounts = JSON.parse(readFileSync(credsFile, 'utf8')).accounts;
const email = process.env.BUSINESS_EMAIL ?? 'owner.oud-orchid@demo.jays.example';
const who = accounts.find((a) => a.email === email);
mkdirSync(OUT, { recursive: true });

let token;
const api = createApiClient({ baseUrl: API, accessToken: () => token });
const cache = `${OUT}/.session-${who.email}.json`;
let tokens = null;
if (existsSync(cache)) {
  try {
    tokens = await api.refresh(JSON.parse(readFileSync(cache, 'utf8')).refreshToken);
  } catch {
    tokens = null;
  }
}
if (!tokens) {
  const login = await api.login(who.email, who.password);
  tokens = login.tokens ?? login;
}
writeFileSync(cache, JSON.stringify({ refreshToken: tokens.refreshToken }), { mode: 0o600 });
token = tokens.accessToken;

const ms = (await api.memberships()).items;
const biz = ms.find((m) => m.status === 'active')?.business ?? ms[0]?.business;
const id = biz.id;
const safe = async (fn) => {
  try {
    return await fn();
  } catch {
    return null;
  }
};
const product = (await safe(() => api.merchantProducts(id, { limit: 5 })))?.items?.[0];
const order = (await safe(() => api.merchantOrders(id, { limit: 5 })))?.items?.[0];
const services = (await safe(() => api.services(id))) ?? [];
const branches = (await safe(() => api.branches(id))) ?? [];
const staff = (await safe(() => api.staff(id))) ?? [];
const docs = (await safe(() => api.businessDocuments(id, { limit: 5 })))?.items ?? [];
const today = new Date().toISOString().slice(0, 10);
const shift = (d, n) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const cal = await safe(() =>
  api.calendar(id, { from: shift(today, -14), to: shift(today, 14), limit: 200 }),
);
const booking =
  cal?.items?.find((x) => x.startAt.slice(0, 10) >= today && x.status === 'confirmed') ??
  cal?.items?.[0];

const b = `/business/${id}`;
// CAPTURE_DATE picks the calendar day (default: the first day with a confirmed appointment).
const calDate =
  process.env.CAPTURE_DATE ??
  (booking
    ? new Date(Date.parse(booking.startAt) + 4 * 3_600_000).toISOString().slice(0, 10)
    : today);
const day = `?date=${calDate}`;
const SCREENS = {
  'B-01': { path: '/sign-in', signedIn: false },
  'B-02': { path: '/register', signedIn: false },
  'B-04': { path: '/business/gateway' },
  'B-05': { path: '/business/new' },
  'B-06': { path: `${b}/onboarding` },
  'B-08': { path: `${b}/dashboard`, mode: 'services' },
  'B-08s': { path: `${b}/dashboard`, mode: 'shop' },
  'B-09': { path: `${b}/storefront` },
  'B-10': { path: `${b}/products` },
  'B-11': { path: `${b}/products/new` },
  'B-12': { path: `${b}/products/${product?.id}` },
  'B-13': { path: `${b}/inventory` },
  // Functional check: the + and − steppers change stock by one each way.
  'B-13s': {
    path: `${b}/inventory`,
    run: async (page) => {
      const value = async () => Number(await page.locator('.stepper strong').first().textContent());
      const before = await value();
      await Promise.all([
        page.waitForURL(/saved=1|error=/, { timeout: 30000 }),
        page.locator('.stepper button').nth(1).click(),
      ]);
      const up = await value();
      await page.goto(`${BASE}${b}/inventory`, { waitUntil: 'networkidle' });
      await Promise.all([
        page.waitForURL(/saved=1|error=/, { timeout: 30000 }),
        page.locator('.stepper button').first().click(),
      ]);
      const back = await value();
      console.log(`stock ${before} -> ${up} -> ${back}`);
      if (up !== before + 1 || back !== before) process.exitCode = 1;
    },
  },
  'B-14': { path: `${b}/delivery` },
  // Functional check: saving the zone cards unchanged succeeds.
  'B-14s': {
    path: `${b}/delivery`,
    run: async (page) => {
      await Promise.all([
        page.waitForURL(/saved=1|error=/, { timeout: 30000 }),
        page.click('button[form="zones"]'),
      ]);
      console.log('delivery save:', new URL(page.url()).search);
      if (!/saved=1/.test(page.url())) process.exitCode = 1;
    },
  },
  'B-15': { path: `${b}/orders` },
  'B-16': { path: `${b}/orders/${order?.id}` },
  'B-17': { path: `${b}/returns` },
  'B-18': { path: `${b}/reviews` },
  'B-19': { path: `${b}/calendar${day}` },
  'B-19w': { path: `${b}/calendar${day}&view=week` },
  'B-19m': { path: `${b}/calendar${day}&view=month` },
  // Functional check: block an hour from the calendar, see it, then remove it again.
  'B-19b': {
    path: `${b}/calendar${day}&panel=block`,
    run: async (page) => {
      await page.fill('#b-from', `${calDate}T13:00`);
      await page.fill('#b-to', `${calDate}T14:00`);
      await page.fill('#b-reason', 'Design check');
      await Promise.all([
        page.waitForURL(/saved=1|error=/, { timeout: 30000 }),
        page.click('form.cal-form button[type=submit]'),
      ]);
      await page.waitForLoadState('networkidle');
      console.log('after add:', new URL(page.url()).search);
      const added = await page.locator('.cal-block', { hasText: 'Design check' }).count();
      await page.screenshot({ path: `${OUT}/B-19b-added.png`, fullPage: true });
      if (added) {
        await page.goto(page.url().replace(/[?&]saved=1/, ''), { waitUntil: 'networkidle' });
        await Promise.all([
          page.waitForURL(/saved=1|error=/, { timeout: 30000 }),
          page.locator('.cal-block', { hasText: 'Design check' }).locator('button').click(),
        ]);
        await page.waitForLoadState('networkidle');
      }
      const left = await page.locator('.cal-block', { hasText: 'Design check' }).count();
      console.log(`block added: ${added}, after remove: ${left}`);
      if (added !== 1 || left !== 0) process.exitCode = 1;
    },
  },
  'B-20': { path: `${b}/calendar/${booking?.id}` },
  'B-21': { path: `${b}/services` },
  'B-22': { path: `${b}/services/${services[0]?.id}` },
  'B-23': { path: `${b}/services/branches/${branches[0]?.id}` },
  'B-24': { path: `${b}/services/home` },
  'B-25': { path: `${b}/services/portfolio` },
  'B-26': { path: `${b}/staff` },
  'B-27': { path: `${b}/staff/${staff[0]?.id}` },
  'B-28': { path: `${b}/finance` },
  'B-29': { path: `${b}/finance/documents/${docs[0]?.id}` },
  'B-30': { path: `${b}/team` },
  'B-31': { path: '/legal/merchant_terms', signedIn: false },
  // Monetization screens still waiting for their approved designs (JOIE system only).
  'M-billing': { path: `${b}/billing` },
  'M-ads': { path: `${b}/ads` },
  'M-shopper': { path: `${b}/shopper` },
  'X-promotions': { path: `${b}/promotions` },
  'X-clients': { path: `${b}/clients` },
  'X-waitlist': { path: `${b}/waitlist` },
  'X-notifications': { path: `${b}/notifications` },
  'X-settings': { path: `${b}/settings` },
  'X-account': { path: `${b}/account` },
};
const ids = only.length ? only : Object.keys(SCREENS);
const browser = await chromium.launch();
for (const sid of ids) {
  const s = SCREENS[sid];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (s.signedIn !== false) {
    const host = new URL(BASE).hostname;
    await ctx.addCookies([
      { name: 'jays_at', value: tokens.accessToken, domain: host, path: '/', httpOnly: true },
      { name: 'jays_rt', value: tokens.refreshToken, domain: host, path: '/', httpOnly: true },
      { name: 'jays_workspace', value: id, domain: host, path: '/' },
      ...(s.mode ? [{ name: 'workspace_mode', value: s.mode, domain: host, path: '/' }] : []),
    ]);
  }
  const page = await ctx.newPage();
  await page.goto(`${BASE}${s.path}`, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(1500);
  if (s.run) await s.run(page);
  await page.screenshot({ path: `${OUT}/${sid}.png` });
  await page.screenshot({ path: `${OUT}/${sid}-full.png`, fullPage: true });
  console.log(sid, 'ok', s.path);
  await ctx.close();
}
await browser.close();
void app;
