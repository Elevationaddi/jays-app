// Concurrency check for the last units of a product (docs/09-security-testing.md: concurrency,
// test T04) against a running API: local, CI or private staging. Only fictional demo accounts and
// the simulated payment system are used; orders are left unpaid, so they expire after the payment
// window and their reservations are released automatically.
//
// Before running, set a test product's stock to a small number (STOCK) in the business portal.
// Each customer signs in, puts one unit in an emptied cart, gets a quote and then every customer
// places an order at the same moment. The run passes only when exactly STOCK orders succeed and
// every other attempt is refused with OUT_OF_STOCK (no overselling, no lost sale, no 5xx).
//
//   API_URL            default http://localhost:3000/v1
//   CREDENTIALS_FILE   the demo credentials file (demo:load writes it, mode 0600; never in git)
//   VARIANT_ID         the variant to race for
//   STOCK              units currently available for that variant
//   BYPASS_TOKEN       optional: Vercel protection bypass for private staging (from the GitHub
//                      staging environment; never pasted into chat)
//
// Exits 1 on any failure. Prints only counts and timings, never credentials or tokens.
import { randomUUID } from 'node:crypto';
import { call, demoCustomers, latency, signIn } from './lib.mjs';

const VARIANT = process.env.VARIANT_ID;
const STOCK = Number(process.env.STOCK);
if (!VARIANT || !Number.isInteger(STOCK) || STOCK < 0) {
  console.error('Set VARIANT_ID and STOCK (see the comment at the top of this file).');
  process.exit(2);
}

const customers = await demoCustomers();
if (customers.length <= STOCK) {
  console.error(`Need more customers (${customers.length}) than STOCK (${STOCK}) to race.`);
  process.exit(2);
}

// Preparation, one customer at a time (the sign-in limit is per account, so this stays polite).
const ready = [];
for (const c of customers) {
  const token = await signIn(c);
  if (!token) {
    console.warn('skip one customer: sign-in refused');
    continue;
  }
  const cart = await call('GET', '/cart', { token });
  for (const g of cart.json?.groups ?? []) {
    for (const line of g.lines ?? []) {
      await call('DELETE', `/cart/items/${line.variantId}`, { token });
    }
  }
  const put = await call('PUT', `/cart/items/${VARIANT}`, { token, body: { qty: 1 } });
  const addresses = await call('GET', '/me/addresses', { token });
  const address = (addresses.json?.items ?? [])[0];
  if (put.status !== 200 || !address) {
    console.warn(`skip one customer: cart ${put.status}, address ${address ? 'ok' : 'missing'}`);
    continue;
  }
  const quote = await call('POST', '/checkout/quote', { token, body: { addressId: address.id } });
  if (quote.status !== 201) {
    console.warn(`skip one customer: quote returned ${quote.status}`);
    continue;
  }
  ready.push({ token, quoteId: quote.json.quoteId });
}
if (ready.length <= STOCK) {
  console.error(`Only ${ready.length} customers are ready; need more than STOCK (${STOCK}).`);
  process.exit(1);
}

// The race: every order at once.
const results = await Promise.all(
  ready.map((r) =>
    call('POST', '/orders', { token: r.token, body: { quoteId: r.quoteId }, key: randomUUID() }),
  ),
);
const won = results.filter((r) => r.status === 201).length;
const outOfStock = results.filter(
  (r) => r.status === 409 && r.json?.error?.code === 'OUT_OF_STOCK',
).length;
const other = results.filter(
  (r) => r.status !== 201 && !(r.status === 409 && r.json?.error?.code === 'OUT_OF_STOCK'),
);
console.log(
  JSON.stringify(
    {
      attempts: results.length,
      stock: STOCK,
      ordersPlaced: won,
      refusedOutOfStock: outOfStock,
      otherResponses: other.map((r) => r.status),
      latencyMs: latency(results),
    },
    null,
    2,
  ),
);
const ok = won === STOCK && outOfStock === results.length - STOCK && other.length === 0;
console.log(
  ok ? 'PASS: exactly the available units were sold.' : 'FAIL: oversold, lost a sale or errored.',
);
process.exit(ok ? 0 : 1);
