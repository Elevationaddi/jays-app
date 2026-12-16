// Responsive, Arabic, console/network and accessibility scan of the business portal and admin
// console (founder QA brief of 16 December 2026, sections 12, 13, 15 and 16).
//
//   node scripts/qa/portal-scan.mjs <out-dir>
//   BIZ_URL, ADMIN_URL      portal addresses (default: local ports 3001 and 3002)
//   CREDENTIALS             demo-credentials.json written by the demo loader
//   PERSONAS                comma list of credential emails to scan (default: one of each kind)
//   MAX_PAGES               pages per persona (default 60)
//   LANGS                   en,ar (default both)
//   AXE                     path to axe.min.js
//   EXTRA_HEADERS           JSON of headers to send to the portal hosts (hosted runs)
//
// For every page: one load per language; then the viewport is resized through every width in the
// brief without reloading, and at each width it records sideways overflow, elements sticking out
// of the screen, and (phone widths) touch targets smaller than 24 px. axe-core runs at 390 px and
// 1440 px. Console errors, failed requests and the navigation time are recorded on each load.
// Writes results.json and a short summary to <out-dir>.

import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { totp } from '../demo-portal/totp.mjs';

import { HOSTED, URLS, enterPersona, hostedContext } from './hosted-auth.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const OUT = process.argv[2] ?? '/tmp/qa-scan';
const BIZ = process.env.BIZ_URL ?? 'http://localhost:3001';
const ADMIN = process.env.ADMIN_URL ?? 'http://localhost:3002';
const CREDS = HOSTED
  ? []
  : JSON.parse(readFileSync(process.env.CREDENTIALS ?? 'apps/api/demo-credentials.json', 'utf8'))
      .accounts;
const MAX_PAGES = Number(process.env.MAX_PAGES ?? 60);
const LANGS = (process.env.LANGS ?? 'en,ar').split(',');
const AXE = readFileSync(
  process.env.AXE ?? require.resolve('axe-core/axe.min.js', { paths: [process.cwd()] }),
  'utf8',
);
const EXTRA = process.env.EXTRA_HEADERS ? JSON.parse(process.env.EXTRA_HEADERS) : {};
const WIDTHS = [320, 375, 390, 414, 430, 768, 820, 1024, 1280, 1440, 1920];
const PHONE_MAX = 430;

const pick = (role) => CREDS.find((c) => c.role === role);
const DEFAULT_PERSONAS = [
  pick('business:products'),
  pick('business:services'),
  pick('business:hybrid'),
  pick('admin:superadmin'),
].filter(Boolean);
// Hosted: demo portal persona keys (business_product, business_service, business_hybrid, admin).
const personas = HOSTED
  ? (process.env.PERSONAS ?? 'business_product,business_service,business_hybrid,admin')
      .split(',')
      .map((key) => ({ role: key, email: '', key }))
  : process.env.PERSONAS
    ? process.env.PERSONAS.split(',').map((e) => CREDS.find((c) => c.email === e))
    : DEFAULT_PERSONAS;

mkdirSync(OUT, { recursive: true });
const results = [];

async function signIn(context, persona) {
  if (HOSTED) {
    const p = await context.newPage();
    const { base, path } = await enterPersona(p, persona.key);
    await p.close();
    const admin = base === new URL(URLS.admin).origin;
    return { base, start: path, prefix: admin ? '/admin/' : '/business/' };
  }
  const p = await context.newPage();
  if (persona.role.startsWith('admin')) {
    await p.goto(`${ADMIN}/sign-in`);
    await p.fill('input[name=email]', persona.email);
    await p.fill('input[name=password]', persona.password);
    await p.fill('input[name=totpCode]', totp(persona.totpSecret));
    await p.click('main button[type=submit]');
    await p.waitForURL(/\/admin\//, { timeout: 20_000 });
    await p.close();
    return { base: ADMIN, start: '/admin/dashboard', prefix: '/admin/' };
  }
  await p.goto(`${BIZ}/sign-in`);
  await p.fill('input[name=identifier]', persona.email);
  await p.fill('input[name=password]', persona.password);
  await p.click('main button[type=submit]');
  await p.waitForURL(/gateway|\/business\//, { timeout: 20_000 });
  await p.close();
  return { base: BIZ, start: '/business/gateway', prefix: '/business/' };
}

// Runs in the page: overflow, off-screen elements and small touch targets at the current width.
function layoutProbe(phone) {
  const vw = window.innerWidth;
  const doc = document.documentElement;
  const issues = { overflow: Math.max(0, doc.scrollWidth - vw), offscreen: [], smallTargets: [] };
  const scrollsSideways = (el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (/(auto|scroll|hidden)/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1)
        return true;
    }
    return false;
  };
  const label = (el) =>
    `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${
      el.className && typeof el.className === 'string'
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
        : ''
    } "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
  for (const el of document.querySelectorAll('main *, header *, nav *, aside *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.position === 'fixed') continue;
    // Content of a closed <details> (the staging demo switcher) keeps a box but is not shown.
    if (el.closest('details:not([open])') && !el.closest('summary')) continue;
    if ((r.right > vw + 1 || r.left < -1) && !scrollsSideways(el)) {
      if (issues.offscreen.length < 8) issues.offscreen.push(label(el));
    }
  }
  if (phone) {
    for (const el of document.querySelectorAll(
      'a[href], button, input:not([type=hidden]), select, [role=button], [role=tab]',
    )) {
      // A checkbox or radio inside (or named by) a label is targeted through the whole label.
      const lab =
        el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null);
      const r = (
        el.matches('input[type=checkbox], input[type=radio]') && lab ? lab : el
      ).getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Inline links inside a sentence are exempt (WCAG 2.5.8).
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
      if (r.width < 24 || r.height < 24) {
        if (issues.smallTargets.length < 8)
          issues.smallTargets.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
  }
  return issues;
}

// Visible text with no Arabic letters in an Arabic page (data such as names is filtered later).
function latinProbe() {
  const out = [];
  const root = document.body;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const t = n.textContent.trim();
    if (!t) continue;
    const el = n.parentElement;
    if (!el || el.closest('script,style,code,[translate=no],input,textarea,option,[lang=en]'))
      continue;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    if (/[A-Za-z]{3,}/.test(t) && !/[؀-ۿ]/.test(t)) out.push(t.slice(0, 80));
  }
  return { dir: document.documentElement.dir, lang: document.documentElement.lang, latin: out };
}

async function scanPersona(browser, persona) {
  const context = HOSTED
    ? await hostedContext(browser)
    : await browser.newContext({ extraHTTPHeaders: EXTRA });
  const { base, start, prefix } = await signIn(context, persona);
  const page = await context.newPage();
  const consoleErrors = [];
  const failed = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
  });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('favicon'))
      failed.push(`${r.status()} ${r.request().method()} ${r.url().replace(base, '')}`);
  });

  // Discover pages (desktop, English).
  await context.addCookies([{ name: 'lang', value: 'en', url: base }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  const seen = new Set();
  const queue = [start];
  const pages = [];
  while (queue.length && pages.length < MAX_PAGES) {
    const u = queue.shift();
    const key = u.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/\?.*$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      await page.goto(base + u, { waitUntil: 'networkidle', timeout: 30_000 });
    } catch {
      continue;
    }
    if (!page.url().startsWith(base + prefix)) continue;
    pages.push(u);
    const links = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
    for (const l of links) {
      if (!l || !l.startsWith(prefix) || /sign-out|logout|export|download|\.csv|\/demo/.test(l))
        continue;
      queue.push(l.split('#')[0]);
    }
  }

  for (const lang of LANGS) {
    await context.addCookies([{ name: 'lang', value: lang, url: base }]);
    for (const u of pages) {
      consoleErrors.length = 0;
      failed.length = 0;
      const row = { persona: persona.role, email: persona.email, lang, route: u, widths: {} };
      await page.setViewportSize({ width: 390, height: 844 });
      const t0 = Date.now();
      try {
        await page.goto(base + u, { waitUntil: 'networkidle', timeout: 30_000 });
      } catch (e) {
        row.loadError = String(e).slice(0, 120);
      }
      row.loadMs = Date.now() - t0;
      row.nav = await page
        .evaluate(() => {
          const n = performance.getEntriesByType('navigation')[0];
          return n
            ? { ttfb: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd) }
            : null;
        })
        .catch(() => null);
      row.errorText = await page
        .evaluate(() =>
          /application error|something went wrong|unexpected error|internal server error/i.test(
            document.body.innerText,
          ),
        )
        .catch(() => false);
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: w <= PHONE_MAX ? 844 : 900 });
        await page.waitForTimeout(80);
        const r = await page.evaluate(layoutProbe, w <= PHONE_MAX).catch(() => null);
        if (r && (r.overflow || r.offscreen.length || r.smallTargets.length)) row.widths[w] = r;
        if (w === 390 || w === 1440) {
          await page.addScriptTag({ content: AXE }).catch(() => null);
          const v = await page
            .evaluate(async () =>
              (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map(
                (x) => ({
                  id: x.id,
                  impact: x.impact,
                  n: x.nodes.length,
                  target: x.nodes[0]?.target?.join(' '),
                  html: x.nodes[0]?.html?.slice(0, 160),
                }),
              ),
            )
            .catch(() => []);
          row[`axe${w}`] = v;
        }
      }
      if (lang === 'ar') row.arabic = await page.evaluate(latinProbe).catch(() => null);
      row.consoleErrors = [...consoleErrors];
      row.failed = [...failed];
      results.push(row);
      process.stderr.write('.');
    }
  }
  await context.close();
}

const browser = await chromium.launch();
for (const persona of personas) {
  if (!persona) continue;
  try {
    await scanPersona(browser, persona);
  } catch (e) {
    results.push({ persona: persona.role, email: persona.email, fatal: String(e).slice(0, 300) });
  }
  process.stderr.write(`\n${persona.role} done\n`);
}
await browser.close();
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
console.log(`pages scanned: ${results.length}`);
