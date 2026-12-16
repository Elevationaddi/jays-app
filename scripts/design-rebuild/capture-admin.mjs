// Screenshots of the admin console (Next.js dev server) for each approved design screen id, to
// compare side by side with the Claude Design prototype renders.
//
//   node scripts/design-rebuild/capture-admin.mjs apps/api/demo-credentials.json [A-04 …]
// Env: OUT_DIR (default /tmp/joie-capture), ADMIN_URL (http://localhost:3002),
//      ADMIN_EMAIL (admin.superadmin@demo.jays.example), API_URL (http://localhost:3000/v1).
// Local demo accounts only: signs in through the API with the demo authenticator secret and hands
// the tokens to the console as its own session cookies.
import { createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createApiClient } from '../../packages/api-client/dist/index.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [credsFile, ...only] = process.argv.slice(2);
const OUT = process.env.OUT_DIR ?? '/tmp/joie-capture';
const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const BASE = process.env.ADMIN_URL ?? 'http://localhost:3002';
const email = process.env.ADMIN_EMAIL ?? 'admin.superadmin@demo.jays.example';
const who = JSON.parse(readFileSync(credsFile, 'utf8')).accounts.find((a) => a.email === email);
mkdirSync(OUT, { recursive: true });

/** RFC 6238 code for the demo account's authenticator secret. */
function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const c of secret.replace(/=+$/, '').toUpperCase()) {
    value = (value << 5) | alphabet.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

let token;
const api = createApiClient({ baseUrl: API, accessToken: () => token });
const cache = `${OUT}/.admin-session-${who.email}.json`;
let tokens = null;
if (existsSync(cache)) {
  try {
    tokens = await api.adminRefresh(JSON.parse(readFileSync(cache, 'utf8')).refreshToken);
  } catch {
    tokens = null;
  }
}
if (!tokens) tokens = (await api.adminLogin(who.email, who.password, totp(who.totpSecret))).tokens;
writeFileSync(cache, JSON.stringify({ refreshToken: tokens.refreshToken }), { mode: 0o600 });
token = tokens.accessToken;

const safe = async (fn) => {
  try {
    return await fn();
  } catch {
    return null;
  }
};
const first = async (fn) => (await safe(fn))?.items?.[0] ?? null;
const business = await first(() => api.adminBusinesses({ limit: 5 }));
const product =
  (await first(() => api.adminProducts({ limit: 5 }))) ??
  (await first(() => api.adminProducts({ status: 'live', limit: 5 })));
const home = await first(() => api.adminHomeServices({ limit: 5 }));
const payment = await first(() => api.adminPayments({ limit: 5 }));
const taxDoc = await first(() => api.adminTaxDocuments({ limit: 5 }));
const ticket = await first(() => api.adminTickets({ limit: 5 }));
let legal = await first(() => api.adminLegal());
// A fresh local database has no legal documents until the drafts are imported (local data only).
if (!legal) {
  await api.adminImportLegalDrafts().catch(() => {});
  legal = await first(() => api.adminLegal());
}

const SCREENS = {
  'A-01': { path: '/sign-in', signedIn: false },
  'A-04': { path: '/admin/dashboard' },
  'A-05': { path: '/admin/businesses' },
  'A-06': { path: `/admin/businesses/${business?.id}` },
  'A-07': { path: '/admin/products' },
  'A-08': { path: `/admin/products/${product?.id}` },
  'A-09': { path: '/admin/services' },
  'A-10': { path: '/admin/home-services' },
  'A-11': { path: `/admin/home-services/${home?.business?.id}` },
  'A-12': { path: '/admin/bookings' },
  'A-13': { path: '/admin/orders' },
  'A-14': { path: '/admin/finance' },
  'A-15': { path: '/admin/finance/payments' },
  'A-16': { path: `/admin/finance/payments/${payment?.id}` },
  'A-17': { path: '/admin/finance/refunds' },
  'A-18': { path: '/admin/finance/payouts' },
  'A-19': { path: '/admin/finance/disputes' },
  'A-20': { path: '/admin/finance/reconciliation' },
  'A-21': { path: '/admin/finance/earnings' },
  'A-22': { path: '/admin/finance/tax' },
  'A-23': { path: `/admin/finance/tax/${taxDoc?.id}` },
  'A-24': { path: '/admin/support' },
  'A-25': { path: `/admin/support/${ticket?.id}` },
  'A-26': { path: '/admin/reviews' },
  'A-27': { path: '/admin/notifications' },
  'A-28': { path: '/admin/content' },
  'A-29': { path: '/admin/legal' },
  'A-30': { path: `/admin/legal/${legal?.id}` },
  'A-31': { path: '/admin/operations' },
  'A-32': { path: '/admin/pilot' },
  'A-33': { path: '/admin/security' },
  // Monetization and other screens still waiting for their approved designs (JOIE system only).
  'M-plans': { path: '/admin/monetization' },
  'M-subscriptions': { path: '/admin/monetization/subscriptions' },
  'M-fees': { path: '/admin/monetization/service-fees' },
  'M-adsadmin': { path: '/admin/monetization/ads' },
  'M-revenue': { path: '/admin/monetization/revenue' },
  'M-shopperadmin': { path: '/admin/monetization/shopper' },
  'X-analytics': { path: '/admin/analytics' },
  'X-alerts': { path: '/admin/alerts' },
  'X-campaigns': { path: '/admin/campaigns' },
  'X-featured': { path: '/admin/featured' },
  'X-customers': { path: '/admin/customers' },
  'X-settings-admin': { path: '/admin/settings' },
};
const ids = only.length ? only : Object.keys(SCREENS);
const browser = await chromium.launch();
for (const sid of ids) {
  const s = SCREENS[sid];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (s.signedIn !== false) {
    const host = new URL(BASE).hostname;
    await ctx.addCookies([
      { name: 'jays_admin_at', value: tokens.accessToken, domain: host, path: '/', httpOnly: true },
      {
        name: 'jays_admin_rt',
        value: tokens.refreshToken,
        domain: host,
        path: '/',
        httpOnly: true,
      },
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
