import {
  bookingSchema,
  businessPricingModelSchema,
  orderSchema,
  pageSchema,
  payBookingResponseSchema,
  serviceFeeRulesSchema,
  taxDocumentSummarySchema,
} from '@jays/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approvedVenue, dubaiDay, getBooking, held, payBooking } from '../testing/booking.js';
import {
  addToCart,
  approvedShop,
  customerWithAddress,
  listedProduct,
  pay,
  placedOrder,
  placeOrder,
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

// Customer service fee (ADR-0049 section 3, migration 0033). Seeded plan rates: Retail 12% on
// products, Services 14% on services. A business is on legacy commission until switched.
let h: Harness;
let finance: string;
let support: string;
beforeAll(async () => {
  h = await startHarness();
  finance = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
  support = bearer(await adminLogin(h, await provisionAdmin(h, ['support'])));
});
afterAll(async () => {
  await h.close();
});

async function switchTo(businessId: string, planKey: string) {
  const res = await h
    .http()
    .post(`/v1/admin/billing/businesses/${businessId}/pricing-model`)
    .set('Authorization', finance)
    .send({ model: 'subscription', planKey, reason: 'Fictional staging test business' })
    .expect(200);
  h.clock.advance(1);
  return businessPricingModelSchema.parse(res.body);
}

async function commission(businessId: string, mode: 'shop' | 'services', bps: number) {
  await h
    .http()
    .post('/v1/admin/finance/fee-rules')
    .set('Authorization', finance)
    .send({ mode, businessId, commissionBps: bps, reason: 'Fictional test rate' })
    .expect(201);
  h.clock.advance(1);
}

async function unbalanced() {
  const { rows } = await sql<{ n: string }>`
    SELECT count(*) AS n FROM (
      SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
      HAVING sum(debit_fils) <> sum(credit_fils)) t`.execute(h.db);
  return Number(rows[0]?.n ?? 0);
}

const docsOf = async (auth: string, path: string) =>
  pageSchema(taxDocumentSummarySchema).parse(
    (await h.http().get(path).set('Authorization', auth).expect(200)).body,
  ).items;

describe('pricing model administration', () => {
  it('defaults to legacy commission, needs monetization.manage and keeps history', async () => {
    const shop = await approvedShop(h);
    const view = businessPricingModelSchema.parse(
      (
        await h
          .http()
          .get(`/v1/admin/billing/businesses/${shop.businessId}/pricing-model`)
          .set('Authorization', support)
          .expect(200)
      ).body,
    );
    expect(view).toMatchObject({ model: 'legacy_commission', planKey: null, history: [] });
    expect(view.cutoverApproved).toBe(false);
    await h
      .http()
      .post(`/v1/admin/billing/businesses/${shop.businessId}/pricing-model`)
      .set('Authorization', support)
      .send({ model: 'subscription', planKey: 'plan.retail', reason: 'Not allowed' })
      .expect(403);
    const bad = await h
      .http()
      .post(`/v1/admin/billing/businesses/${shop.businessId}/pricing-model`)
      .set('Authorization', finance)
      .send({ model: 'subscription', reason: 'No plan given' })
      .expect(400);
    expect(bad.body.error.fieldErrors.planKey).toBeDefined();
    await h
      .http()
      .post(`/v1/admin/billing/businesses/${shop.businessId}/pricing-model`)
      .set('Authorization', finance)
      .send({
        model: 'subscription',
        planKey: 'plan.retail',
        effectiveAt: new Date(h.clock.now().getTime() - 3_600_000).toISOString(),
        reason: 'Backdated',
      })
      .expect(422);
    const after = await switchTo(shop.businessId, 'plan.retail');
    expect(after).toMatchObject({ model: 'subscription', planKey: 'plan.retail' });
    expect(after.history).toHaveLength(1);
    const audit = await h.db
      .selectFrom('audit_logs')
      .select('action')
      .where('target_id', '=', shop.businessId)
      .where('action', '=', 'billing.pricing_model_changed')
      .execute();
    expect(audit).toHaveLength(1);
  });

  it('lists the seeded plan rates and versions new rules', async () => {
    const list = serviceFeeRulesSchema.parse(
      (
        await h
          .http()
          .get('/v1/admin/billing/service-fee-rules')
          .set('Authorization', finance)
          .expect(200)
      ).body,
    );
    const seeded = list.rules
      .filter((r) => r.planKey && r.businessId === null && r.categoryId === null && r.inForce)
      .map((r) => `${r.planKey}:${r.mode}:${r.feeBps}`)
      .sort();
    expect(seeded).toEqual(
      expect.arrayContaining([
        'plan.complete:services:1200',
        'plan.complete:shop:1000',
        'plan.retail:shop:1200',
        'plan.services:services:1400',
      ]),
    );
    await h
      .http()
      .post('/v1/admin/billing/service-fee-rules')
      .set('Authorization', support)
      .send({ mode: 'shop', feeBps: 900, reason: 'Not allowed' })
      .expect(403);
    const both = await h
      .http()
      .post('/v1/admin/billing/service-fee-rules')
      .set('Authorization', finance)
      .send({
        mode: 'shop',
        planKey: 'plan.retail',
        businessId: '00000000-0000-4000-8000-000000000000',
        feeBps: 900,
        reason: 'Plan and business at once',
      })
      .expect(400);
    expect(both.body.error.fieldErrors.planKey).toBeDefined();
  });
});

describe('customer service fee on product orders', () => {
  it('charges the fee only on subscription stores, never with commission, and refunds it', async () => {
    const sub = await approvedShop(h, [{ emirate: 'DXB', feeFils: 1_500 }]);
    const legacy = await approvedShop(h, [{ emirate: 'DXB', feeFils: 1_000 }]);
    await commission(legacy.businessId, 'shop', 1_000);
    // A commission rule on the subscription store must be ignored.
    await commission(sub.businessId, 'shop', 1_000);
    await switchTo(sub.businessId, 'plan.retail');
    const a = await listedProduct(h, sub, [{ priceFils: 10_000, stock: 5 }]);
    const b = await listedProduct(h, legacy, [{ priceFils: 5_000, stock: 5 }]);
    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, a.variantIds[0] as string, 2);
    await addToCart(h, customer, b.variantIds[0] as string, 1);

    const quote = await quoteFor(h, customer, addressId);
    const gSub = quote.groups.find((g) => g.store.id === sub.businessId);
    const gLegacy = quote.groups.find((g) => g.store.id === legacy.businessId);
    // 12% of the 20,000 items (VAT included), not of the 1,500 delivery.
    expect(gSub?.serviceFee).toEqual({ rateBps: 1_200, feeFils: 2_400, vatFils: 0 });
    expect(gSub?.totalFils).toBe(21_500);
    expect(gLegacy?.serviceFee).toBeNull();
    expect(quote.serviceFeeFils).toBe(2_400);
    expect(quote.serviceFeeVatFils).toBe(0);
    expect(quote.totalFils).toBe(21_500 + 6_000 + 2_400);

    const order = await placedOrder(h, customer, quote.quoteId);
    await pay(h, order);
    const view = orderSchema.parse(
      (
        await h
          .http()
          .get(`/v1/orders/${order.orderId}`)
          .set('Authorization', bearer(customer))
          .expect(200)
      ).body,
    );
    expect(view.status).toBe('paid');
    expect(view.totalFils).toBe(29_900);
    expect(view.serviceFeeFils).toBe(2_400);
    expect(view.merchants.find((m) => m.store.id === sub.businessId)?.serviceFee).toEqual({
      rateBps: 1_200,
      feeFils: 2_400,
      vatFils: 0,
    });

    const earnings = await h.db
      .selectFrom('merchant_earnings as e')
      .innerJoin('merchant_orders as mo', 'mo.id', 'e.merchant_order_id')
      .select([
        'e.id',
        'e.business_id',
        'e.pricing_model',
        'e.gross_fils',
        'e.commission_fils',
        'e.service_fee_fils',
        'e.service_fee_base_fils',
        'mo.id as merchant_order_id',
      ])
      .where('mo.order_id', '=', order.orderId)
      .execute();
    const subEarning = earnings.find((e) => e.business_id === sub.businessId);
    const legacyEarning = earnings.find((e) => e.business_id === legacy.businessId);
    // Principle 3: the subscription store pays no commission; the merchant keeps the full price.
    expect(subEarning).toMatchObject({
      pricing_model: 'subscription',
      gross_fils: 21_500,
      commission_fils: 0,
      service_fee_fils: 2_400,
      service_fee_base_fils: 20_000,
    });
    expect(legacyEarning).toMatchObject({
      pricing_model: 'legacy_commission',
      service_fee_fils: 0,
    });
    expect(legacyEarning?.commission_fils).toBeGreaterThan(0);
    // The database refuses both on one sale.
    await expect(
      h.db
        .updateTable('merchant_earnings')
        .set({ commission_fils: 1 })
        .where('id', '=', subEarning?.id as string)
        .execute(),
    ).rejects.toThrow(/merchant_earnings_one_fee_model/);

    const fee = await h.db
      .selectFrom('ledger_transactions as t')
      .innerJoin('ledger_entries as l', 'l.transaction_id', 't.id')
      .select(['l.account', 'l.debit_fils', 'l.credit_fils'])
      .where('t.kind', '=', 'service_fee')
      .where('t.source_id', '=', subEarning?.id as string)
      .execute();
    expect(fee).toEqual(
      expect.arrayContaining([
        { account: 'psp_clearing', debit_fils: 2_400, credit_fils: 0 },
        { account: 'platform_service_fee', debit_fils: 0, credit_fils: 2_400 },
      ]),
    );

    // JOIE's receipt goes to the customer; the business never sees it.
    const mine = await docsOf(bearer(customer), '/v1/me/documents');
    const receipt = mine.find((d) => d.kind === 'service_fee_receipt');
    expect(receipt?.number).toMatch(/^JSF-\d{4}-\d{6}$/);
    expect(receipt?.totalFils).toBe(2_400);
    const theirs = await docsOf(
      bearer(sub.owner),
      `/v1/businesses/${sub.businessId}/finance/documents`,
    );
    expect(theirs.some((d) => d.kind.startsWith('service_fee'))).toBe(false);

    // Cancelling the subscription store's part returns its items, delivery and the whole fee.
    await h
      .http()
      .post(`/v1/orders/${order.orderId}/cancel`)
      .set('Authorization', bearer(customer))
      .send({ merchantOrderId: subEarning?.merchant_order_id })
      .expect(200);
    await h.deliverWebhooks();
    const refund = await h.db
      .selectFrom('refunds')
      .select(['amount_fils', 'service_fee_fils', 'status'])
      .where('merchant_order_id', '=', subEarning?.merchant_order_id as string)
      .executeTakeFirstOrThrow();
    expect(refund).toEqual({ amount_fils: 23_900, service_fee_fils: 2_400, status: 'succeeded' });
    const after = await h.db
      .selectFrom('merchant_earnings')
      .select(['refunded_fils', 'service_fee_refunded_fils'])
      .where('id', '=', subEarning?.id as string)
      .executeTakeFirstOrThrow();
    expect(after).toEqual({ refunded_fils: 21_500, service_fee_refunded_fils: 2_400 });
    const credit = (await docsOf(bearer(customer), '/v1/me/documents')).find(
      (d) => d.kind === 'service_fee_credit_note',
    );
    expect(credit?.number).toMatch(/^JSC-/);
    expect(credit?.totalFils).toBe(2_400);
    expect(await unbalanced()).toBe(0);
  });

  it('refuses an order when the fee changed after the quote', async () => {
    const shop = await approvedShop(h);
    await switchTo(shop.businessId, 'plan.retail');
    const p = await listedProduct(h, shop, [{ priceFils: 10_000, stock: 5 }]);
    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, p.variantIds[0] as string, 1);
    const quote = await quoteFor(h, customer, addressId);
    expect(quote.serviceFeeFils).toBe(1_200);
    await h
      .http()
      .post('/v1/admin/billing/service-fee-rules')
      .set('Authorization', finance)
      .send({
        mode: 'shop',
        businessId: shop.businessId,
        feeBps: 800,
        reason: 'Fictional negotiated rate',
      })
      .expect(201);
    h.clock.advance(1);
    const res = await placeOrder(h, customer, quote.quoteId);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('QUOTE_STALE');
    const again = await quoteFor(h, customer, addressId);
    expect(again.groups[0]?.serviceFee).toEqual({ rateBps: 800, feeFils: 800, vatFils: 0 });
  });
});

describe('customer service fee on appointments', () => {
  it('adds the fee to what the customer pays, keeps the business price whole', async () => {
    const v = await approvedVenue(h);
    await switchTo(v.businessId, 'plan.services');
    const user = await signUp(h, uniqueEmail('fee-booker'));
    const booking = await held(h, user, {
      branchId: v.branchId,
      serviceId: v.serviceId,
      startAt: dubaiDay(h, 3).at('10:00'),
    });
    const fee = Math.round((booking.priceFils * 1_400) / 10_000);
    expect(booking.serviceFee).toEqual({ rateBps: 1_400, feeFils: fee, vatFils: 0 });
    expect(booking.payableFils).toBe(booking.priceFils + fee);
    const paid = payBookingResponseSchema.parse(await payBooking(h, user, booking.id));
    expect(paid.amountFils).toBe(booking.priceFils + fee);
    const confirmed = bookingSchema.parse(await getBooking(h, user, booking.id));
    expect(confirmed.status).toBe('confirmed');
    // A free cancellation would return the price and the whole fee.
    expect(confirmed.cancelRefundFils).toBe(booking.priceFils + fee);
    const earning = await h.db
      .selectFrom('merchant_earnings')
      .select(['gross_fils', 'commission_fils', 'service_fee_fils', 'pricing_model'])
      .where('booking_id', '=', booking.id)
      .executeTakeFirstOrThrow();
    expect(earning).toEqual({
      gross_fils: booking.priceFils,
      commission_fils: 0,
      service_fee_fils: fee,
      pricing_model: 'subscription',
    });
    expect(await unbalanced()).toBe(0);
  });
});
