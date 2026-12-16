/**
 * Hosted design-fidelity captures (final QA brief, section 6): one screenshot per approved JOIE
 * screen id (C-xx customer, B-xx business, A-xx admin) plus the screens still waiting for their
 * designs (M-*, X-*), taken from the DEPLOYED staging apps, so they can be paired with the
 * prototype renders (scripts/design-rebuild, /mnt/project-files/design-rebuild/prototype-renders).
 *
 *   PORTAL_URL=… BYPASS_…=… OPERATOR_SECRET_FILE=… PORTAL_STATE_FILE=… \
 *     node scripts/qa/design-capture.mjs /tmp/design-hosted [C-02 B-15 …]
 *
 * Access is the same as the other QA scans (scripts/qa/hosted-auth.mjs): demo portal tester plus
 * temporary Vercel bypass secrets. Read-only: it opens screens and the first record of each list;
 * it never submits a form, places an order, books, or resets anything. Customer screens are taken
 * at 390 x 844 (the prototype phone), portal screens at 1440 x 900. Each id gives <id>.jpg (first
 * screen) and <id>-full.jpg (whole page); results.json lists what was captured and what was not.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { HOSTED, URLS, enterPersona, hostedContext, withBypass } from './hosted-auth.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const OUT = process.argv[2] ?? '/tmp/design-hosted';
const only = process.argv.slice(3);
if (!HOSTED)
  throw new Error('set PORTAL_URL (hosted only; local captures use scripts/design-rebuild)');
mkdirSync(OUT, { recursive: true });
const want = (id) => only.length === 0 || only.includes(id);
const wantAny = (prefix) => only.length === 0 || only.some((id) => id.startsWith(prefix));
const results = [];
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

async function shoot(page, id, note = '') {
  await page.waitForLoadState('networkidle').catch(() => null);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${id}.jpg`, type: 'jpeg', quality: 72 });
  await page.screenshot({
    path: `${OUT}/${id}-full.jpg`,
    type: 'jpeg',
    quality: 60,
    fullPage: true,
  });
  results.push({ id, url: page.url(), captured: true, note });
  console.log(id, 'ok', new URL(page.url()).pathname);
}
const skip = (id, why) => {
  results.push({ id, captured: false, note: why });
  console.log(id, 'skipped:', why);
};

/** href of the first link on `path` whose address matches `pattern` (group 1 = the id). */
async function firstHref(page, base, path, pattern) {
  await page.goto(base + path, { waitUntil: 'networkidle' }).catch(() => null);
  const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
  for (const h of hrefs) {
    const m = h && h.match(pattern);
    if (m) return m[1] ?? m[0];
  }
  return null;
}

const browser = await chromium.launch();

// ---------- Signed out (Vercel bypass only, no portal session) ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-AE' });
  await withBypass(ctx);
  const page = await ctx.newPage();
  const go = async (id, base, path) => {
    if (!want(id)) return;
    try {
      await page.goto(base + path, { waitUntil: 'networkidle', timeout: 60_000 });
      await shoot(page, id, 'signed out');
    } catch (e) {
      skip(id, String(e.message).slice(0, 120));
    }
  };
  await go('C-01', URLS.web, '/');
  await go('C-13', URLS.web, '/auth');
  await go('C-15', URLS.web, '/auth/reset');
  await page.setViewportSize({ width: 1440, height: 900 });
  await go('B-01', URLS.business, '/sign-in');
  await go('B-02', URLS.business, '/register');
  await go('B-31', URLS.business, '/legal/merchant_terms');
  await go('A-01', URLS.admin, '/sign-in');
  await ctx.close();
}
for (const id of ['C-14', 'C-29', 'C-30'])
  if (want(id))
    skip(
      id,
      {
        'C-14': 'needs a live sign-in code sent to the demo customer; local capture only',
        'C-29': 'needs a real unsubscribe token from a sent message; local capture only',
        'C-30': 'card page appears only after placing an order; not placed on shared staging',
      }[id],
    );

const context = await hostedContext(browser, {
  viewport: { width: 390, height: 844 },
  locale: 'en-AE',
  serviceWorkers: 'block',
});

// ---------- Customer (390 x 844) ----------
if (wantAny('C-')) {
  const page = await context.newPage();
  await enterPersona(page, 'customer');
  const W = URLS.web;
  const go = async (id, path, clicks = []) => {
    if (!want(id)) return;
    if (!path) return skip(id, 'no record of this kind for the demo customer');
    try {
      await page.goto(W + path, { waitUntil: 'networkidle', timeout: 60_000 });
      await page.waitForTimeout(1200);
      for (const c of clicks) {
        if (c.radio !== undefined) await page.getByRole('radio').nth(c.radio).click();
        else await page.getByRole('button', { name: c, exact: false }).first().click();
        await page.waitForTimeout(1200);
      }
      await shoot(page, id);
    } catch (e) {
      skip(id, String(e.message).slice(0, 120));
    }
  };
  // Ids come from the screens themselves (the hosted scans never read demo passwords).
  const param = async (route, pattern, key) => {
    await page.goto(W + route, { waitUntil: 'networkidle' }).catch(() => null);
    await page.waitForTimeout(1500);
    const el = page.getByText(pattern).first();
    if (!(await el.count())) return null;
    await el.click().catch(() => null);
    await page.waitForTimeout(1500);
    const u = new URL(page.url());
    return key === '*' ? u.pathname + u.search : u.searchParams.get(key);
  };
  const productId = await param('/shop/search', /^AED \d/, 'product');
  const shopStore = await param('/shop', /^Shop the store$|^Visit store$/i, 'store');
  const servicePath = await param('/services/search', /^Book$|^AED \d/, '*');
  const venue = await param('/services/venues', /Studio|Salon|Lounge|Spa/, 'store');
  const order = await param('/orders', /#[0-9A-F]{8}/, 'order');
  const booking = await param(
    '/appointments',
    /^(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/,
    'booking',
  );
  const ticket = await param('/support', /· \d{1,2} [A-Z][a-z]{2} \d{4}/, 'ticket');
  let document = null;
  if (order) {
    await page.goto(`${W}/orders/detail?order=${order}`, { waitUntil: 'networkidle' });
    const doc = page.getByText(/receipt|invoice|tax document/i).first();
    if (await doc.count()) {
      await doc.click().catch(() => null);
      await page.waitForTimeout(1500);
      document = new URL(page.url()).searchParams.get('document');
    }
  }
  const book = servicePath && servicePath.startsWith('/services/book') ? servicePath : null;

  await go('C-02', '/shop');
  await go('C-03', '/shop/search');
  await go('C-04', shopStore && `/shop/store?store=${shopStore}`);
  await go('C-05', productId && `/shop/product?product=${productId}`);
  await go('C-06', '/wishlist');
  await go('C-07', '/cart');
  await go('C-08', '/checkout');
  await go('C-09', '/services');
  await go('C-10', '/services/search');
  await go('C-11', venue && `/services/store?store=${venue}`);
  await go('C-12', book);
  // Later booking steps only up to the details step: no hold is placed and nothing is booked.
  await go('C-12b', book, ['Continue']);
  await go('C-12c', book, ['Continue', { radio: 0 }]);
  await go('C-16', '/account');
  await go('C-17', '/orders');
  await go('C-18', order && `/orders/detail?order=${order}`);
  await go('C-19', '/appointments');
  await go('C-20', booking && `/appointments/detail?booking=${booking}`);
  await go('C-21', '/support');
  await go('C-22', '/support/new');
  await go('C-23', ticket && `/support/detail?ticket=${ticket}`);
  await go('C-24', document && `/documents/detail?document=${document}`);
  await go('C-25', '/notifications');
  await go('C-26', '/privacy');
  await go('C-27', '/legal');
  await go('C-28', '/legal/detail?kind=terms');
  await page.close();
}

// ---------- Business (hybrid business, 1440 x 900) ----------
if (wantAny('B-') || ['M-billing', 'M-ads', 'M-shopper'].some(want) || wantAny('X-')) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  const landed = await enterPersona(page, 'business_hybrid');
  const B = URLS.business;
  const bid = (landed.path.match(new RegExp(`/business/(${UUID})`)) ?? [])[1];
  const go = async (id, path, run) => {
    if (!want(id)) return;
    if (!path) return skip(id, 'no record of this kind for the demo business');
    try {
      await page.goto(B + path, { waitUntil: 'networkidle', timeout: 60_000 });
      if (run) await run(page);
      await shoot(page, id);
    } catch (e) {
      skip(id, String(e.message).slice(0, 120));
    }
  };
  if (!bid) {
    skip('B-*', `no business id in ${landed.path}`);
  } else {
    const b = `/business/${bid}`;
    const sub = (list, re) => firstHref(page, B, `${b}/${list}`, new RegExp(`${b}/${re}`));
    const product = await sub('products', `products/(${UUID})`);
    const order = await sub('orders', `orders/(${UUID})`);
    const booking = await sub('calendar?view=week', `calendar/(${UUID})`);
    const service = await sub('services', `services/(${UUID})`);
    const branch = await sub('services', `services/branches/(${UUID})`);
    const staff = await sub('staff', `staff/(${UUID})`);
    const doc = await sub('finance', `finance/documents/(${UUID})`);
    await go('B-04', '/business/gateway');
    await go('B-05', '/business/new');
    await go('B-06', `${b}/onboarding`);
    await go('B-08', `${b}/dashboard`);
    await go('B-09', `${b}/storefront`);
    await go('B-10', `${b}/products`);
    await go('B-11', `${b}/products/new`);
    await go('B-12', product && `${b}/products/${product}`);
    await go('B-13', `${b}/inventory`);
    await go('B-14', `${b}/delivery`);
    await go('B-15', `${b}/orders`);
    await go('B-16', order && `${b}/orders/${order}`);
    await go('B-17', `${b}/returns`);
    await go('B-18', `${b}/reviews`);
    await go('B-19', `${b}/calendar`);
    await go('B-19w', `${b}/calendar?view=week`);
    await go('B-19m', `${b}/calendar?view=month`);
    await go('B-20', booking && `${b}/calendar/${booking}`);
    await go('B-21', `${b}/services`);
    await go('B-22', service && `${b}/services/${service}`);
    await go('B-23', branch && `${b}/services/branches/${branch}`);
    await go('B-24', `${b}/services/home`);
    await go('B-25', `${b}/services/portfolio`);
    await go('B-26', `${b}/staff`);
    await go('B-27', staff && `${b}/staff/${staff}`);
    await go('B-28', `${b}/finance`);
    await go('B-29', doc && `${b}/finance/documents/${doc}`);
    await go('B-30', `${b}/team`);
    for (const [id, p] of [
      ['M-billing', 'billing'],
      ['M-ads', 'ads'],
      ['M-shopper', 'shopper'],
      ['X-promotions', 'promotions'],
      ['X-clients', 'clients'],
      ['X-waitlist', 'waitlist'],
      ['X-notifications', 'notifications'],
      ['X-settings', 'settings'],
      ['X-account', 'account'],
    ])
      await go(id, `${b}/${p}`);
  }
  await page.close();
}

// ---------- Admin (1440 x 900) ----------
if (wantAny('A-') || wantAny('M-') || wantAny('X-')) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterPersona(page, 'admin');
  const A = URLS.admin;
  const go = async (id, path) => {
    if (!want(id)) return;
    if (!path) return skip(id, 'no record of this kind on staging');
    try {
      await page.goto(A + path, { waitUntil: 'networkidle', timeout: 60_000 });
      await shoot(page, id);
    } catch (e) {
      skip(id, String(e.message).slice(0, 120));
    }
  };
  const sub = (list, re) => firstHref(page, A, `/admin/${list}`, new RegExp(`/admin/${re}`));
  const ids = {
    business: await sub('businesses', `businesses/(${UUID})`),
    product: await sub('products', `products/(${UUID})`),
    home:
      (await sub('home-services', `home-services/(${UUID})`)) ??
      (await sub('home-services?status=approved', `home-services/(${UUID})`)) ??
      (await sub('home-services?status=rejected', `home-services/(${UUID})`)),
    payment: await sub('finance/payments', `finance/payments/(${UUID})`),
    tax: await sub('finance/tax', `finance/tax/(${UUID})`),
    ticket: await sub('support', `support/(${UUID})`),
    legal: await sub('legal', `legal/(${UUID})`),
  };
  const list = [
    ['A-04', '/admin/dashboard'],
    ['A-05', '/admin/businesses'],
    ['A-06', ids.business && `/admin/businesses/${ids.business}`],
    ['A-07', '/admin/products'],
    ['A-08', ids.product && `/admin/products/${ids.product}`],
    ['A-09', '/admin/services'],
    ['A-10', '/admin/home-services'],
    ['A-11', ids.home && `/admin/home-services/${ids.home}`],
    ['A-12', '/admin/bookings'],
    ['A-13', '/admin/orders'],
    ['A-14', '/admin/finance'],
    ['A-15', '/admin/finance/payments'],
    ['A-16', ids.payment && `/admin/finance/payments/${ids.payment}`],
    ['A-17', '/admin/finance/refunds'],
    ['A-18', '/admin/finance/payouts'],
    ['A-19', '/admin/finance/disputes'],
    ['A-20', '/admin/finance/reconciliation'],
    ['A-21', '/admin/finance/earnings'],
    ['A-22', '/admin/finance/tax'],
    ['A-23', ids.tax && `/admin/finance/tax/${ids.tax}`],
    ['A-24', '/admin/support'],
    ['A-25', ids.ticket && `/admin/support/${ids.ticket}`],
    ['A-26', '/admin/reviews'],
    ['A-27', '/admin/notifications'],
    ['A-28', '/admin/content'],
    ['A-29', '/admin/legal'],
    ['A-30', ids.legal && `/admin/legal/${ids.legal}`],
    ['A-31', '/admin/operations'],
    ['A-32', '/admin/pilot'],
    ['A-33', '/admin/security'],
    ['M-plans', '/admin/monetization'],
    ['M-subscriptions', '/admin/monetization/subscriptions'],
    ['M-fees', '/admin/monetization/service-fees'],
    ['M-adsadmin', '/admin/monetization/ads'],
    ['M-revenue', '/admin/monetization/revenue'],
    ['M-shopperadmin', '/admin/monetization/shopper'],
    ['X-analytics', '/admin/analytics'],
    ['X-alerts', '/admin/alerts'],
    ['X-campaigns', '/admin/campaigns'],
    ['X-featured', '/admin/featured'],
    ['X-customers', '/admin/customers'],
    ['X-settings-admin', '/admin/settings'],
  ];
  for (const [id, path] of list) await go(id, path);
  await page.close();
}

await context.close();
await browser.close();
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
console.log(
  `captured ${results.filter((r) => r.captured).length}, not captured ${results.filter((r) => !r.captured).length}`,
);
