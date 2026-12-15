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
  'B-14': { path: `${b}/delivery` },
  'B-15': { path: `${b}/orders` },
  'B-16': { path: `${b}/orders/${order?.id}` },
  'B-17': { path: `${b}/returns` },
  'B-18': { path: `${b}/reviews` },
  'B-19': { path: `${b}/calendar` },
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
  await page.screenshot({ path: `${OUT}/${sid}.png` });
  await page.screenshot({ path: `${OUT}/${sid}-full.png`, fullPage: true });
  console.log(sid, 'ok', s.path);
  await ctx.close();
}
await browser.close();
void app;
