// Browser smoke tests for the portals and the customer web build (phase 11, ADR-0033).
//
// Runs against locally started apps with the fictional seed data (pnpm db:seed):
//   API on 3000, business portal on 3001, admin console on 3002, and optionally the customer
//   web build served at WEB_URL. Uses Playwright when it is installed on the machine; it is not
//   a repository dependency. Usage: node tests/e2e/smoke.mjs
//
// Covers parts of T03 (role boundaries), T11 (Arabic RTL and English; no location permission
// prompt on load) and T12 (direct upload with server checks), plus security headers.
import { createRequire } from 'node:module';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  // CI sets E2E_REQUIRE_PLAYWRIGHT so a missing browser fails instead of passing silently.
  console.log('SKIP: Playwright is not installed on this machine');
  process.exit(process.env.E2E_REQUIRE_PLAYWRIGHT ? 1 : 0);
}

const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const BUSINESS = process.env.BUSINESS_URL ?? 'http://localhost:3001';
const ADMIN = process.env.ADMIN_URL ?? 'http://localhost:3002';
const WEB = process.env.WEB_URL;
const PASSWORD = process.env.SEED_PASSWORD ?? 'Local-Dev-Passw0rd!';

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', `${name}: ${error instanceof Error ? error.message : error}`]);
  }
}
const assert = (ok, message) => {
  if (!ok) throw new Error(message);
};

async function apiLogin(email) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: email, password: PASSWORD }),
  });
  const body = await res.json();
  assert(res.ok, `API sign-in for ${email} answered ${res.status}`);
  return body.tokens.accessToken;
}

async function myBusinesses(token) {
  const res = await fetch(`${API}/me/memberships`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const body = await res.json();
  return (body.items ?? [])
    .filter((m) => m.status === 'active' && m.business.status === 'approved')
    .map((m) => m.business.id);
}

const browser = await chromium.launch();
try {
  await check('security headers on both portals', async () => {
    for (const base of [BUSINESS, ADMIN]) {
      const res = await fetch(`${base}/sign-in`);
      for (const header of [
        'x-frame-options',
        'x-content-type-options',
        'content-security-policy',
      ]) {
        assert(res.headers.get(header), `${base} is missing ${header}`);
      }
      assert(
        res.headers.get('content-security-policy').includes("frame-ancestors 'none'"),
        `${base} allows framing`,
      );
    }
  });

  await check('Arabic is right to left and English left to right (T11)', async () => {
    const context = await browser.newContext({ locale: 'ar-AE' });
    const page = await context.newPage();
    await page.goto(`${BUSINESS}/sign-in`);
    const ar = await page.evaluate(() => [
      document.documentElement.lang,
      document.documentElement.dir,
    ]);
    assert(ar[0] === 'ar' && ar[1] === 'rtl', `Arabic page is ${ar.join('/')}`);
    await page.locator('header form button', { hasText: 'English' }).click();
    await page.waitForFunction(() => document.documentElement.dir === 'ltr');
    const en = await page.evaluate(() => document.documentElement.lang);
    assert(en === 'en', `English page lang is ${en}`);
    await context.close();
  });

  const ownToken = await apiLogin('owner.noor@example.test');
  const otherToken = await apiLogin('owner.lumiere@example.test');
  const own = (await myBusinesses(ownToken))[0];
  const other = (await myBusinesses(otherToken))[0];

  const context = await browser.newContext({ locale: 'en-AE' });
  const page = await context.newPage();
  await page.goto(`${BUSINESS}/sign-in`);
  await page.fill('input[name="identifier"]', 'owner.noor@example.test');
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('form:has(input[name="password"]) button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'), { timeout: 20000 });

  await check('an owner opens their own workspace', async () => {
    const res = await page.goto(`${BUSINESS}/business/${own}/finance`);
    assert(res && res.status() < 400, `own finance page answered ${res?.status()}`);
    assert(page.url().includes(own), `own finance page redirected to ${page.url()}`);
  });

  await check("an owner cannot open another business's workspace (T03)", async () => {
    assert(own && other && own !== other, 'seed data lacks two businesses');
    const res = await page.goto(`${BUSINESS}/business/${other}/finance`);
    const status = res?.status() ?? 0;
    const text = await page
      .locator('main')
      .innerText()
      .catch(() => '');
    assert(
      status === 404 ||
        status === 403 ||
        !page.url().includes(other) ||
        /not found|404/i.test(text),
      `another business's finance page answered ${status} at ${page.url()}`,
    );
  });

  await check(
    'an owner can start two-step sign-in and make an invitation link (ADR-0046)',
    async () => {
      await page.goto(`${BUSINESS}/business/${own}/account`);
      await page.click('section:has(#two-factor) button[type="submit"]');
      await page.waitForURL((u) => u.search.includes('setup=1'));
      const key = await page.locator('section:has(#two-factor) code').innerText();
      assert(/^[A-Z2-7]{32}$/.test(key.trim()), 'no authenticator key was shown');
      await page.goto(`${BUSINESS}/business/${own}/team`);
      const form = page.locator('form:has(#link-identifier)');
      await form.locator('#link-identifier').fill(`invitee-${Date.now()}@example.test`);
      await form.locator('input[name="permissions"][value="fulfillment"]').check();
      await form.locator('button[type="submit"]').click();
      const link = await page.locator('input[aria-label]').first().inputValue({ timeout: 10000 });
      assert(/\/join#[A-Za-z0-9_-]{40,}$/.test(link), `unexpected invitation link ${link}`);
      assert(!page.url().includes('#'), 'the invitation token reached the address bar');
    },
  );

  await check('a business document uploads straight to storage and is checked (T12)', async () => {
    const res = await fetch(`${API}/businesses`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ownToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        displayName: { en: 'Fictional Smoke Test', ar: 'اختبار' },
        modes: ['shop'],
      }),
    });
    const draft = (await res.json()).id;
    assert(draft, 'could not create a draft business');
    const dir = mkdtempSync(join(tmpdir(), 'jays-e2e-'));
    const file = join(dir, 'licence.pdf');
    writeFileSync(
      file,
      Buffer.concat([
        Buffer.from('%PDF-1.4\n'),
        Buffer.alloc(6 * 1024 * 1024, 0x20),
        Buffer.from('\n%%EOF\n'),
      ]),
    );
    const puts = [];
    page.on('request', (r) => r.method() === 'PUT' && puts.push(r.url()));
    await page.goto(`${BUSINESS}/business/${draft}/onboarding`);
    await page.setInputFiles('form.upload input[type="file"]', file);
    await page.click('form.upload button[type="submit"]');
    await page.waitForURL(/saved=document|error=/, { timeout: 30000 });
    assert(page.url().includes('saved=document'), `upload ended at ${page.url()}`);
    assert(puts.length === 1, `expected one browser PUT, saw ${puts.length}`);
  });

  // Last in the business checks: choosing a plan changes the business's billing state.
  await check(
    'an owner chooses a plan and pays its invoice with simulated money (ADR-0049)',
    async () => {
      await page.goto(`${BUSINESS}/business/${own}/billing`);
      await page.locator('h1', { hasText: 'Plan and billing' }).waitFor();
      assert(await page.getByText('Coming soon').count(), 'Enterprise is not shown as coming soon');
      await page.locator('section:has(#plans) form button[type="submit"]').first().click();
      await page.waitForURL(/done=|error=/, { timeout: 20000 });
      assert(/done=(chosen|activated)/.test(page.url()), `choosing a plan ended at ${page.url()}`);
      if (page.url().includes('done=chosen')) {
        await page
          .locator(
            'section:has(#open-invoice) form:not(:has(input[name="outcome"])) button[type="submit"]',
          )
          .click();
        await page.waitForURL(/done=payment|error=/, { timeout: 20000 });
        assert(page.url().includes('done=paymentSent'), `paying ended at ${page.url()}`);
      }
    },
  );
  await context.close();

  await check('the admin console needs an authenticator code (T03)', async () => {
    const ctx = await browser.newContext({ locale: 'en-AE' });
    const p = await ctx.newPage();
    const res = await p.goto(`${ADMIN}/admin/dashboard`);
    assert(
      new URL(p.url()).pathname.startsWith('/sign-in'),
      `dashboard without sign-in reached ${p.url()} (${res?.status()})`,
    );
    assert(
      (await p.locator('input[name="totpCode"]').count()) === 1,
      'no authenticator code field',
    );
    await p.fill('input[name="email"]', 'superadmin@admin.example.test');
    await p.fill('input[name="password"]', PASSWORD);
    await p.fill('input[name="totpCode"]', '000000');
    await p.click('form:has(input[name="totpCode"]) button[type="submit"]');
    await p.waitForLoadState('networkidle');
    assert(new URL(p.url()).pathname.startsWith('/sign-in'), `a wrong code reached ${p.url()}`);
    await ctx.close();
  });

  if (WEB) {
    await check('the customer web build opens without asking for location (T11)', async () => {
      const ctx = await browser.newContext({ locale: 'en-AE' });
      const p = await ctx.newPage();
      await p.addInitScript(() => {
        window.__geo = 0;
        const g = navigator.geolocation;
        if (g) {
          g.getCurrentPosition = () => {
            window.__geo += 1;
          };
          g.watchPosition = () => {
            window.__geo += 1;
            return 0;
          };
        }
      });
      await p.goto(WEB);
      await p.waitForLoadState('networkidle');
      const text = await p.locator('body').innerText();
      assert(text.trim().length > 0, 'the page is empty');
      assert((await p.evaluate(() => window.__geo)) === 0, 'location was requested on load');
      await ctx.close();
    });

    await check(
      'the card page mounts Stripe and keeps the secret out of the address bar (ADR-0040)',
      async () => {
        // Stripe.js and the payment config are faked here: no network call reaches Stripe.
        const fake = `window.__calls=[];window.Stripe=function(k,o){__calls.push(['init',k]);return{
        elements:function(e){__calls.push(['elements',e.clientSecret]);return{create:function(){var h={};return{
          mount:function(n){var i=document.createElement('input');i.setAttribute('aria-label','fake card');n.appendChild(i);setTimeout(function(){h.ready&&h.ready({})},20)},
          on:function(ev,f){h[ev]=f},destroy:function(){}}}}},
        confirmPayment:function(c){__calls.push(['confirm',c.confirmParams.return_url]);return Promise.resolve({paymentIntent:{status:'succeeded'}})}}};`;
        const p = await browser.newPage();
        await p.route('https://js.stripe.com/v3/', (r) =>
          r.fulfill({ contentType: 'text/javascript', body: fake }),
        );
        await p.route('**/v1/payments/config', (r) =>
          r.fulfill({
            contentType: 'application/json',
            body: JSON.stringify({
              provider: 'stripe',
              testMode: true,
              publishableKey: 'pk_test_smoke000000',
            }),
          }),
        );
        const id = '6f1c2c8e-1d2a-4f7b-9a51-0b7a1e2f3c4d';
        await p.goto(
          `${WEB}/pay#cs=pi_1Smoke_secret_Test&kind=order&id=${id}&amount=12500&lang=en`,
        );
        await p.waitForSelector('input[aria-label="fake card"]', { timeout: 20000 });
        assert(!p.url().includes('secret'), 'the client secret stayed in the address bar');
        await p.getByRole('button').filter({ hasText: 'Pay' }).first().click();
        await p.getByText('Payment sent').waitFor({ timeout: 5000 });
        const calls = await p.evaluate(() => window.__calls);
        assert(
          calls.some((c) => c[0] === 'elements' && c[1] === 'pi_1Smoke_secret_Test'),
          'no elements',
        );
        assert(
          calls.some((c) => c[0] === 'confirm' && c[1].endsWith(`/orders/${id}`)),
          'no confirm',
        );
        await p.close();
      },
    );
  }
} finally {
  await browser.close();
}

for (const [status, name] of results) console.log(`${status}  ${name}`);
process.exit(results.some(([s]) => s === 'FAIL') ? 1 : 0);
