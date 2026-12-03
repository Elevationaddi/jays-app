// Double-booking check (docs/09-security-testing.md: concurrency, test T07) against a running
// API: local, CI or private staging. Every demo customer tries to hold the SAME professional at
// the SAME time at once. The run passes only when exactly one hold succeeds and every other
// attempt is refused with SLOT_UNAVAILABLE (or HOLD_LIMIT for a customer who already has two open
// holds), with no 5xx. The winning hold is cancelled afterwards, so the slot is free again; holds
// are never paid, and only fictional demo accounts are used.
//
//   API_URL            default http://localhost:3000/v1
//   CREDENTIALS_FILE   the demo credentials file (demo:load writes it, mode 0600; never in git)
//   VENUE_ID           optional: the venue to use (default: the first one with a free slot)
//   BYPASS_TOKEN       optional: Vercel protection bypass for private staging
//
// Exits 1 on any failure. Prints only counts and timings, never credentials or tokens.
import { randomUUID } from 'node:crypto';
import { call, demoCustomers, latency, signIn } from './lib.mjs';

function dubaiDate(offsetDays) {
  return new Date(Date.now() + 4 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

async function findSlot() {
  const stores = (await call('GET', '/stores')).json?.items ?? [];
  const venues = process.env.VENUE_ID
    ? [process.env.VENUE_ID]
    : stores.filter((s) => s.modes.includes('services')).map((s) => s.id);
  for (const id of venues) {
    const venue = (await call('GET', `/venues/${id}`)).json;
    for (const branch of venue?.branches ?? []) {
      for (const service of venue?.services ?? []) {
        for (let d = 2; d <= 10; d++) {
          const q = `branchId=${branch.id}&serviceId=${service.id}&date=${dubaiDate(d)}`;
          const slots = (await call('GET', `/availability?${q}`)).json?.slots ?? [];
          const slot = slots.find((s) => s.staffIds.length > 0);
          if (slot) {
            return {
              branchId: branch.id,
              serviceId: service.id,
              startAt: slot.startAt,
              staffId: slot.staffIds[0],
            };
          }
        }
      }
    }
  }
  return null;
}

const slot = await findSlot();
if (!slot) {
  console.error('No free slot found in the next 10 days; run demo:load or set VENUE_ID.');
  process.exit(1);
}

const tokens = [];
for (const c of await demoCustomers()) {
  const token = await signIn(c);
  if (token) tokens.push(token);
}
if (tokens.length < 2) {
  console.error(`Only ${tokens.length} customers could sign in; need at least two.`);
  process.exit(1);
}

const results = await Promise.all(
  tokens.map((token) =>
    call('POST', '/bookings/hold', {
      token,
      key: randomUUID(),
      body: { ...slot, location: 'venue', addonIds: [] },
    }),
  ),
);
const winners = results.map((r, i) => ({ ...r, token: tokens[i] })).filter((r) => r.status === 201);
const refused = (code) => results.filter((r) => r.status === 409 && r.json?.error?.code === code);
const unavailable = refused('SLOT_UNAVAILABLE').length;
const holdLimit = refused('HOLD_LIMIT').length;
const other = results.filter(
  (r) =>
    r.status !== 201 &&
    !(r.status === 409 && ['SLOT_UNAVAILABLE', 'HOLD_LIMIT'].includes(r.json?.error?.code)),
);

// Free the slot again.
for (const w of winners) {
  await call('POST', `/bookings/${w.json.id}/cancel`, { token: w.token, body: {} });
}

console.log(
  JSON.stringify(
    {
      attempts: results.length,
      holdsGranted: winners.length,
      refusedSlotUnavailable: unavailable,
      refusedHoldLimit: holdLimit,
      otherResponses: other.map((r) => `${r.status} ${r.json?.error?.code ?? ''}`.trim()),
      latencyMs: latency(results),
    },
    null,
    2,
  ),
);
const ok = winners.length === 1 && other.length === 0 && unavailable >= 1;
console.log(ok ? 'PASS: one hold, no double booking.' : 'FAIL: double booking or error.');
process.exit(ok ? 0 : 1);
