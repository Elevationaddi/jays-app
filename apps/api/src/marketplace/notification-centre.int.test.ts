import {
  adminAlertPageSchema,
  businessWaitlistSchema,
  featuredItemSchema,
  featuredListSchema,
  notificationPreferencesSchema,
  promoCodeSchema,
  promoRedemptionListSchema,
  userSessionListSchema,
} from '@jays/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotificationsService } from '../aftercare/notifications.service.js';
import { approvedVenue, dubaiDay } from '../testing/booking.js';
import {
  addToCart,
  approvedShop,
  customerWithAddress,
  listedProduct,
  pay,
  placedOrder,
} from '../testing/commerce.js';
import {
  adminLogin,
  bearer,
  type Harness,
  PASSWORD,
  provisionAdmin,
  signUp,
  startHarness,
  uniqueEmail,
} from '../testing/harness.js';

/** Phase 17 (ADR-0043): notification centre, account security, curation, eligibility. */

let h: Harness;
const admins: Record<string, { email: string; secret: string }> = {};

beforeAll(async () => {
  h = await startHarness();
  for (const [name, roles] of Object.entries({
    finance: ['finance'],
    support: ['support'],
    operations: ['operations'],
    catalog: ['catalog'],
  })) {
    admins[name] = await provisionAdmin(h, roles);
  }
});
afterAll(async () => {
  await h.close();
});

async function as(name: string) {
  return bearer(await adminLogin(h, admins[name] as { email: string; secret: string }));
}

const iso = (offsetMs: number) => new Date(h.clock.now().getTime() + offsetMs).toISOString();
const DAY = 86_400_000;

/** Queues an outbox event and delivers just that one. */
async function deliver(eventType: string, payload: Record<string, unknown>) {
  const row = await h.db
    .insertInto('outbox')
    .values({
      event_type: eventType,
      payload: JSON.stringify(payload),
      available_at: h.clock.now(),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await h.app.get(NotificationsService).dispatch(5, [row.id]);
  return row.id;
}

async function notesOf(userId: string, eventType: string) {
  return h.db
    .selectFrom('notifications')
    .select(['title', 'body', 'link'])
    .where('user_id', '=', userId)
    .where('event_type', '=', eventType)
    .execute();
}

describe('notification preferences', () => {
  it('mutes optional categories only, and skips a muted event', async () => {
    const shop = await approvedShop(h);
    const product = await listedProduct(h, shop, [{ priceFils: 5_000, stock: 3 }]);
    const [muted, open] = await Promise.all([signUp(h), signUp(h)]);

    const initial = await h
      .http()
      .get('/v1/me/notification-preferences')
      .set('Authorization', bearer(muted))
      .expect(200);
    expect(notificationPreferencesSchema.parse(initial.body).muted).toEqual([]);
    await h
      .http()
      .put('/v1/me/notification-preferences')
      .set('Authorization', bearer(muted))
      .send({ muted: ['order_updates'] })
      .expect(400);
    const saved = await h
      .http()
      .put('/v1/me/notification-preferences')
      .set('Authorization', bearer(muted))
      .send({ muted: ['back_in_stock', 'reminders'] })
      .expect(200);
    expect(saved.body.muted).toEqual(['back_in_stock', 'reminders']);

    for (const who of [muted, open]) {
      await deliver('product.back_in_stock', {
        variantId: product.variantIds[0],
        userId: who.user.id,
      });
    }
    expect(await notesOf(muted.user.id, 'product.back_in_stock')).toHaveLength(0);
    expect(await notesOf(open.user.id, 'product.back_in_stock')).toHaveLength(1);
  });
});

describe('account security', () => {
  it('changes the password, signs out other devices and sends a security notice', async () => {
    const email = uniqueEmail('secure');
    const first = await signUp(h, email);
    const login = async (password: string) =>
      h.http().post('/v1/auth/login').send({ identifier: email, password });
    const second = (await login(PASSWORD).then((r) => r.body)) as {
      tokens: { accessToken: string; refreshToken: string };
    };

    const devices = userSessionListSchema.parse(
      (await h.http().get('/v1/me/sessions').set('Authorization', bearer(first)).expect(200)).body,
    );
    expect(devices.items.length).toBeGreaterThanOrEqual(2);
    expect(devices.items.filter((d) => d.current)).toHaveLength(1);

    const wrong = await h
      .http()
      .post('/v1/me/password')
      .set('Authorization', bearer(first))
      .send({ currentPassword: 'not-the-password', newPassword: 'A-new-long-passphrase-42' });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.code).toBe('WRONG_PASSWORD');

    const changed = await h
      .http()
      .post('/v1/me/password')
      .set('Authorization', bearer(first))
      .send({ currentPassword: PASSWORD, newPassword: 'A-new-long-passphrase-42' })
      .expect(200);
    expect(changed.body.signedOutOtherSessions).toBeGreaterThanOrEqual(1);

    // The other device can no longer refresh; this one still works.
    await h
      .http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: second.tokens.refreshToken })
      .expect(401);
    await h.http().get('/v1/me').set('Authorization', bearer(first)).expect(200);
    expect((await login(PASSWORD)).status).toBe(401);
    expect((await login('A-new-long-passphrase-42')).status).toBe(200);

    const event = await h.db
      .selectFrom('outbox')
      .select('id')
      .where('event_type', '=', 'security.password_changed')
      .where('payload', '@>', JSON.stringify({ userId: first.user.id }) as never)
      .executeTakeFirstOrThrow();
    await h.app.get(NotificationsService).dispatch(5, [event.id]);
    const [note] = await notesOf(first.user.id, 'security.password_changed');
    expect(note?.title).toBe('Your password was changed');
  });

  it('signs one device out', async () => {
    const email = uniqueEmail('devices');
    const me = await signUp(h, email);
    await h.http().post('/v1/auth/login').send({ identifier: email, password: PASSWORD });
    const list = userSessionListSchema.parse(
      (await h.http().get('/v1/me/sessions').set('Authorization', bearer(me)).expect(200)).body,
    );
    const other = list.items.find((s) => !s.current);
    expect(other).toBeTruthy();
    await h
      .http()
      .delete(`/v1/me/sessions/${other?.id}`)
      .set('Authorization', bearer(me))
      .expect(204);
    await h
      .http()
      .delete(`/v1/me/sessions/${other?.id}`)
      .set('Authorization', bearer(me))
      .expect(404);
    // Someone else's session is not found either.
    const stranger = await signUp(h);
    await h
      .http()
      .delete(`/v1/me/sessions/${list.items[0]?.id}`)
      .set('Authorization', bearer(stranger))
      .expect(404);
  });
});

describe('business and admin notices', () => {
  it('tells the business team about review outcomes and commission changes', async () => {
    const shop = await approvedShop(h);
    await deliver('business.suspended', { businessId: shop.businessId, reason: 'Fictional test' });
    const [suspended] = await notesOf(shop.owner.user.id, 'business.suspended');
    expect(suspended?.body).toContain('Fictional test');

    await h
      .http()
      .post('/v1/admin/finance/fee-rules')
      .set('Authorization', await as('finance'))
      .send({
        mode: 'shop',
        businessId: shop.businessId,
        commissionBps: 1_200,
        reason: 'Fictional rate change',
      })
      .expect(201);
    const event = await h.db
      .selectFrom('outbox')
      .select('id')
      .where('event_type', '=', 'commission.notice')
      .where('payload', '@>', JSON.stringify({ businessId: shop.businessId }) as never)
      .executeTakeFirstOrThrow();
    await h.app.get(NotificationsService).dispatch(5, [event.id]);
    const [note] = await notesOf(shop.owner.user.id, 'commission.notice');
    expect(note?.body).toContain('12%');
    expect(note?.link).toBe(`/business/${shop.businessId}/finance`);
    const notices = await h
      .http()
      .get(`/v1/businesses/${shop.businessId}/finance/commission-notices`)
      .set('Authorization', bearer(shop.owner))
      .expect(200);
    expect(notices.body[0]).toMatchObject({
      scope: 'business',
      newBps: 1_200,
      reason: 'Fictional rate change',
    });
  });

  it('notifies every affected business of a platform-wide change, once, without touching others', async () => {
    const shop = await approvedShop(h);
    const finance = await as('finance');
    // A rate no earlier run used, so the change is real (a same-rate rule sends no notice).
    const rate = 1_000 + Math.floor(Math.random() * 1_000);
    const reason = `Fictional platform change ${crypto.randomUUID()}`;
    // The business's own rule decides its rate: a platform change does not reach it.
    const own = await approvedShop(h);
    await h
      .http()
      .post('/v1/admin/finance/fee-rules')
      .set('Authorization', finance)
      .send({
        mode: 'shop',
        businessId: own.businessId,
        commissionBps: 500,
        reason: 'Fictional own rate',
      })
      .expect(201);
    await h
      .http()
      .post('/v1/admin/finance/fee-rules')
      .set('Authorization', finance)
      .send({ mode: 'shop', commissionBps: rate, reason })
      .expect(201);
    const rows = await h.db
      .selectFrom('commission_notices')
      .select(['business_id', 'scope', 'previous_bps', 'new_bps', 'reason'])
      .where('reason', '=', reason)
      .execute();
    const mine = rows.find((r) => r.business_id === shop.businessId);
    expect(mine).toMatchObject({
      scope: 'platform',
      new_bps: rate,
      reason,
    });
    expect(rows.some((r) => r.business_id === own.businessId)).toBe(false);
    // One notice per business and rule (unique in the database).
    expect(new Set(rows.map((r) => r.business_id)).size).toBe(rows.length);
  });

  it('shows admins only the alerts their role can act on, with read state and muting', async () => {
    await deliver('reconciliation.mismatch', { runId: crypto.randomUUID(), mismatches: 2 });
    const finance = await as('finance');
    const support = await as('support');
    const mine = adminAlertPageSchema.parse(
      (await h.http().get('/v1/admin/alerts').set('Authorization', finance).expect(200)).body,
    );
    expect(mine.items[0]?.eventType).toBe('reconciliation.mismatch');
    expect(mine.unread).toBeGreaterThan(0);
    const theirs = adminAlertPageSchema.parse(
      (await h.http().get('/v1/admin/alerts').set('Authorization', support).expect(200)).body,
    );
    expect(theirs.items.some((a) => a.eventType === 'reconciliation.mismatch')).toBe(false);

    const read = await h
      .http()
      .post('/v1/admin/alerts/read')
      .set('Authorization', finance)
      .send({ ids: [mine.items[0]?.id] })
      .expect(200);
    expect(read.body.unread).toBe(mine.unread - 1);

    await h
      .http()
      .put('/v1/admin/alerts/preferences')
      .set('Authorization', finance)
      .send({ muted: ['reconciliation.mismatch'] })
      .expect(200);
    const after = adminAlertPageSchema.parse(
      (await h.http().get('/v1/admin/alerts').set('Authorization', finance).expect(200)).body,
    );
    expect(after.items.some((a) => a.eventType === 'reconciliation.mismatch')).toBe(false);
    await h
      .http()
      .put('/v1/admin/alerts/preferences')
      .set('Authorization', finance)
      .send({ muted: [] })
      .expect(200);
  });
});

describe('featured curation', () => {
  it('lets operations feature a product and a business, shown only while on sale', async () => {
    const shop = await approvedShop(h);
    const product = await listedProduct(h, shop, [{ priceFils: 7_000, stock: 2 }]);
    const ops = await as('operations');
    await h
      .http()
      .post('/v1/admin/featured')
      .set('Authorization', await as('catalog'))
      .send({ kind: 'product', mode: 'shop', productId: product.productId })
      .expect(403);
    const item = featuredItemSchema.parse(
      (
        await h
          .http()
          .post('/v1/admin/featured')
          .set('Authorization', ops)
          .send({ kind: 'product', mode: 'shop', productId: product.productId, position: 1 })
          .expect(201)
      ).body,
    );
    expect(item).toMatchObject({ businessId: shop.businessId, live: true });
    await h
      .http()
      .post('/v1/admin/featured')
      .set('Authorization', ops)
      .send({ kind: 'product', mode: 'shop', productId: product.productId })
      .expect(409);
    await h
      .http()
      .post('/v1/admin/featured')
      .set('Authorization', ops)
      .send({ kind: 'business', mode: 'services', businessId: shop.businessId })
      .expect(422);
    await h
      .http()
      .post('/v1/admin/featured')
      .set('Authorization', ops)
      .send({ kind: 'business', mode: 'shop', businessId: shop.businessId })
      .expect(201);

    const home = featuredListSchema.parse(
      (await h.http().get('/v1/featured?mode=shop').expect(200)).body,
    );
    expect(home.items.map((i) => i.id)).toContain(item.id);

    // A product taken off sale drops out by itself.
    await h.db
      .updateTable('products')
      .set({ status: 'suspended', suspension_reason: 'Fictional takedown' } as never)
      .where('id', '=', product.productId)
      .execute();
    const later = featuredListSchema.parse(
      (await h.http().get('/v1/featured?mode=shop').expect(200)).body,
    );
    expect(later.items.map((i) => i.id)).not.toContain(item.id);

    await h.http().delete(`/v1/admin/featured/${item.id}`).set('Authorization', ops).expect(204);
    const all = featuredListSchema.parse(
      (await h.http().get('/v1/admin/featured').set('Authorization', ops).expect(200)).body,
    );
    expect(all.items.map((i) => i.id)).not.toContain(item.id);
  });
});

describe('promotion eligibility and redemption history', () => {
  it('discounts only the chosen product and records the use', async () => {
    const shop = await approvedShop(h);
    const cheap = await listedProduct(h, shop, [{ priceFils: 4_000, stock: 5 }]);
    const chosen = await listedProduct(h, shop, [{ priceFils: 10_000, stock: 5 }]);
    const other = await approvedShop(h);
    const foreign = await listedProduct(h, other, [{ priceFils: 1_000, stock: 1 }]);
    const body = {
      code: 'ONLYTHIS',
      appliesTo: 'products',
      discountType: 'percent',
      discountValue: 20,
      startsAt: iso(-60_000),
      endsAt: iso(30 * DAY),
    };
    // Another business's product cannot be named.
    await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/promo-codes`)
      .set('Authorization', bearer(shop.owner))
      .send({ ...body, eligibleProductIds: [foreign.productId] })
      .expect(422);
    const promo = promoCodeSchema.parse(
      (
        await h
          .http()
          .post(`/v1/businesses/${shop.businessId}/promo-codes`)
          .set('Authorization', bearer(shop.owner))
          .send({ ...body, eligibleProductIds: [chosen.productId] })
          .expect(201)
      ).body,
    );
    expect(promo.eligibleProductIds).toEqual([chosen.productId]);

    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, cheap.variantIds[0] as string, 1);
    const onlyCheap = await h
      .http()
      .post('/v1/checkout/quote')
      .set('Authorization', bearer(customer))
      .send({ addressId, promoCode: 'ONLYTHIS' });
    expect(onlyCheap.status).toBe(422);
    expect(onlyCheap.body.error.fieldErrors.promoCode).toEqual(['NOT_ELIGIBLE']);

    await addToCart(h, customer, chosen.variantIds[0] as string, 1);
    const quote = (
      await h
        .http()
        .post('/v1/checkout/quote')
        .set('Authorization', bearer(customer))
        .send({ addressId, promoCode: 'ONLYTHIS' })
        .expect(201)
    ).body;
    // 20% of the chosen 10,000 only.
    expect(quote.discountFils).toBe(2_000);
    const order = await placedOrder(h, customer, quote.quoteId);
    await pay(h, order);

    const history = promoRedemptionListSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${shop.businessId}/promo-codes/${promo.id}/redemptions`)
          .set('Authorization', bearer(shop.owner))
          .expect(200)
      ).body,
    );
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({ kind: 'order', status: 'used', discountFils: 2_000 });
    expect(history.items[0]?.customer).toContain('***');
    // Another business cannot read it.
    await h
      .http()
      .get(`/v1/businesses/${other.businessId}/promo-codes/${promo.id}/redemptions`)
      .set('Authorization', bearer(other.owner))
      .expect(404);
  });

  it('refuses a first-purchase code after a paid order with the business', async () => {
    const shop = await approvedShop(h);
    const product = await listedProduct(h, shop, [{ priceFils: 6_000, stock: 5 }]);
    await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/promo-codes`)
      .set('Authorization', bearer(shop.owner))
      .send({
        code: 'WELCOME',
        appliesTo: 'products',
        discountType: 'fixed',
        discountValue: 500,
        perCustomerLimit: 5,
        firstPurchaseOnly: true,
        startsAt: iso(-60_000),
        endsAt: iso(30 * DAY),
      })
      .expect(201);
    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, product.variantIds[0] as string, 1);
    const first = await h
      .http()
      .post('/v1/checkout/quote')
      .set('Authorization', bearer(customer))
      .send({ addressId })
      .expect(201);
    await pay(h, await placedOrder(h, customer, first.body.quoteId));
    await addToCart(h, customer, product.variantIds[0] as string, 1);
    const again = await h
      .http()
      .post('/v1/checkout/quote')
      .set('Authorization', bearer(customer))
      .send({ addressId, promoCode: 'WELCOME' });
    expect(again.status).toBe(422);
    expect(again.body.error.fieldErrors.promoCode).toEqual(['FIRST_PURCHASE_ONLY']);
  });
});

describe('business waitlist', () => {
  it('shows a business who is waiting, masked, and only its own entries', async () => {
    const v = await approvedVenue(h);
    const other = await approvedVenue(h);
    const day = dubaiDay(h, 5);
    const waiting = await signUp(h, uniqueEmail('waiter'));
    await h
      .http()
      .post('/v1/me/waitlist')
      .set('Authorization', bearer(waiting))
      .send({
        branchId: v.branchId,
        serviceId: v.serviceId,
        date: day.date,
        windowStart: '10:00',
        windowEnd: '13:00',
      })
      .expect(200);
    const list = businessWaitlistSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${v.businessId}/waitlist`)
          .set('Authorization', bearer(v.owner))
          .expect(200)
      ).body,
    );
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      date: day.date,
      windowStart: '10:00',
      windowEnd: '13:00',
      status: 'active',
    });
    expect(list.items[0]?.customer).not.toBe(waiting.email);
    const theirs = businessWaitlistSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${other.businessId}/waitlist`)
          .set('Authorization', bearer(other.owner))
          .expect(200)
      ).body,
    );
    expect(theirs.items).toHaveLength(0);
    await h
      .http()
      .get(`/v1/businesses/${v.businessId}/waitlist`)
      .set('Authorization', bearer(other.owner))
      .expect(404);
  });
});
