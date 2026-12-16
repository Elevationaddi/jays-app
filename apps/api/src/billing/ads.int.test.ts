import {
  adCheckoutSchema,
  adminAdsSchema,
  businessAdsSchema,
  businessBillingSchema,
  sponsoredListSchema,
  subscriptionCheckoutSchema,
} from '@jays/contracts';
import { uaeToday } from '@jays/domain';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approvedShop, listedProduct } from '../testing/commerce.js';
import {
  adminLogin,
  bearer,
  type Harness,
  provisionAdmin,
  startHarness,
} from '../testing/harness.js';
import { AdsService } from './ads.service.js';

// Paid placements (ADR-0049 C5b, migration 0037). Seeded prices: Featured Product AED 59 a week,
// Local Area Boost AED 99 a month, Homepage Spotlight AED 299 a week.
const DAY = 86_400_000;
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h.close();
});

type Shop = Awaited<ReturnType<typeof approvedShop>>;

async function confirm(payment: { intentId: string; clientSecret: string }) {
  await h
    .http()
    .post(`/v1/mock-psp/intents/${payment.intentId}/confirm`)
    .send({ clientSecret: payment.clientSecret, outcome: 'success' })
    .expect(200);
  await h.deliverWebhooks();
}

async function subscribed() {
  const shop = await approvedShop(h);
  const res = await h
    .http()
    .post(`/v1/businesses/${shop.businessId}/billing/subscription`)
    .set('Authorization', bearer(shop.owner))
    .send({ planKey: 'plan.retail', interval: 'month' })
    .expect(201);
  await confirm(subscriptionCheckoutSchema.parse(res.body).payment!);
  return shop;
}

const book = (shop: Shop, body: Record<string, unknown>) =>
  h
    .http()
    .post(`/v1/businesses/${shop.businessId}/ads`)
    .set('Authorization', bearer(shop.owner))
    .send({ startDate: uaeToday(h.clock.now()), units: 1, ...body });

async function ads(shop: Shop) {
  const res = await h
    .http()
    .get(`/v1/businesses/${shop.businessId}/ads`)
    .set('Authorization', bearer(shop.owner))
    .expect(200);
  return businessAdsSchema.parse(res.body);
}

async function ledger(account: string, sourceId: string) {
  const { rows } = await sql<{ debit: string; credit: string }>`
    SELECT coalesce(sum(e.debit_fils), 0) AS debit, coalesce(sum(e.credit_fils), 0) AS credit
    FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id
    WHERE e.account = ${account} AND t.source_id = ${sourceId}`.execute(h.db);
  return { debit: Number(rows[0]!.debit), credit: Number(rows[0]!.credit) };
}

async function unbalanced() {
  const { rows } = await sql<{ n: string }>`
    SELECT count(*) AS n FROM (
      SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
      HAVING sum(debit_fils) <> sum(credit_fils)) t`.execute(h.db);
  return Number(rows[0]?.n ?? 0);
}

describe('paid placements', () => {
  it('books a featured product, shows it as sponsored once paid, and earns it when it starts', async () => {
    const shop = await subscribed();
    const { productId } = await listedProduct(h, shop);
    const view = await ads(shop);
    expect(view.available).toBe(true);
    expect(view.placements.find((p) => p.key === 'featured_product')).toMatchObject({
      unitFils: 5_900,
      unit: 'week',
      blockers: [],
    });
    // A shop cannot feature a service.
    expect(view.placements.find((p) => p.key === 'featured_service')?.blockers).toContain(
      'mode_not_active',
    );

    const res = await book(shop, { placement: 'featured_product', productId, units: 2 }).expect(
      201,
    );
    const checkout = adCheckoutSchema.parse(res.body);
    expect(checkout.booking).toMatchObject({
      status: 'pending',
      phase: 'awaiting_payment',
      amountFils: 11_800,
      // JOIE is not VAT registered yet, so no VAT is added (vat_bps 0).
      totalFils: 11_800,
      units: 2,
    });
    const sponsored = () =>
      h
        .http()
        .get('/v1/sponsored?surface=home&mode=shop')
        .expect(200)
        .then((r) => sponsoredListSchema.parse(r.body).items);
    expect((await sponsored()).some((i) => i.bookingId === checkout.booking.id)).toBe(false);
    // The placement invoice sits beside the plan: it does not block plan changes.
    const billing = businessBillingSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${shop.businessId}/billing`)
          .set('Authorization', bearer(shop.owner))
          .expect(200)
      ).body,
    );
    expect(billing.openInvoice).toBeNull();

    await confirm(checkout.payment!);
    const paid = (await ads(shop)).bookings[0]!;
    expect(paid).toMatchObject({ status: 'booked', phase: 'running' });
    // Paid ahead: deferred until the scheduler sees it has started.
    expect(await ledger('deferred_revenue', checkout.booking.invoiceId)).toEqual({
      debit: 0,
      credit: 11_800,
    });

    const items = await sponsored();
    const item = items.find((i) => i.bookingId === checkout.booking.id);
    expect(item).toMatchObject({
      sponsored: true,
      kind: 'product',
      productId,
      priceFils: 10_500,
      title: { en: 'Fictional Serum', ar: 'سيروم تجريبي' },
    });
    expect(item?.imageUrl).toMatch(/\/media\//);

    const svc = h.app.get(AdsService);
    expect((await svc.runSchedule(h.clock.now())).released).toBeGreaterThanOrEqual(1);
    await svc.runSchedule(h.clock.now());
    expect(await ledger('advertising_revenue', checkout.booking.id)).toEqual({
      debit: 0,
      credit: 11_800,
    });

    await h
      .http()
      .post(`/v1/sponsored/${checkout.booking.id}/events`)
      .send({ kind: 'impression' })
      .expect(204);
    await h
      .http()
      .post(`/v1/sponsored/${checkout.booking.id}/events`)
      .send({ kind: 'click' })
      .expect(204);
    expect((await ads(shop)).bookings[0]).toMatchObject({ impressions: 1, clicks: 1 });

    // A paid placement cannot be canceled (no refunds for placements yet).
    const cancel = await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/ads/${checkout.booking.id}/cancel`)
      .set('Authorization', bearer(shop.owner))
      .expect(409);
    expect(cancel.body.error.code).toBe('AD_NOT_CANCELABLE');
    expect(await unbalanced()).toBe(0);
  });

  it('never sells more slots than the capacity, even at the same moment', async () => {
    await h.db
      .updateTable('ad_placements')
      .set({ capacity: 1 })
      .where('key', '=', 'local_area')
      .execute();
    try {
      const [a, b] = await Promise.all([subscribed(), subscribed()]);
      const body = {
        placement: 'local_area',
        emirateCode: 'AUH',
        startDate: new Date(h.clock.now().getTime() + 40 * DAY).toISOString().slice(0, 10),
      };
      const results = await Promise.all([book(a, body), book(b, body)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)?.body.error.code).toBe('PLACEMENT_FULL');
      // Another emirate is a separate slot.
      const loser = results[0]!.status === 409 ? a : b;
      await book(loser, { ...body, emirateCode: 'SHJ' }).expect(201);
    } finally {
      await h.db
        .updateTable('ad_placements')
        .set({ capacity: 5 })
        .where('key', '=', 'local_area')
        .execute();
    }
  });

  it('releases an unpaid slot when its start day passes, and lets the owner cancel it before', async () => {
    const shop = await subscribed();
    const start = new Date(h.clock.now().getTime() + 3 * DAY).toISOString().slice(0, 10);
    const first = adCheckoutSchema.parse(
      (await book(shop, { placement: 'home_spotlight', startDate: start }).expect(201)).body,
    );
    const again = await book(shop, { placement: 'home_spotlight', startDate: start });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_BOOKED');

    const canceled = businessAdsSchema.parse(
      (
        await h
          .http()
          .post(`/v1/businesses/${shop.businessId}/ads/${first.booking.id}/cancel`)
          .set('Authorization', bearer(shop.owner))
          .expect(200)
      ).body,
    );
    expect(canceled.bookings[0]).toMatchObject({ status: 'canceled', phase: 'canceled' });

    const second = adCheckoutSchema.parse(
      (await book(shop, { placement: 'home_spotlight', startDate: start }).expect(201)).body,
    );
    await h.app.get(AdsService).runSchedule(new Date(h.clock.now().getTime() + 4 * DAY));
    const after = await ads(shop);
    expect(after.bookings.find((b) => b.id === second.booking.id)?.status).toBe('canceled');
    const inv = await h.db
      .selectFrom('billing_invoices')
      .select('status')
      .where('id', '=', second.booking.invoiceId)
      .executeTakeFirstOrThrow();
    expect(inv.status).toBe('void');
  });

  it('checks the plan, dates, targets and eligibility', async () => {
    const noPlan = await approvedShop(h);
    const none = await book(noPlan, { placement: 'home_spotlight' });
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe('SUBSCRIPTION_NOT_ACTIVE');

    const shop = await subscribed();
    expect(
      (await book(shop, { placement: 'home_spotlight', startDate: '2020-01-01' })).body.error.code,
    ).toBe('START_DATE_INVALID');
    expect((await book(shop, { placement: 'category_spotlight' })).body.error.code).toBe(
      'INVALID_TARGET',
    );
    expect((await book(shop, { placement: 'featured_service' })).body.error.code).toBe(
      'PLACEMENT_NOT_ELIGIBLE',
    );
    expect((await book(shop, { placement: 'home_spotlight', units: 5 })).body.error.code).toBe(
      'TOO_MANY_UNITS',
    );
    // New Business Spotlight: only within 90 days of approval.
    await h.db
      .updateTable('businesses')
      .set({ reviewed_at: new Date(h.clock.now().getTime() - 100 * DAY) })
      .where('id', '=', shop.businessId)
      .execute();
    expect((await ads(shop)).placements.find((p) => p.key === 'new_business')?.blockers).toEqual([
      'not_new_business',
    ]);
    expect((await book(shop, { placement: 'new_business' })).body.error.code).toBe(
      'PLACEMENT_NOT_ELIGIBLE',
    );

    const admin = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
    const list = adminAdsSchema.parse(
      (await h.http().get('/v1/admin/billing/ads').set('Authorization', admin).expect(200)).body,
    );
    expect(list.placements).toHaveLength(7);
    expect(list.bookings.length).toBeGreaterThan(0);
  });
});
