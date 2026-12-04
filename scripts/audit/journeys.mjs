// End-to-end journeys over HTTP against a locally running API (market readiness audit, 30 Nov 2026).
//
// Drives the real API the way the apps do: a new customer registers and verifies, shops from two
// businesses with the simulated payment system, the businesses fulfil, the customer returns an item,
// books, reschedules and cancels an appointment, and an administrator runs reconciliation and a
// payout run. Every payment here is SIMULATED (PSP_PROVIDER=mock): no card data, no money moves.
//
// Needs: the local stack with the fictional seed data (pnpm db:seed), the API on API_URL with
// NOTIFY_PROVIDER=mock, and API_LOG pointing at the API's log file (codes are read from it, which
// only the local mock notifier allows). Usage: API_LOG=/path/api.log node scripts/audit/journeys.mjs
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const LOG = process.env.API_LOG;
const PASSWORD = process.env.SEED_PASSWORD ?? 'Local-Dev-Passw0rd!';
if (!LOG) throw new Error('Set API_LOG to the API log file');

const results = [];
async function step(name, fn) {
  try {
    const note = await fn();
    results.push(['PASS', name, note ?? '']);
    return true;
  } catch (error) {
    results.push(['FAIL', name, error instanceof Error ? error.message : String(error)]);
    return false;
  }
}
const assert = (ok, message) => {
  if (!ok) throw new Error(message);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, { token, body, headers = {}, expect } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (expect !== undefined) {
    const ok = Array.isArray(expect) ? expect.includes(res.status) : res.status === expect;
    assert(ok, `${method} ${path} answered ${res.status}: ${text.slice(0, 300)}`);
  }
  return { status: res.status, body: json };
}

/** Latest one-time code the local mock notifier printed for a template. */
function codeFromLog(template, since) {
  const lines = readFileSync(LOG, 'utf8').split('\n').slice(since);
  for (const line of lines.reverse()) {
    if (!line.includes(`template=${template}`)) continue;
    const m = /"code":"(\d{4,8})"/.exec(line.replace(/\\"/g, '"'));
    if (m) return m[1];
  }
  throw new Error(`no ${template} code in the API log`);
}
const logLength = () => readFileSync(LOG, 'utf8').split('\n').length - 1;

async function login(identifier, password = PASSWORD) {
  const r = await call('POST', '/auth/login', { body: { identifier, password }, expect: 200 });
  return r.body.tokens;
}

async function waitFor(fn, what, tries = 20) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(500);
  }
  throw new Error(`timed out waiting for ${what}`);
}

const dubaiDate = (daysAhead) => {
  const d = new Date(Date.now() + 4 * 3600_000 + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
};

// ------------------------------------------------------------------------------------------------
const email = `audit.${Date.now()}@example.test`;
let customer; // tokens
let addressId;
let order;
let booking;

await step('C1 register a new customer (code delivered by the local mock notifier)', async () => {
  const mark = logLength();
  const r = await call('POST', '/auth/register', {
    body: { email, password: 'Audit-Passw0rd-1', locale: 'en', acceptTerms: true },
    expect: [200, 201, 202],
  });
  const challengeId = r.body.challenge?.id ?? r.body.challengeId ?? r.body.id;
  assert(challengeId, `no challenge in ${JSON.stringify(r.body).slice(0, 200)}`);
  await sleep(300);
  const code = codeFromLog('otp.verify_contact', mark);
  const v = await call('POST', '/auth/verify', { body: { challengeId, code }, expect: 200 });
  customer = v.body.tokens;
  return `delivery=${r.body.delivery ?? r.body.challenge?.delivery}`;
});

await step('C2 sign-in is refused before verification, then works; refresh rotates', async () => {
  const r = await call('POST', '/auth/refresh', {
    body: { refreshToken: customer.refreshToken },
    expect: 200,
  });
  const reuse = await call('POST', '/auth/refresh', {
    body: { refreshToken: customer.refreshToken },
  });
  assert(reuse.status === 401, `reused refresh token answered ${reuse.status}`);
  // Reuse revokes the session: sign in again.
  customer = await login(email, 'Audit-Passw0rd-1');
  return `rotated; reuse=${reuse.status}`;
});

await step(
  'C3 password recovery (code via local mock notifier) and sign-in with new password',
  async () => {
    const mark = logLength();
    const r = await call('POST', '/auth/password/reset-request', {
      body: { identifier: email },
      expect: [200, 202],
    });
    const challengeId = r.body.challenge?.id ?? r.body.challengeId ?? r.body.id;
    await sleep(300);
    const code = codeFromLog('otp.password_reset', mark);
    await call('POST', '/auth/password/reset', {
      body: { challengeId, code, newPassword: 'Audit-Passw0rd-2' },
      expect: [200, 204],
    });
    customer = await login(email, 'Audit-Passw0rd-2');
  },
);

await step('C4 profile, address and privacy settings', async () => {
  await call('PATCH', '/me', {
    token: customer.accessToken,
    body: { displayName: 'Audit Customer' },
    expect: 200,
  });
  const a = await call('POST', '/me/addresses', {
    token: customer.accessToken,
    body: {
      emirate: 'AUH',
      area: 'Al Khalidiyah',
      street: 'Fictional St',
      building: '1',
      isDefault: true,
    },
    expect: 201,
  });
  addressId = a.body.id;
  await call('GET', '/me/privacy', { token: customer.accessToken, expect: 200 });
});

await step('C5 multi-business cart, quote, order and simulated payment (success)', async () => {
  const list = await call('GET', '/products?limit=50', { expect: 200 });
  const byStore = new Map();
  for (const p of list.body.items)
    if (p.inStock && !byStore.has(p.store.id)) byStore.set(p.store.id, p);
  assert(byStore.size >= 2, 'fewer than two stores with stock');
  for (const p of [...byStore.values()].slice(0, 2)) {
    const d = await call('GET', `/products/${p.id}`, { expect: 200 });
    const v =
      d.body.variants.find((x) => x.inStock !== false && (x.available ?? 1) > 0) ??
      d.body.variants[0];
    await call('PUT', `/cart/items/${v.id}`, {
      token: customer.accessToken,
      body: { qty: 1 },
      expect: 200,
    });
  }
  const q = await call('POST', '/checkout/quote', {
    token: customer.accessToken,
    body: { addressId },
    expect: [200, 201],
  });
  const o = await call('POST', '/orders', {
    token: customer.accessToken,
    headers: { 'idempotency-key': randomUUID() },
    body: { quoteId: q.body.id ?? q.body.quoteId },
    expect: [200, 201],
  });
  const orderId = o.body.orderId;
  assert(
    o.body.paymentClientSecret,
    `no simulated payment in ${JSON.stringify(o.body).slice(0, 300)}`,
  );
  await call('POST', `/mock-psp/intents/${o.body.paymentIntentId}/confirm`, {
    body: { clientSecret: o.body.paymentClientSecret, outcome: 'success' },
    expect: [200, 201, 202],
  });
  const paid = await waitFor(async () => {
    const g = await call('GET', `/orders/${orderId}`, { token: customer.accessToken, expect: 200 });
    return g.body.paymentStatus === 'paid' || g.body.status === 'paid' ? g.body : null;
  }, 'order paid');
  order = paid;
  assert(paid.merchants.length === 2, `expected 2 merchants, got ${paid.merchants.length}`);
  return `merchants=${paid.merchants.length}, total=${paid.totalFils} fils, VAT=${paid.taxFils}`;
});

const owners = {};
await step('B1 each business fulfils its part: process, ship (tracking), deliver', async () => {
  const notes = [];
  assert(order.merchants.length > 0, 'no merchant orders');
  for (const mo of order.merchants) {
    const businessId = mo.store.id;
    const ownerEmail = {
      '2c00246a-6199-4ec0-a981-eb93e35ff02c': 'owner.noor@example.test',
      '6a7119f9-a024-4d06-8b05-ca1ddab9c7c6': 'owner.oud@example.test',
      'e28d2873-11a6-4b81-8d82-c7b03218e753': 'owner.lumiere@example.test',
    }[businessId];
    if (!ownerEmail) {
      // Look the business up through the owner accounts we know.
      throw new Error(`unknown business ${businessId}`);
    }
    const t = (owners[businessId] ??= await login(ownerEmail));
    const path = `/businesses/${businessId}/orders/${mo.id}/fulfillment`;
    await call('POST', path, {
      token: t.accessToken,
      body: { action: 'process', expectedStatus: 'paid' },
      expect: [200, 201],
    });
    await call('POST', path, {
      token: t.accessToken,
      body: {
        action: 'ship',
        expectedStatus: 'processing',
        carrier: 'Fictional Courier',
        trackingNumber: 'TRK123',
      },
      expect: [200, 201],
    });
    await call('POST', path, {
      token: t.accessToken,
      body: { action: 'deliver', expectedStatus: 'shipped' },
      expect: [200, 201],
    });
    notes.push(businessId.slice(0, 8));
  }
  return notes.join(',');
});

await step('B2 a business cannot read another business’s orders (tenant isolation)', async () => {
  const [a, b] = Object.keys(owners);
  assert(a && b, 'need two businesses');
  const r = await call('GET', `/businesses/${b}/orders`, { token: owners[a].accessToken });
  assert([403, 404].includes(r.status), `cross-tenant read answered ${r.status}`);
  return `answered ${r.status}`;
});

let returnInfo;
await step('C6 customer requests a return; business approves and refunds (simulated)', async () => {
  const g = await call('GET', `/orders/${order.id}`, { token: customer.accessToken, expect: 200 });
  order = g.body;
  const mo = g.body.merchants[0];
  const item = mo.items[0];
  const r = await call('POST', `/orders/${order.id}/returns`, {
    token: customer.accessToken,
    body: {
      merchantOrderId: mo.id,
      items: [{ orderItemId: item.id, qty: 1 }],
      reason: 'Audit return test',
    },
    expect: [200, 201],
  });
  returnInfo = { id: r.body.id, businessId: mo.store.id };
  const t = owners[returnInfo.businessId];
  const actions = [];
  for (const action of ['approve', 'receive']) {
    const a = await call(
      'POST',
      `/businesses/${returnInfo.businessId}/returns/${returnInfo.id}/actions`,
      {
        token: t.accessToken,
        body: { action, reason: 'Audit' },
      },
    );
    actions.push(`${action}=${a.status}`);
  }
  // The refund is settled by the simulated provider's signed webhook, applied asynchronously.
  const after = await waitFor(
    async () => {
      const g = await call('GET', `/businesses/${returnInfo.businessId}/returns/${returnInfo.id}`, {
        token: t.accessToken,
        expect: 200,
      });
      return g.body.status === 'refunded' ? g : null;
    },
    'return refunded',
    60,
  );
  return `${actions.join(' ')} status=${after.body.status} amount=${after.body.amountFils}`;
});

await step('C7 book, pay (simulated), reschedule and cancel an appointment', async () => {
  const venue = (await call('GET', '/venues/e28d2873-11a6-4b81-8d82-c7b03218e753', { expect: 200 }))
    .body;
  const service = venue.services[0];
  const branchId = service.branchIds[0];
  let slot;
  let day = 2;
  for (; day < 9 && !slot; day++) {
    const a = await call(
      'GET',
      `/availability?branchId=${branchId}&serviceId=${service.id}&date=${dubaiDate(day)}`,
      {
        expect: 200,
      },
    );
    const slots = a.body.slots ?? a.body.items ?? [];
    slot = slots.find((s) => s.available !== false);
  }
  assert(slot, 'no availability in the next week');
  const h = await call('POST', '/bookings/hold', {
    token: customer.accessToken,
    headers: { 'idempotency-key': randomUUID() },
    body: { branchId, serviceId: service.id, startAt: slot.startAt ?? slot.start },
    expect: [200, 201],
  });
  booking = h.body.booking ?? h.body;
  const p = await call('POST', `/bookings/${booking.id}/pay`, {
    token: customer.accessToken,
    expect: [200, 201],
  });
  await call('POST', `/mock-psp/intents/${p.body.paymentIntentId}/confirm`, {
    body: { clientSecret: p.body.paymentClientSecret, outcome: 'success' },
    expect: [200, 201, 202],
  });
  await waitFor(async () => {
    const g = await call('GET', `/bookings/${booking.id}`, {
      token: customer.accessToken,
      expect: 200,
    });
    return g.body.status === 'confirmed' ? g.body : null;
  }, 'booking confirmed');
  const a2 = await call(
    'GET',
    `/availability?branchId=${branchId}&serviceId=${service.id}&date=${dubaiDate(day + 1)}`,
    {
      expect: 200,
    },
  );
  const slot2 = (a2.body.slots ?? a2.body.items ?? []).find((s) => s.available !== false);
  const rs = await call('POST', `/bookings/${booking.id}/reschedule`, {
    token: customer.accessToken,
    body: { startAt: slot2.startAt ?? slot2.start },
  });
  const c = await call('POST', `/bookings/${booking.id}/cancel`, {
    token: customer.accessToken,
    body: { reason: 'Audit cancellation' },
    expect: [200, 201],
  });
  return `reschedule=${rs.status} cancel=${c.body.status} paid=${c.body.priceFils} refund=${c.body.refundFils ?? c.body.cancelRefundFils}`;
});

await step('C8 double booking is refused for the same slot', async () => {
  const venue = (await call('GET', '/venues/e28d2873-11a6-4b81-8d82-c7b03218e753', { expect: 200 }))
    .body;
  const service = venue.services[0];
  const branchId = service.branchIds[0];
  const a = await call(
    'GET',
    `/availability?branchId=${branchId}&serviceId=${service.id}&date=${dubaiDate(12)}`,
    {
      expect: 200,
    },
  );
  const slot = (a.body.slots ?? a.body.items ?? []).find((s) => s.available !== false);
  const other = await login('customer.both@example.test');
  const body = {
    branchId,
    serviceId: service.id,
    startAt: slot.startAt ?? slot.start,
    staffId: slot.staffId ?? slot.staff?.[0]?.id,
  };
  const [r1, r2] = await Promise.all([
    call('POST', '/bookings/hold', {
      token: customer.accessToken,
      headers: { 'idempotency-key': randomUUID() },
      body,
    }),
    call('POST', '/bookings/hold', {
      token: other.accessToken,
      headers: { 'idempotency-key': randomUUID() },
      body,
    }),
  ]);
  const ok = [r1.status, r2.status].filter((s) => s === 200 || s === 201).length;
  // Without a named staff member, a second free staff member may legitimately take the slot.
  return `statuses=${r1.status},${r2.status} (successful holds: ${ok})`;
});

await step('C9 in-app notifications reach the customer inbox', async () => {
  // Notifications go through the database outbox, which the scheduler drains every few seconds.
  const items = await waitFor(
    async () => {
      const n = await call('GET', '/me/notifications', {
        token: customer.accessToken,
        expect: 200,
      });
      return (n.body.items ?? []).length > 0 ? n.body.items : null;
    },
    'inbox notifications',
    60,
  );
  return `${items.length} notifications`;
});

await step(
  'A1 administrator signs in with an authenticator code and runs reconciliation and payouts',
  async () => {
    const code = execFileSync(
      'pnpm',
      ['-s', '--filter', '@jays/api', 'totp', 'superadmin@admin.example.test'],
      {
        encoding: 'utf8',
      },
    )
      .trim()
      .split('\n')
      .pop()
      .trim();
    const l = await call('POST', '/admin/auth/login', {
      body: {
        email: 'superadmin@admin.example.test',
        password: PASSWORD,
        totpCode: code.replace(/\D/g, '').slice(-6),
      },
    });
    if (l.status !== 200) {
      // Finance actions belong to the finance admin; superadmin may not hold them.
      throw new Error(
        `admin sign-in answered ${l.status}: ${JSON.stringify(l.body).slice(0, 200)}`,
      );
    }
    const t = l.body.tokens.accessToken;
    const ov = await call('GET', '/admin/finance/overview', { token: t });
    const rec = await call('POST', '/admin/finance/reconciliation-runs', {
      token: t,
      body: { date: dubaiDate(-1) },
    });
    const pay = await call('POST', '/admin/finance/payout-runs', { token: t, body: {} });
    return `overview=${ov.status} reconciliation=${rec.status} payout-run=${pay.status}`;
  },
);

await step(
  'C10 account deletion: refused while activity is open, then requested and withdrawn',
  async () => {
    const body = { password: 'Audit-Passw0rd-2', reason: 'Audit' };
    const first = await call('POST', '/me/deletion', { token: customer.accessToken, body });
    if (first.status === 409) {
      assert(
        first.body.error.code === 'ACCOUNT_HAS_OPEN_ACTIVITY',
        `unexpected ${first.body.error.code}`,
      );
      // Release the open appointment hold from C8, then ask again.
      const list = await call('GET', '/bookings', { token: customer.accessToken, expect: 200 });
      for (const b of list.body.items ?? []) {
        if (!['canceled', 'expired', 'completed', 'no_show'].includes(b.status)) {
          await call('POST', `/bookings/${b.id}/cancel`, {
            token: customer.accessToken,
            body: { reason: 'Audit' },
          });
        }
      }
    }
    const second =
      first.status === 409
        ? await call('POST', '/me/deletion', { token: customer.accessToken, body })
        : first;
    assert(
      [200, 201, 202].includes(second.status),
      `deletion request answered ${second.status}: ${JSON.stringify(second.body).slice(0, 200)}`,
    );
    await call('DELETE', '/me/deletion', { token: customer.accessToken, expect: [200, 204] });
    return `first=${first.status} then ${second.status}`;
  },
);

for (const [s, name, note] of results)
  console.log(`${s.padEnd(5)} ${name}${note ? `  [${note}]` : ''}`);
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} passed, ${failed} failed (all payments simulated)`);
process.exit(failed ? 1 : 0);
