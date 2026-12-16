import {
  subscriptionCheckoutSchema,
  adminShopperApplicationsSchema,
  businessShopperSchema,
  shopperRequestSchema,
  shoppingQuoteSchema,
  shoppingRequestSchema,
} from '@jays/contracts';
import { SHOPPER_PLAN_KEY } from '@jays/domain';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { approvedShop } from '../testing/commerce.js';
import {
  adminLogin,
  bearer,
  type Harness,
  provisionAdmin,
  signUp,
  startHarness,
  uniqueEmail,
} from '../testing/harness.js';
import { PlatformSettingsService } from '../platform/platform-settings.service.js';
import { NotificationsService } from '../aftercare/notifications.service.js';

// Personal shopper and luxury gifting behind disabled switches (ADR-0049 section 7, migration
// 0038). Rates come from finance settings: 6% customer fee, AED 3,000 goods limit, 10% florist
// commission. Payment for an accepted quote is not available (M-13).
let h: Harness;
let ops: string;
beforeAll(async () => {
  h = await startHarness();
  ops = bearer(await adminLogin(h, await provisionAdmin(h, ['operations', 'compliance'])));
});
afterEach(async () => {
  await h.db.deleteFrom('platform_settings').execute();
  h.app.get(PlatformSettingsService).invalidate();
});
afterAll(async () => {
  await h.close();
});

const toggle = (key: string, enabled: boolean) =>
  h
    .http()
    .put(`/v1/admin/settings/switches/${key}`)
    .set('Authorization', ops)
    .send({ enabled, reason: 'Integration test of the disabled feature' });

const bio = {
  en: 'Fictional luxury shopper in Dubai.',
  ar: 'متسوق تجريبي في دبي للمنتجات الفاخرة',
};

async function approvedShopper(subscribe = true) {
  const shop = await approvedShop(h);
  await h
    .http()
    .put(`/v1/businesses/${shop.businessId}/shopper/profile`)
    .set('Authorization', bearer(shop.owner))
    .send({ emirates: ['DXB'], specialties: ['watches'], bio })
    .expect(200);
  await h
    .http()
    .post(`/v1/admin/shopper/profiles/${shop.businessId}/decision`)
    .set('Authorization', ops)
    .send({ decision: 'approve', reason: 'Fictional checks passed' })
    .expect(200);
  if (subscribe) {
    // The Personal Shopper plan is not on sale before launch, so the test inserts it directly.
    const now = h.clock.now();
    await h.db
      .insertInto('business_subscriptions')
      .values({
        business_id: shop.businessId,
        plan_key: SHOPPER_PLAN_KEY,
        billing_interval: 'month',
        status: 'active',
        current_period_start: now,
        current_period_end: new Date(now.getTime() + 30 * 86_400_000),
        started_at: now,
      })
      .execute();
  }
  return shop;
}

const request = (session: { tokens: { accessToken: string } }, body: Record<string, unknown>) =>
  h
    .http()
    .post('/v1/me/shopping-requests')
    .set('Authorization', bearer(session))
    .send({
      kind: 'shopping',
      emirateCode: 'DXB',
      title: 'Fictional watch',
      details: 'A fictional limited edition watch, boxed.',
      budgetFils: 250_000,
      ...body,
    });

describe('personal shopper (ADR-0049 section 7)', () => {
  it('is off by default: every customer and shopper route answers 503', async () => {
    const customer = await signUp(h, uniqueEmail('ps-off'));
    const res = await request(customer, {}).expect(503);
    expect(res.body.error.code).toBe('FEATURE_PAUSED');
    await h
      .http()
      .get('/v1/me/shopping-requests')
      .set('Authorization', bearer(customer))
      .expect(503);
    const shop = await approvedShop(h);
    await h
      .http()
      .put(`/v1/businesses/${shop.businessId}/shopper/profile`)
      .set('Authorization', bearer(shop.owner))
      .send({ emirates: ['DXB'], bio })
      .expect(503);
    const view = businessShopperSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${shop.businessId}/shopper`)
          .set('Authorization', bearer(shop.owner))
          .expect(200)
      ).body,
    );
    expect(view).toMatchObject({ shopperEnabled: false, giftingEnabled: false, profile: null });
    // Admin applications work with the switch off, so launch can be prepared.
    await h.http().get('/v1/admin/shopper').set('Authorization', ops).expect(200);
  });

  it('refuses to switch on in production until launch is authorized', async () => {
    const settings = h.app.get(PlatformSettingsService) as unknown as { env: { APP_ENV: string } };
    const env = settings.env;
    settings.env = { ...env, APP_ENV: 'production' };
    try {
      const res = await toggle('personal_shopper', true).expect(409);
      expect(res.body.error.code).toBe('LAUNCH_NOT_APPROVED');
      await toggle('luxury_gifting', true).expect(409);
    } finally {
      settings.env = env;
    }
  });

  it('runs request, quote with the 6% fee and accept on staging, without payment', async () => {
    await toggle('personal_shopper', true).expect(200);
    const shopper = await approvedShopper();
    const unsubscribed = await approvedShopper(false);
    const customer = await signUp(h, uniqueEmail('ps-customer'));

    // Goods over the AED 3,000 launch limit are refused.
    expect((await request(customer, { budgetFils: 300_001 }).expect(422)).body.error.code).toBe(
      'GOODS_LIMIT',
    );
    // Gift requests need the second switch.
    await request(customer, { kind: 'gift' }).expect(503);
    const created = shoppingRequestSchema.parse((await request(customer, {}).expect(201)).body);
    expect(created).toMatchObject({ status: 'open', payment: 'not_available', quotes: [] });

    // A shopper without the subscription cannot see requests.
    const denied = await h
      .http()
      .get(`/v1/businesses/${unsubscribed.businessId}/shopper/requests`)
      .set('Authorization', bearer(unsubscribed.owner))
      .expect(402);
    expect(denied.body.error.code).toBe('SHOPPER_SUBSCRIPTION_REQUIRED');

    const open = (
      await h
        .http()
        .get(`/v1/businesses/${shopper.businessId}/shopper/requests`)
        .set('Authorization', bearer(shopper.owner))
        .expect(200)
    ).body.map((r: unknown) => shopperRequestSchema.parse(r));
    expect(open.map((r: { id: string }) => r.id)).toContain(created.id);
    expect(JSON.stringify(open)).not.toContain(customer.email);

    const quoteUrl = `/v1/businesses/${shopper.businessId}/shopper/requests/${created.id}/quotes`;
    const tooMuch = await h
      .http()
      .post(quoteUrl)
      .set('Authorization', bearer(shopper.owner))
      .send({ goodsFils: 300_001, labourFils: 0 })
      .expect(422);
    expect(tooMuch.body.error.code).toBe('GOODS_LIMIT');
    // The 6% fee is on goods plus labour (2,850 → 171); delivery is outside it.
    let quote = shoppingQuoteSchema.parse(
      (
        await h
          .http()
          .post(quoteUrl)
          .set('Authorization', bearer(shopper.owner))
          .send({ goodsFils: 250_000, labourFils: 35_000, deliveryFils: 2_000 })
          .expect(201)
      ).body,
    );
    expect(quote).toMatchObject({ feeBps: 600, feeFils: 17_100, totalFils: 304_100 });
    expect(
      (
        await h
          .http()
          .post(quoteUrl)
          .set('Authorization', bearer(shopper.owner))
          .send({ goodsFils: 1_000, labourFils: 0 })
          .expect(409)
      ).body.error.code,
    ).toBe('ALREADY_QUOTED');

    // After withdrawing, the shopper can quote again, and their request list shows the new
    // quote rather than the withdrawn one (the page offers the form only after a withdrawal).
    await h
      .http()
      .post(`/v1/businesses/${shopper.businessId}/shopper/quotes/${quote.id}/withdraw`)
      .set('Authorization', bearer(shopper.owner))
      .expect(204);
    const myQuote = async () =>
      (
        await h
          .http()
          .get(`/v1/businesses/${shopper.businessId}/shopper/requests`)
          .set('Authorization', bearer(shopper.owner))
          .expect(200)
      ).body.find((r: { id: string }) => r.id === created.id).myQuote;
    expect((await myQuote()).status).toBe('withdrawn');
    quote = shoppingQuoteSchema.parse(
      (
        await h
          .http()
          .post(quoteUrl)
          .set('Authorization', bearer(shopper.owner))
          .send({ goodsFils: 250_000, labourFils: 35_000, deliveryFils: 2_000 })
          .expect(201)
      ).body,
    );
    expect(await myQuote()).toMatchObject({ id: quote.id, status: 'submitted' });

    const accepted = shoppingRequestSchema.parse(
      (
        await h
          .http()
          .post(`/v1/me/shopping-requests/${created.id}/quotes/${quote.id}/accept`)
          .set('Authorization', bearer(customer))
          .expect(200)
      ).body,
    );
    expect(accepted).toMatchObject({
      status: 'accepted',
      acceptedQuoteId: quote.id,
      payment: 'not_available',
    });
    // Nothing was charged: no invoice, payment or ledger entry refers to the request.
    const { count } = await h.db
      .selectFrom('ledger_transactions')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('source_id', '=', created.id)
      .executeTakeFirstOrThrow();
    expect(Number(count)).toBe(0);

    // Another customer cannot see the request.
    const other = await signUp(h, uniqueEmail('ps-other'));
    await h
      .http()
      .get(`/v1/me/shopping-requests/${created.id}`)
      .set('Authorization', bearer(other))
      .expect(404);
  });

  it('sells the Personal Shopper plan only to an approved shopper while the switch is on', async () => {
    const shop = await approvedShop(h);
    const subscribe = () =>
      h
        .http()
        .post(`/v1/businesses/${shop.businessId}/billing/subscription`)
        .set('Authorization', bearer(shop.owner))
        .send({ planKey: SHOPPER_PLAN_KEY, interval: 'month' });
    expect((await subscribe().expect(503)).body.error.code).toBe('FEATURE_PAUSED');
    await toggle('personal_shopper', true).expect(200);
    expect((await subscribe().expect(403)).body.error.code).toBe('SHOPPER_NOT_APPROVED');
    await h
      .http()
      .put(`/v1/businesses/${shop.businessId}/shopper/profile`)
      .set('Authorization', bearer(shop.owner))
      .send({ emirates: ['DXB'], bio })
      .expect(200);
    await h
      .http()
      .post(`/v1/admin/shopper/profiles/${shop.businessId}/decision`)
      .set('Authorization', ops)
      .send({ decision: 'approve', reason: 'Fictional checks passed' })
      .expect(200);
    const checkout = subscriptionCheckoutSchema.parse((await subscribe().expect(201)).body);
    expect(checkout.invoice.subtotalFils).toBe(29_900);
    await h
      .http()
      .post(`/v1/mock-psp/intents/${checkout.payment!.intentId}/confirm`)
      .send({ clientSecret: checkout.payment!.clientSecret, outcome: 'success' })
      .expect(200);
    await h.deliverWebhooks();
    const view = businessShopperSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${shop.businessId}/shopper`)
          .set('Authorization', bearer(shop.owner))
          .expect(200)
      ).body,
    );
    expect(view.subscribed).toBe(true);
    // Not a target for a plan change from another plan.
    const retail = await approvedShop(h);
    await h
      .http()
      .post(`/v1/businesses/${retail.businessId}/billing/subscription/change`)
      .set('Authorization', bearer(retail.owner))
      .send({ planKey: SHOPPER_PLAN_KEY, interval: 'month' })
      .expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
  });

  it('gift quotes name an approved florist and keep a 10% arrangement commission', async () => {
    await toggle('personal_shopper', true).expect(200);
    await toggle('luxury_gifting', true).expect(200);
    const shopper = await approvedShopper();
    const florist = await approvedShop(h);
    await h
      .http()
      .put(`/v1/businesses/${florist.businessId}/shopper/gift-partner`)
      .set('Authorization', bearer(florist.owner))
      .send({ note: { en: 'Fictional florist in Dubai.', ar: 'بائع زهور تجريبي في دبي' } })
      .expect(200);
    const customer = await signUp(h, uniqueEmail('ps-gift'));
    const gift = shoppingRequestSchema.parse(
      (await request(customer, { kind: 'gift', giftMessage: 'Happy birthday' }).expect(201)).body,
    );
    const quoteUrl = `/v1/businesses/${shopper.businessId}/shopper/requests/${gift.id}/quotes`;
    const body = {
      goodsFils: 100_000,
      labourFils: 10_000,
      arrangementFils: 20_000,
      floristBusinessId: florist.businessId,
    };
    const send = () =>
      h.http().post(quoteUrl).set('Authorization', bearer(shopper.owner)).send(body);
    expect(
      (
        await h
          .http()
          .post(quoteUrl)
          .set('Authorization', bearer(shopper.owner))
          .send({ goodsFils: 100_000, labourFils: 0 })
          .expect(422)
      ).body.error.code,
    ).toBe('FLORIST_REQUIRED');
    expect((await send().expect(422)).body.error.code).toBe('FLORIST_NOT_APPROVED');

    const apps = adminShopperApplicationsSchema.parse(
      (
        await h
          .http()
          .post(`/v1/admin/shopper/gift-partners/${florist.businessId}/decision`)
          .set('Authorization', ops)
          .send({ decision: 'approve', reason: 'Fictional checks passed' })
          .expect(200)
      ).body,
    );
    expect(apps.shoppers.some((s) => s.businessId === shopper.businessId)).toBe(true);

    const quote = shoppingQuoteSchema.parse((await send().expect(201)).body);
    expect(quote).toMatchObject({ feeFils: 6_600, totalFils: 136_600 });
    expect(quote.florist?.businessId).toBe(florist.businessId);
    const row = await h.db
      .selectFrom('shopping_quotes')
      .select(['arrangement_commission_bps', 'arrangement_commission_fils'])
      .where('id', '=', quote.id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ arrangement_commission_bps: 1_000, arrangement_commission_fils: 2_000 });

    // The customer chooses it: the shopper and the florist hear about it in the app, and the
    // florist sees the arrangement, its commission and what it would receive.
    await h
      .http()
      .post(`/v1/me/shopping-requests/${gift.id}/quotes/${quote.id}/accept`)
      .set('Authorization', bearer(customer))
      .expect(200);
    const events = await h.db
      .selectFrom('outbox')
      .select(['id', 'event_type'])
      .where(sql<boolean>`payload->>'requestId' = ${gift.id}`)
      .execute();
    expect(events.map((e) => e.event_type).sort()).toEqual([
      'shopping.arrangement_confirmed',
      'shopping.quote_accepted',
      'shopping.quote_received',
    ]);
    await h.app.get(NotificationsService).dispatch(
      10,
      events.map((e) => e.id),
    );
    const notes = await h.db
      .selectFrom('notifications')
      .select(['user_id', 'event_type', 'link'])
      .where('event_type', 'in', [
        'shopping.quote_received',
        'shopping.quote_accepted',
        'shopping.arrangement_confirmed',
      ])
      .where('user_id', 'in', [customer.user.id, shopper.owner.user.id, florist.owner.user.id])
      .execute();
    expect(notes).toEqual(
      expect.arrayContaining([
        {
          user_id: customer.user.id,
          event_type: 'shopping.quote_received',
          link: `/shopping/${gift.id}`,
        },
        {
          user_id: shopper.owner.user.id,
          event_type: 'shopping.quote_accepted',
          link: `/business/${shopper.businessId}/shopper`,
        },
        {
          user_id: florist.owner.user.id,
          event_type: 'shopping.arrangement_confirmed',
          link: `/business/${florist.businessId}/shopper`,
        },
      ]),
    );
    const floristView = businessShopperSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${florist.businessId}/shopper`)
          .set('Authorization', bearer(florist.owner))
          .expect(200)
      ).body,
    );
    expect(floristView.arrangements).toEqual([
      expect.objectContaining({
        quoteId: quote.id,
        status: 'accepted',
        giftMessage: 'Happy birthday',
        arrangementFils: 20_000,
        commissionBps: 1_000,
        commissionFils: 2_000,
        payoutFils: 18_000,
      }),
    ]);
    expect(JSON.stringify(floristView.arrangements)).not.toContain(customer.email);
  });
});
