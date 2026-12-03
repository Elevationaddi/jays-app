import {
  financeOverviewSchema,
  financeSummarySchema,
  payoutRunResultSchema,
} from '@jays/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approvedVenue, confirmedBooking, dubaiDay } from '../testing/booking.js';
import {
  addToCart,
  approvedShop,
  customerWithAddress,
  listedProduct,
  pay,
  placedOrder,
  quoteFor,
} from '../testing/commerce.js';
import {
  adminLogin,
  bearer,
  type Harness,
  provisionAdmin,
  signUp,
  startHarness,
  uniqueEmail,
} from '../testing/harness.js';

// Payment processing fees in the ledger (founder decision A7, ADR-0046). The fee schedule is a
// platform-wide setting in force from a time. This file's clock runs ten years ahead, so the
// schedules it sets apply only here: other files' clocks never reach them (and it runs in the
// sequential group, so no payout run overlaps).
const TEN_YEARS_S = 10 * 365 * 86_400;
let h: Harness;
let finance: string;
beforeAll(async () => {
  h = await startHarness();
  h.clock.advance(TEN_YEARS_S);
  finance = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
});
afterAll(async () => {
  await h.close();
});

async function schedule(bps: number, fixedFils: number, bearerValue: 0 | 1) {
  h.clock.advance(1);
  for (const [key, value] of [
    ['processing_fee_bps', bps],
    ['processing_fee_fixed_fils', fixedFils],
    ['processing_fee_bearer', bearerValue],
  ] as const) {
    await h
      .http()
      .post('/v1/admin/finance/settings')
      .set('Authorization', finance)
      .send({ key, value, reason: 'Fictional processing fee schedule for tests' })
      .expect(201);
  }
  h.clock.advance(1);
}

async function commission(businessId: string, mode: 'shop' | 'services', bps: number) {
  await h
    .http()
    .post('/v1/admin/finance/fee-rules')
    .set('Authorization', finance)
    .send({ mode, businessId, commissionBps: bps, reason: 'Fictional test rate' })
    .expect(201);
}

async function payable(businessId: string) {
  const row = await h.db
    .selectFrom('ledger_entries')
    .select(sql<string>`coalesce(sum(credit_fils - debit_fils), 0)`.as('balance'))
    .where('business_id', '=', businessId)
    .where('account', '=', 'merchant_payable')
    .executeTakeFirstOrThrow();
  return Number(row.balance);
}

async function unbalanced() {
  const { rows } = await sql<{ n: string }>`
    SELECT count(*) AS n FROM (
      SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
      HAVING sum(debit_fils) <> sum(credit_fils)) t`.execute(h.db);
  return Number(rows[0]?.n ?? 0);
}

describe('processing fees (A7)', () => {
  it('JAYS bears the fee: split across a multi-business order, merchants keep their net', async () => {
    await schedule(290, 100, 0);
    const before = financeOverviewSchema.parse(
      (await h.http().get('/v1/admin/finance/overview').set('Authorization', finance).expect(200))
        .body,
    );
    const shopA = await approvedShop(h, [{ emirate: 'DXB', feeFils: 1_500 }]);
    const shopB = await approvedShop(h, [{ emirate: 'DXB', feeFils: 2_000 }]);
    await commission(shopA.businessId, 'shop', 1_000);
    await commission(shopB.businessId, 'shop', 500);
    const a = await listedProduct(h, shopA, [{ priceFils: 10_000, stock: 5 }]);
    const b = await listedProduct(h, shopB, [{ priceFils: 4_000, stock: 5 }]);
    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, a.variantIds[0] as string, 2);
    await addToCart(h, customer, b.variantIds[0] as string, 1);
    const order = await placedOrder(h, customer, (await quoteFor(h, customer, addressId)).quoteId);
    await pay(h, order);

    const earnings = await h.db
      .selectFrom('merchant_earnings as e')
      .innerJoin('merchant_orders as mo', 'mo.id', 'e.merchant_order_id')
      .select([
        'e.business_id',
        'e.processing_fee_fils',
        'e.processing_fee_bearer',
        'e.merchant_fee_fils',
      ])
      .where('mo.order_id', '=', order.orderId)
      .execute();
    const byBiz = Object.fromEntries(earnings.map((e) => [e.business_id, e]));
    // 27,500 paid: 2.9% = 797.5 -> 798, plus 100 = 898, split 21,500 : 6,000 (largest remainder).
    expect(byBiz[shopA.businessId]).toMatchObject({
      processing_fee_fils: 702,
      processing_fee_bearer: 'platform',
      merchant_fee_fils: 0,
    });
    expect(byBiz[shopB.businessId]).toMatchObject({
      processing_fee_fils: 196,
      merchant_fee_fils: 0,
    });
    // Same payable as without a fee (see finance.int.test.ts): 21,500 - 1,905 commission.
    expect(await payable(shopA.businessId)).toBe(19_595);
    const after = financeOverviewSchema.parse(
      (await h.http().get('/v1/admin/finance/overview').set('Authorization', finance).expect(200))
        .body,
    );
    expect(after.balances.processingFeesFils - before.balances.processingFeesFils).toBe(898);
    expect(after.processingFees.platformBorneFils - before.processingFees.platformBorneFils).toBe(
      898,
    );
    expect(await unbalanced()).toBe(0);
  });

  it('the merchant bears the fee: earnings, statement and payout are reduced by it', async () => {
    await schedule(290, 100, 1);
    const v = await approvedVenue(h);
    await commission(v.businessId, 'services', 1_000);
    const user = await signUp(h, uniqueEmail('fee-booker'));
    const booking = await confirmedBooking(h, user, {
      branchId: v.branchId,
      serviceId: v.serviceId,
      startAt: dubaiDay(h, 3).at('10:00'),
    });
    const earning = await h.db
      .selectFrom('merchant_earnings')
      .selectAll()
      .where('booking_id', '=', booking.id)
      .executeTakeFirstOrThrow();
    // 10,500: 2.9% = 304.5 -> 305, plus 100 = 405, borne by the merchant.
    expect(earning).toMatchObject({
      processing_fee_fils: 405,
      processing_fee_bearer: 'merchant',
      merchant_fee_fils: 405,
    });
    expect(await payable(v.businessId)).toBe(9_500 - 405);

    const summary = financeSummarySchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${v.businessId}/finance/summary`)
          .set('Authorization', bearer(v.owner))
          .expect(200)
      ).body,
    );
    expect(summary).toMatchObject({ processingFeesFils: 405, pendingFils: 9_095 });
    const statement = await h
      .http()
      .get(`/v1/businesses/${v.businessId}/finance/earnings`)
      .set('Authorization', bearer(v.owner))
      .expect(200);
    expect(statement.body.items[0]).toMatchObject({
      processingFeeFils: 405,
      processingFeeBearer: 'merchant',
      netFils: 9_095,
    });

    const at = new Date(h.clock.now().getTime() - 8 * 86_400_000);
    await h.db
      .updateTable('bookings')
      .set({ status: 'completed', checked_in_at: at, completed_at: at })
      .where('id', '=', booking.id)
      .execute();
    await h.db
      .updateTable('merchant_earnings')
      .set({ status: 'eligible', eligible_at: at })
      .where('id', '=', earning.id)
      .execute();
    const run = payoutRunResultSchema.parse(
      (
        await h
          .http()
          .post('/v1/admin/finance/payout-runs')
          .set('Authorization', finance)
          .expect(200)
      ).body,
    );
    expect(run.payouts.find((p) => p.business.id === v.businessId)).toMatchObject({
      amountFils: 9_095,
    });
    expect(await unbalanced()).toBe(0);
  });
});
