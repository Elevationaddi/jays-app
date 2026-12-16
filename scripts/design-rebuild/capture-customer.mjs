// Screenshots of the customer app (Expo web dev server) for each approved design screen id, so they
// can be compared side by side with the Claude Design prototype renders.
//
//   pnpm --filter @jays/customer start --web        # dev server on :8081 (exposes __jaysDispatch)
//   node scripts/design-rebuild/capture-customer.mjs apps/api/demo-credentials.json [C-02 C-05 …]
// Env: OUT_DIR (default /tmp/joie-capture), APP_URL (http://localhost:8081), LANG_CODE (en|ar),
//      CUSTOMER_EMAIL (customer.nina@demo.jays.example), VIEWPORT_W / VIEWPORT_H (390 x 844).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createApiClient } from '../../packages/api-client/dist/index.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const OUT = process.env.OUT_DIR ?? '/tmp/joie-capture';
const APP = process.env.APP_URL ?? 'http://localhost:8081';
const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const LANG = process.env.LANG_CODE ?? 'en';
const [credsFile, ...only] = process.argv.slice(2);
const accounts = JSON.parse(readFileSync(credsFile, 'utf8')).accounts;
const email = process.env.CUSTOMER_EMAIL ?? 'customer.nina@demo.jays.example';
const cust = accounts.find((a) => a.email === email);
mkdirSync(OUT, { recursive: true });

let token;
const api = createApiClient({ baseUrl: API, accessToken: () => token });
// Sign in once and keep the refresh token between runs (sign-in is rate limited).
const cache = `${OUT}/.session-${cust.email}.json`;
let tokens = null;
if (existsSync(cache)) {
  try {
    tokens = await api.refresh(JSON.parse(readFileSync(cache, 'utf8')).refreshToken);
  } catch {
    tokens = null;
  }
}
if (!tokens) {
  const login = await api.login(cust.email, cust.password);
  tokens = login.tokens ?? login.session?.tokens ?? login;
}
writeFileSync(cache, JSON.stringify({ refreshToken: tokens.refreshToken }), { mode: 0o600 });
token = tokens.accessToken;
const user = await api.me();
const products = (await api.products({ limit: 20 })).items;
const shopStores = (await api.stores({ mode: 'shop', limit: 20 })).items;
const venues = (await api.stores({ mode: 'services', limit: 20 })).items;
const orders = (await api.orders({ limit: 10 })).items;
const bookings = (await api.bookings({ scope: 'upcoming', limit: 10 })).items;
const past = (await api.bookings({ scope: 'past', limit: 10 })).items;
const docs = (await api.myDocuments({})).items;
let tickets = (await api.myTickets({ limit: 5 })).items;
// The support screens show one request, as in the prototype (local demo data only).
if (tickets.length === 0 && (only.length === 0 || only.some((id) => /C-2[13]/.test(id)))) {
  await api.openTicket({
    type: 'order',
    subject: 'Order tracking not updating',
    body: 'The tracking page has not changed since yesterday. Can you check with the store?',
    ...(orders[0] ? { orderId: orders[0].id } : {}),
  });
  tickets = (await api.myTickets({ limit: 5 })).items;
}
const venue = venues.find((v) => /Oud|Luma/.test(v.name.en)) ?? venues[0];
const store = shopStores.find((v) => /Oud/.test(v.name.en)) ?? shopStores[0];
let serviceId = null;
try {
  const svc = await api.searchServices({ limit: 5 });
  serviceId = svc.items[0]?.id ?? svc.items[0]?.serviceId;
  var serviceVenue = svc.items[0]?.venue?.id ?? svc.items[0]?.venueId ?? venue.id;
} catch {}
// GET /v1/services without a query fails on main (fixed separately); fall back to the venue.
if (!serviceId && venue) {
  const v = await api.venue(venue.id);
  const svc = v.services.find((x) => x.locationMode === 'both') ?? v.services[0];
  serviceId = svc?.id ?? null;
  serviceVenue = venue.id;
}

// The wishlist screen shows two saved products, as in the prototype.
if (only.length === 0 || only.includes('C-06')) {
  const w = await api.wishlist();
  if (w.items.length === 0) {
    for (const p of products.filter((x) => x.inStock).slice(0, 2)) await api.addToWishlist(p.id);
  }
}

// The basket screens need something in the basket: one in-stock item from two stores.
if (only.length === 0 || only.some((id) => ['C-07', 'C-08', 'C-30'].includes(id))) {
  const cart = await api.cart(null);
  if (cart.itemCount === 0) {
    const seen = new Set();
    for (const p of products) {
      if (seen.size >= 2 || seen.has(p.store.id) || !p.inStock) continue;
      const detail = await api.product(p.id);
      const v = detail.variants.find((x) => x.inStock);
      if (!v) continue;
      await api.putCartItem(v.id, 1, null);
      seen.add(p.store.id);
    }
  }
}

const base = [
  { type: 'setLocale', locale: LANG },
  { type: 'setEmirate', emirate: 'AUH' },
];
const signed = { type: 'signedIn', user, tokens };
const shop = { type: 'chooseMode', mode: 'shop' };
const svcs = { type: 'chooseMode', mode: 'services' };
const nav = (route) => ({ type: 'navigate', route });
const SCREENS = {
  'C-01': { signedIn: false, actions: [] },
  'C-02': { actions: [shop] },
  'C-03': { actions: [shop, { type: 'search', filters: {} }] },
  'C-04': { actions: [shop, { type: 'openStore', mode: 'shop', storeId: store?.id }] },
  'C-05': { actions: [shop, { type: 'openProduct', productId: products[0]?.id }] },
  'C-06': { actions: [shop, nav('/wishlist')] },
  'C-07': { actions: [shop, nav('/cart')] },
  'C-08': { actions: [shop, nav('/checkout')] },
  'C-09': { actions: [svcs] },
  'C-10': { actions: [svcs, { type: 'searchServices', filters: {} }] },
  'C-11': { actions: [svcs, { type: 'openStore', mode: 'services', storeId: venue?.id }] },
  'C-12': {
    actions: [svcs, { type: 'openService', venueId: serviceVenue ?? venue?.id, serviceId }],
  },
  // The later booking steps: Continue, pick the first free time, Continue again.
  'C-12b': {
    actions: [svcs, { type: 'openService', venueId: serviceVenue ?? venue?.id, serviceId }],
    clicks: ['Continue', { radio: 0 }],
  },
  'C-12c': {
    actions: [svcs, { type: 'openService', venueId: serviceVenue ?? venue?.id, serviceId }],
    clicks: ['Continue', { radio: 0 }, 'Continue'],
  },
  'C-12d': {
    actions: [svcs, { type: 'openService', venueId: serviceVenue ?? venue?.id, serviceId }],
    clicks: ['Continue', { radio: 0 }, 'Continue', 'Continue'],
  },
  'C-13': { signedIn: false, actions: [shop, nav('/auth')] },
  'C-14': {
    signedIn: false,
    actions: [
      shop,
      nav('/auth'),
      {
        // A display-only challenge: the verify screen needs one to render.
        type: 'challenge',
        challenge: {
          challengeId: '00000000-0000-4000-8000-000000000000',
          channel: 'email',
          destination: 'n***@demo.jays.example',
          expiresAt: new Date(Date.now() + 9 * 60_000).toISOString(),
          resendAvailableAt: new Date(Date.now() + 45_000).toISOString(),
          delivery: 'sent',
        },
      },
    ],
  },
  'C-15': { signedIn: false, actions: [shop, nav('/auth/reset')] },
  'C-16': { actions: [shop, nav('/account')] },
  'C-17': { actions: [shop, nav('/orders')] },
  'C-18': { actions: [shop, { type: 'openOrder', orderId: orders[0]?.id }] },
  'C-19': { actions: [svcs, nav('/appointments')] },
  'C-20': { actions: [svcs, { type: 'openBooking', bookingId: (bookings[0] ?? past[0])?.id }] },
  'C-21': { actions: [shop, nav('/support')] },
  'C-22': {
    actions: [shop, { type: 'newTicket', draft: { type: 'order', orderId: orders[0]?.id } }],
  },
  'C-23': { actions: [shop, { type: 'openTicket', ticketId: tickets[0]?.id }] },
  'C-24': { actions: [shop, { type: 'openDocument', documentId: docs[0]?.id, back: '/orders' }] },
  'C-25': { actions: [shop, nav('/notifications')] },
  'C-26': { actions: [shop, nav('/privacy')] },
  'C-27': { actions: [shop, nav('/legal')] },
  'C-28': { actions: [shop, { type: 'openLegal', kind: 'terms' }] },
  'C-29': { signedIn: false, actions: [{ type: 'openUnsubscribe', token: 'demo-token' }] },
  // The in-app card page, reached by placing an order from the seeded basket (local data only).
  'C-30': { actions: [shop, nav('/checkout')], clicks: ['Continue', 'Continue', '^Place order'] },
};
const ids = only.length ? only : Object.keys(SCREENS);
const browser = await chromium.launch();
for (const id of ids) {
  const s = SCREENS[id];
  const page = await browser.newPage({
    viewport: {
      width: Number(process.env.VIEWPORT_W ?? 390),
      height: Number(process.env.VIEWPORT_H ?? 844),
    },
  });
  await page.goto(APP, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => globalThis.__jaysDispatch, null, { timeout: 60000 });
  const actions = [...base, ...(s.signedIn === false ? [] : [signed]), ...s.actions];
  for (const a of actions) {
    await page.evaluate((x) => globalThis.__jaysDispatch(x), a);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(2500);
  for (const k of s.clicks ?? []) {
    if (typeof k === 'string' && k.startsWith('^'))
      await page.getByText(new RegExp(k)).last().click();
    else if (typeof k === 'string') await page.getByText(k, { exact: true }).last().click();
    else
      await page
        .getByText(/^\d{1,2}:\d{2}/)
        .nth(k.radio)
        .click();
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: `${OUT}/${id}${LANG === 'ar' ? '-ar' : ''}.png` });
  // Full-length capture: let the scroll view grow to its content.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('div')) {
      const cs = getComputedStyle(el);
      if (
        (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight
      ) {
        el.style.overflow = 'visible';
        el.style.flex = 'none';
        el.style.height = 'auto';
      }
    }
    document.body.style.height = 'auto';
    document.getElementById('root').style.height = 'auto';
  });
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 390, height: Math.min(Math.max(h, 844), 8000) });
  await page.waitForTimeout(300);
  await page.screenshot({
    path: `${OUT}/${id}${LANG === 'ar' ? '-ar' : ''}-full.png`,
    fullPage: true,
  });
  console.log(id, 'ok');
  await page.close();
}
await browser.close();
