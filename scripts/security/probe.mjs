// Black-box security probe (docs/09-security-testing.md: T03 role boundaries, T12 rate limits,
// strict CORS, error hygiene) for a running API: local, CI or private staging. It only reads, uses
// fictional demo accounts, and tries wrong passwords only for a made-up address on the reserved
// `.example` domain, so no real account is locked.
//
//   API_URL            default http://localhost:3000/v1
//   CREDENTIALS_FILE   the demo credentials file (demo:load writes it, mode 0600; never in git)
//   BYPASS_TOKEN       optional: Vercel protection bypass for private staging
//   SKIP_RATE_LIMIT=1  skip the sign-in throttling check (it blocks that test address for 15 min)
//
// Exits 1 when any check fails. Prints only check names and statuses, never secrets.
import { randomUUID } from 'node:crypto';
import { API, call, demoCustomers, signIn } from '../load/lib.mjs';

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? '' });
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
  }
}
function expect(cond, message) {
  if (!cond) throw new Error(message);
}
async function raw(path, init = {}) {
  const headers = { ...(init.headers ?? {}) };
  if (process.env.BYPASS_TOKEN) headers['x-vercel-protection-bypass'] = process.env.BYPASS_TOKEN;
  return fetch(`${API}${path}`, { ...init, headers });
}

await check('security headers on API responses', async () => {
  const res = await raw('/health');
  for (const h of ['x-content-type-options', 'referrer-policy', 'content-security-policy']) {
    expect(res.headers.get(h), `missing ${h}`);
  }
  if (API.startsWith('https://')) expect(res.headers.get('strict-transport-security'), 'no HSTS');
});

await check('CORS refuses a foreign origin', async () => {
  const res = await raw('/categories', { headers: { origin: 'https://attacker.example' } });
  const allowed = res.headers.get('access-control-allow-origin');
  expect(!allowed || allowed === 'null', `foreign origin allowed: ${allowed}`);
});

await check('protected routes need a session', async () => {
  for (const path of ['/orders', '/me/addresses', '/bookings', '/admin/me', '/me/two-factor']) {
    const res = await call('GET', path);
    expect(res.status === 401, `${path} returned ${res.status}`);
  }
});

await check('a forged access token is refused', async () => {
  const forged = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: randomUUID() })).toString('base64url')}.AAAA`;
  const res = await call('GET', '/orders', { token: forged });
  expect(res.status === 401, `returned ${res.status}`);
});

await check('a tampered storage link is refused', async () => {
  const res = await raw('/storage/objects/eyJrIjoicHJpdmF0ZS94In0.AAAA');
  expect([403, 404].includes(res.status), `returned ${res.status}`);
});

await check('errors do not leak internals', async () => {
  const res = await raw(`/no-such-route-${randomUUID()}`);
  const text = await res.text();
  expect(res.status === 404, `returned ${res.status}`);
  expect(!/at \w+ \(|node_modules|stack/i.test(text), 'stack trace in error body');
});

await check('hostile search input is handled', async () => {
  for (const q of ["' OR 1=1 --", '<script>alert(1)</script>', '%00', 'a'.repeat(500)]) {
    const res = await call('GET', `/products?q=${encodeURIComponent(q)}`);
    expect(res.status < 500, `q=${q.slice(0, 20)} returned ${res.status}`);
  }
});

await check('oversized request bodies are refused', async () => {
  const res = await raw('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: 'x@x.example', password: 'x'.repeat(2_000_000) }),
  });
  expect([400, 413].includes(res.status), `returned ${res.status}`);
});

const customers = await demoCustomers().catch(() => []);
if (customers.length >= 2) {
  await check('a customer cannot read another customer’s orders or bookings (T03)', async () => {
    let owner = null;
    let ownerItems = null;
    for (const c of customers) {
      const token = await signIn(c);
      if (!token) continue;
      const orders = (await call('GET', '/orders', { token })).json?.items ?? [];
      const bookings = (await call('GET', '/bookings', { token })).json?.items ?? [];
      if (orders.length && bookings.length) {
        owner = c;
        ownerItems = { order: orders[0].id, booking: bookings[0].id };
        break;
      }
    }
    expect(ownerItems, 'no demo customer with both an order and a booking');
    const other = customers.find((c) => c !== owner);
    const token = await signIn(other);
    expect(token, 'second customer could not sign in');
    const o = await call('GET', `/orders/${ownerItems.order}`, { token });
    const b = await call('GET', `/bookings/${ownerItems.booking}`, { token });
    expect(o.status === 404, `order returned ${o.status}`);
    expect(b.status === 404, `booking returned ${b.status}`);
    const stores = (await call('GET', '/stores')).json?.items ?? [];
    const biz = stores[0]?.id;
    expect(biz, 'no store to test');
    for (const path of [`/businesses/${biz}/orders`, `/businesses/${biz}/inventory`]) {
      const res = await call('GET', path, { token });
      expect([403, 404].includes(res.status), `${path} returned ${res.status}`);
    }
    const admin = await call('GET', '/admin/me', { token });
    expect([401, 403].includes(admin.status), `/admin/me returned ${admin.status}`);
  });
} else {
  results.push({ name: 'role boundaries (T03)', skipped: true, detail: 'no credentials file' });
}

if (process.env.SKIP_RATE_LIMIT !== '1') {
  await check('sign-in attempts are throttled (T12)', async () => {
    const identifier = `probe-${randomUUID().slice(0, 8)}@probe.example`;
    const statuses = [];
    for (let i = 0; i < 7; i++) {
      statuses.push(
        (await call('POST', '/auth/login', { body: { identifier, password: 'Wrong-Passw0rd!' } }))
          .status,
      );
    }
    expect(statuses.includes(429), `no 429 after 7 attempts: ${statuses.join(',')}`);
    return statuses.join(',');
  });
}

for (const r of results)
  console.log(
    `${r.skipped ? 'SKIP' : r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`,
  );
const failed = results.filter((r) => !r.ok && !r.skipped).length;
const skipped = results.filter((r) => r.skipped).length;
const run = results.length - skipped;
console.log(`\n${run - failed}/${run} checks passed, ${skipped} skipped (not run), against ${API}`);
process.exit(failed ? 1 : 0);
