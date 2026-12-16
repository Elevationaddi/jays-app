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
    expect(list.placements).toHaveLength(9);
    expect(list.bookings.length).toBeGreaterThan(0);
  });

  it('sells sponsored recommendations for one listing, shown beside other stores only', async () => {
    const shop = await subscribed();
    const { productId } = await listedProduct(h, shop);
    const view = await ads(shop);
    expect(view.placements.find((p) => p.key === 'sponsored_recommendations')).toMatchObject({
      unitFils: 15_900,
      unit: 'month',
      blockers: [],
    });
    expect((await book(shop, { placement: 'sponsored_recommendations' })).body.error.code).toBe(
      'INVALID_TARGET',
    );
    const checkout = adCheckoutSchema.parse(
      (await book(shop, { placement: 'sponsored_recommendations', productId }).expect(201)).body,
    );
    expect(checkout.booking).toMatchObject({ amountFils: 15_900, reviewStatus: 'not_required' });
    await confirm(checkout.payment!);

    const recs = async (exclude?: string) =>
      sponsoredListSchema.parse(
        (
          await h
            .http()
            .get('/v1/sponsored')
            .query({
              surface: 'recommendations',
              mode: 'shop',
              ...(exclude ? { excludeBusinessId: exclude } : {}),
            })
            .expect(200)
        ).body,
      ).items;
    expect((await recs()).find((i) => i.bookingId === checkout.booking.id)).toMatchObject({
      kind: 'product',
      productId,
      banner: null,
    });
    // Not shown on the advertiser's own product page.
    expect((await recs(shop.businessId)).some((i) => i.bookingId === checkout.booking.id)).toBe(
      false,
    );
  });

  it('holds a homepage banner for review before payment, then shows its words first', async () => {
    const shop = await subscribed();
    const banner = {
      headline: { en: 'Winter oud week', ar: 'أسبوع العود الشتوي' },
      body: { en: 'Fictional demo banner text.', ar: 'نص إعلان تجريبي خيالي.' },
    };
    const start = new Date(h.clock.now().getTime() + 2 * DAY).toISOString().slice(0, 10);
    expect((await book(shop, { placement: 'home_banner', startDate: start })).status).toBe(422);
    expect(
      (await book(shop, { placement: 'home_spotlight', startDate: start, banner })).body.error.code,
    ).toBe('INVALID_TARGET');

    const checkout = adCheckoutSchema.parse(
      (await book(shop, { placement: 'home_banner', startDate: start, banner }).expect(201)).body,
    );
    expect(checkout.payment).toBeNull();
    expect(checkout.booking).toMatchObject({
      status: 'pending',
      reviewStatus: 'awaiting',
      amountFils: 59_900,
      banner,
    });
    // Cannot be paid, by card or by bank transfer, until the words are approved.
    const pay = await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/billing/invoices/${checkout.booking.invoiceId}/pay`)
      .set('Authorization', bearer(shop.owner));
    expect(pay.status).toBe(409);
    expect(pay.body.error.code).toBe('AD_AWAITING_REVIEW');
    const finance = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
    const transfer = await h
      .http()
      .post('/v1/admin/billing/bank-transfers')
      .set('Authorization', finance)
      .send({
        invoiceId: checkout.booking.invoiceId,
        amountFils: 59_900,
        bankReference: 'FICT-BANNER-1',
        receivedOn: uaeToday(h.clock.now()),
      });
    expect(transfer.status).toBe(409);
    expect(transfer.body.error.code).toBe('AD_AWAITING_REVIEW');

    // Finance alone cannot review; promotions.manage (operations) can.
    await h
      .http()
      .post(`/v1/admin/billing/ads/${checkout.booking.id}/review`)
      .set('Authorization', finance)
      .send({ decision: 'approve', reason: 'Looks fine' })
      .expect(403);
    const reviewer = bearer(
      await adminLogin(h, await provisionAdmin(h, ['finance', 'operations'])),
    );
    const reviewed = adminAdsSchema.parse(
      (
        await h
          .http()
          .post(`/v1/admin/billing/ads/${checkout.booking.id}/review`)
          .set('Authorization', reviewer)
          .send({ decision: 'approve', reason: 'Clear and accurate' })
          .expect(200)
      ).body,
    );
    expect(reviewed.bookings.find((b) => b.id === checkout.booking.id)).toMatchObject({
      reviewStatus: 'approved',
    });
    const again = await h
      .http()
      .post(`/v1/admin/billing/ads/${checkout.booking.id}/review`)
      .set('Authorization', reviewer)
      .send({ decision: 'reject', reason: 'Changed my mind' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('NOT_AWAITING_REVIEW');

    const intent = (
      await h
        .http()
        .post(
          `/v1/businesses/${shop.businessId}/billing/invoices/${checkout.booking.invoiceId}/pay`,
        )
        .set('Authorization', bearer(shop.owner))
        .expect(200)
    ).body as { intentId: string; clientSecret: string };
    await confirm(intent);
    expect((await ads(shop)).bookings.find((b) => b.id === checkout.booking.id)).toMatchObject({
      status: 'booked',
    });

    // Once its week starts, the banner is the first sponsored item on the home page.
    h.clock.advance(2 * 86_400 + 3_600);
    const items = sponsoredListSchema.parse(
      (await h.http().get('/v1/sponsored?surface=home&mode=shop').expect(200)).body,
    ).items;
    expect(items[0]).toMatchObject({ bookingId: checkout.booking.id, banner });
    expect(await unbalanced()).toBe(0);
  });

  it('rejecting a banner voids the invoice and frees the slot', async () => {
    const shop = await subscribed();
    const banner = {
      headline: { en: 'Demo sale', ar: 'تخفيضات تجريبية' },
      body: { en: 'Fictional words to reject.', ar: 'كلمات خيالية للرفض.' },
    };
    const start = new Date(h.clock.now().getTime() + 10 * DAY).toISOString().slice(0, 10);
    const checkout = adCheckoutSchema.parse(
      (await book(shop, { placement: 'home_banner', startDate: start, banner }).expect(201)).body,
    );
    const reviewer = bearer(
      await adminLogin(h, await provisionAdmin(h, ['finance', 'operations'])),
    );
    await h
      .http()
      .post(`/v1/admin/billing/ads/${checkout.booking.id}/review`)
      .set('Authorization', reviewer)
      .send({ decision: 'reject', reason: 'Claims a discount the store does not offer' })
      .expect(200);
    expect((await ads(shop)).bookings.find((b) => b.id === checkout.booking.id)).toMatchObject({
      status: 'canceled',
      reviewStatus: 'rejected',
      reviewReason: 'Claims a discount the store does not offer',
    });
    const inv = await h.db
      .selectFrom('billing_invoices')
      .select('status')
      .where('id', '=', checkout.booking.invoiceId)
      .executeTakeFirstOrThrow();
    expect(inv.status).toBe('void');
    // The slot (capacity 1) is free again.
    await book(shop, { placement: 'home_banner', startDate: start, banner }).expect(201);
  });
});
