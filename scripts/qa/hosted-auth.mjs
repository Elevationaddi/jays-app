/**
 * Hosted staging access for the QA scans (scripts/qa/*-scan.mjs, pwa-check.mjs). Staging is behind
 * Vercel sign-in and the demo portal (ADR-0050), so a scan run from a Vercel Sandbox:
 *   1. sends Vercel's "Protection Bypass for Automation" secret to our own hosts only,
 *   2. signs in to the demo portal as a tester (ENROLL_URL once, then OPERATOR_SECRET_FILE),
 *   3. opens each persona through its portal tile, exactly as a tester does.
 * No demo passwords are needed and nothing is reset.
 *
 *   PORTAL_URL, ADMIN_URL, BUSINESS_URL, WEB_URL   hosted addresses (staging defaults)
 *   BYPASS_ADMIN, BYPASS_BUSINESS, BYPASS_WEB      temporary bypass secrets (revoke afterwards)
 *   ENROLL_URL                                     one-time tester link (first run only)
 *   OPERATOR_LABEL                                 the tester's name in the portal
 *   OPERATOR_SECRET_FILE                           where the tester's authenticator secret is kept
 *                                                  (inside the sandbox only, mode 0600)
 *   PORTAL_STATE_FILE                              optional: keeps the portal session cookie so
 *                                                  later runs reuse it (the portal allows only 5
 *                                                  sign-ins per name per 15 minutes)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { freshTotp } from '../demo-portal/totp.mjs';

export const HOSTED = Boolean(process.env.PORTAL_URL);
export const URLS = {
  portal: process.env.PORTAL_URL ?? 'https://jays-demo-portal.vercel.app',
  admin: process.env.ADMIN_URL ?? 'https://jays-staging-admin.vercel.app',
  business: process.env.BUSINESS_URL ?? 'https://jays-staging-business.vercel.app',
  web: process.env.WEB_URL ?? 'https://jays-staging-web.vercel.app',
};
const bypass = {
  [new URL(URLS.portal).host]: process.env.BYPASS_ADMIN,
  [new URL(URLS.admin).host]: process.env.BYPASS_ADMIN,
  [new URL(URLS.business).host]: process.env.BYPASS_BUSINESS,
  [new URL(URLS.web).host]: process.env.BYPASS_WEB,
};

/** Adds the bypass header to our own hosts and warms the bypass cookie on each. */
export async function withBypass(context) {
  await context.route(
    (url) => Boolean(bypass[url.host]),
    (route) =>
      route.continue({
        headers: {
          ...route.request().headers(),
          'x-vercel-protection-bypass': bypass[new URL(route.request().url()).host],
        },
      }),
  );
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

/** A context signed in to the demo portal as the QA tester. */
export async function hostedContext(browser, options = {}) {
  const stateFile = process.env.PORTAL_STATE_FILE;
  const saved = stateFile ? await readFile(stateFile, 'utf8').catch(() => '') : '';
  const context = await browser.newContext({
    ...options,
    ...(saved ? { storageState: JSON.parse(saved) } : {}),
  });
  context.setDefaultNavigationTimeout(90_000);
  context.setDefaultTimeout(60_000);
  await withBypass(context);
  const page = await context.newPage();
  const file = process.env.OPERATOR_SECRET_FILE;
  const label = process.env.OPERATOR_LABEL ?? 'Claude QA fixes';
  let secret = file ? ((await readFile(file, 'utf8').catch(() => '')) || '').trim() : '';
  await page.goto(`${URLS.portal}/demo-portal`, { waitUntil: 'networkidle' });
  if (
    await page
      .locator('#operators')
      .isVisible()
      .catch(() => false)
  ) {
    await page.close();
    return context;
  }
  const submit = async (name) => {
    // Wait for the server action itself; navigating away early cancels the sign-in.
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST', { timeout: 60_000 }),
      page.getByRole('button', { name }).click(),
    ]);
    // The action answers with a client-side redirect: wait until it lands (signed in or refused).
    await page
      .waitForFunction(
        () => location.search.includes('error=') || document.querySelector('#operators'),
        null,
        { timeout: 30_000 },
      )
      .catch(() => null);
    const error = new URL(page.url()).searchParams.get('error');
    if (error) throw new Error(`demo portal sign-in refused: ${error}`);
  };
  if (!secret && process.env.ENROLL_URL) {
    await page.goto(process.env.ENROLL_URL, { waitUntil: 'networkidle' });
    secret = ((await page.textContent('.secret')) ?? '').replace(/\s+/g, '');
    if (!secret) throw new Error('the enrolment link showed no secret (already used?)');
    await page.fill('#code', await freshTotp(secret));
    await submit('Confirm and sign in');
    if (file) await writeFile(file, secret, { mode: 0o600 });
  } else {
    if (!secret) throw new Error('no ENROLL_URL and no kept OPERATOR_SECRET_FILE');
    await page.fill('#label', label);
    await page.fill('#code', await freshTotp(secret));
    await submit('Sign in');
  }
  await page.goto(`${URLS.portal}/demo-portal`, { waitUntil: 'networkidle' });
  if (
    !(await page
      .locator('#operators')
      .isVisible()
      .catch(() => false))
  )
    throw new Error('demo portal sign-in failed');
  if (stateFile)
    await writeFile(stateFile, JSON.stringify(await context.storageState()), { mode: 0o600 });
  await page.close();
  return context;
}

const APP_OF = (persona) =>
  persona.startsWith('customer') ? URLS.web : persona === 'admin' ? URLS.admin : URLS.business;

/** Opens a persona through its portal tile in `page`; returns where it landed. */
export async function enterPersona(page, persona) {
  await page.goto(`${URLS.portal}/demo-portal`, { waitUntil: 'networkidle' });
  await page.click(`a.demo-tile[href="/demo-portal/go/${persona}"]`);
  const origin = new URL(APP_OF(persona)).origin;
  await page.waitForURL(
    (u) => u.origin === origin && !/demo-enter|\/demo\/enter/.test(u.pathname),
    {
      timeout: 90_000,
    },
  );
  await page.waitForLoadState('networkidle').catch(() => null);
  return { base: origin, path: new URL(page.url()).pathname };
}

/** Leaves the portal: removes this tester (the founder re-invites testers when needed). */
export async function removeTester(context) {
  const page = await context.newPage();
  await page.goto(`${URLS.portal}/demo-portal`, { waitUntil: 'networkidle' });
  const remove = page.getByRole('button', { name: 'Remove my access' });
  if (await remove.count()) {
    await remove.click();
    await page.waitForLoadState('networkidle');
  }
  const gone = !(await page
    .locator('#operators')
    .isVisible()
    .catch(() => false));
  await page.close();
  return gone;
}
