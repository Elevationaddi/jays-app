import {
  adminCustomerDetailSchema,
  assistedCodeSchema,
  bookingSchema,
  campaignSchema,
  clientDetailSchema,
  clientPageSchema,
  promoCheckSchema,
  promoCodeSchema,
  publicCampaignListSchema,
  savedVenueListSchema,
  venuePageSchema,
} from '@jays/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotificationsService } from '../aftercare/notifications.service.js';
import { approvedVenue, confirmedBooking, dubaiDay, holdRequest } from '../testing/booking.js';
import {
  addToCart,
  approvedShop,
  customerWithAddress,
  endPaymentWindow,
  listedProduct,
  pay,
  placedOrder,
  placeOrder,
  runExpiry,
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

/** Phase 16 marketplace completion (ADR-0042). All data is fictional. */

let h: Harness;
const admins: Record<string, { email: string; secret: string }> = {};
const sessions: Record<string, { session: Awaited<ReturnType<typeof adminLogin>>; at: number }> =
  {};

beforeAll(async () => {
  h = await startHarness();
  for (const [name, roles] of Object.entries({
    finance: ['finance'],
    support: ['support'],
    operations: ['operations'],
  })) {
    admins[name] = await provisionAdmin(h, roles);
  }
});
afterAll(async () => {
  await h.close();
});

async function as(name: string) {
  const cached = sessions[name];
  if (cached && h.clock.now().getTime() - cached.at < 10 * 60_000) return bearer(cached.session);
  const session = await adminLogin(h, admins[name] as { email: string; secret: string });
  sessions[name] = { session, at: h.clock.now().getTime() };
  return bearer(session);
}

const iso = (offsetMs: number) => new Date(h.clock.now().getTime() + offsetMs).toISOString();
const DAY = 86_400_000;

async function createPromo(
  businessId: string,
  owner: { tokens: { accessToken: string } },
  body: Record<string, unknown>,
) {
  const res = await h
    .http()
    .post(`/v1/businesses/${businessId}/promo-codes`)
    .set('Authorization', bearer(owner))
    .send({
      appliesTo: 'both',
      discountType: 'percent',
      discountValue: 10,
      startsAt: iso(-60_000),
      endsAt: iso(30 * DAY),
      ...body,
    });
  if (res.status !== 201)
    throw new Error(`promo failed: ${res.status} ${JSON.stringify(res.body)}`);
  return promoCodeSchema.parse(res.body);
}

function quoteWith(session: { tokens: { accessToken: string } }, addressId: string, code: string) {
  return h
    .http()
    .post('/v1/checkout/quote')
    .set('Authorization', bearer(session))
    .send({ addressId, promoCode: code });
}

describe('promotion codes in checkout', () => {
  it('takes a seller-funded discount off the goods, with VAT and commission on the net', async () => {
    const shop = await approvedShop(h);
    await h
      .http()
      .post('/v1/admin/finance/fee-rules')
      .set('Authorization', await as('finance'))
      .send({
        mode: 'shop',
        businessId: shop.businessId,
        commissionBps: 1_000,
        reason: 'Fictional rate',
      })
      .expect(201);
    const product = await listedProduct(h, shop, [{ priceFils: 10_000, stock: 5 }]);
    const promo = await createPromo(shop.businessId, shop.owner, { code: 'SAVE10' });
    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, product.variantIds[0] as string, 2);

    const quote = (await quoteWith(customer, addressId, 'save10').expect(201)).body;
    const group = quote.groups[0];
    expect(group.promoCode).toBe('SAVE10');
    expect(group.lines[0].discountFils).toBe(2_000);
    expect(quote.discountFils).toBe(2_000);
    // 18,000 VAT-inclusive net goods carry 857 VAT (not 952 on 20,000), plus 71 on delivery.
    expect(group.taxFils).toBe(857 + 71);

    const order = await placedOrder(h, customer, quote.quoteId);
    await pay(h, order);
    const item = await h.db
      .selectFrom('order_items as i')
      .innerJoin('merchant_orders as mo', 'mo.id', 'i.merchant_order_id')
      .select(['i.discount_fils', 'i.tax_fils', 'i.line_total_fils', 'mo.id as merchantOrderId'])
      .where('mo.order_id', '=', order.orderId)
      .executeTakeFirstOrThrow();
    expect(item).toMatchObject({ discount_fils: 2_000, tax_fils: 857, line_total_fils: 20_000 });
    const earning = await h.db
      .selectFrom('merchant_earnings')
      .select(['commission_base_fils', 'commission_fils'])
      .where('merchant_order_id', '=', item.merchantOrderId)
      .executeTakeFirstOrThrow();
    expect(earning.commission_base_fils).toBe(18_000 - 857);
    expect(earning.commission_fils).toBe(1_714);

    const list = await h
      .http()
      .get(`/v1/businesses/${shop.businessId}/promo-codes`)
      .set('Authorization', bearer(shop.owner))
      .expect(200);
    expect(list.body.items.find((p: { id: string }) => p.id === promo.id)).toMatchObject({
      usedCount: 1,
      discountGivenFils: 2_000,
    });
  });

  it('enforces the usage limit under concurrency and frees the use when an order expires', async () => {
    const shop = await approvedShop(h);
    const product = await listedProduct(h, shop, [{ priceFils: 5_000, stock: 10 }]);
    await createPromo(shop.businessId, shop.owner, {
      code: 'ONCE',
      discountType: 'fixed',
      discountValue: 1_000,
      usageLimit: 1,
    });
    const a = await customerWithAddress(h);
    const b = await customerWithAddress(h);
    for (const c of [a, b]) await addToCart(h, c.customer, product.variantIds[0] as string, 1);
    const qa = (await quoteWith(a.customer, a.addressId, 'ONCE').expect(201)).body;
    const qb = (await quoteWith(b.customer, b.addressId, 'ONCE').expect(201)).body;
    const results = await Promise.all([
      placeOrder(h, a.customer, qa.quoteId),
      placeOrder(h, b.customer, qb.quoteId),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const loser = results.find((r) => r.status === 409);
    expect(loser?.body.error.code).toBe('PROMO_INVALID');
    const winner = results.find((r) => r.status === 201);
    const winnerSession = winner === results[0] ? a : b;
    const loserSession = winner === results[0] ? b : a;

    // The unpaid winning order expires; the use no longer counts.
    await endPaymentWindow(h, winner?.body.orderId);
    expect(await runExpiry(h)).toBeGreaterThan(0);
    const again = await quoteWith(loserSession.customer, loserSession.addressId, 'ONCE');
    expect(again.status).toBe(201);
    expect(again.body.discountFils).toBe(1_000);
    expect(winnerSession).toBeTruthy();
  });

  it('explains why a code is refused', async () => {
    const shop = await approvedShop(h);
    const product = await listedProduct(h, shop, [{ priceFils: 5_000, stock: 10 }]);
    await createPromo(shop.businessId, shop.owner, { code: 'SVCONLY', appliesTo: 'services' });
    await createPromo(shop.businessId, shop.owner, {
      code: 'LATER',
      startsAt: iso(DAY),
      endsAt: iso(2 * DAY),
    });
    await createPromo(shop.businessId, shop.owner, { code: 'BIGBASKET', minSubtotalFils: 50_000 });
    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, product.variantIds[0] as string, 1);
    const reason = async (code: string) =>
      (await quoteWith(customer, addressId, code).expect(422)).body.error.fieldErrors.promoCode[0];
    expect(await reason('SVCONLY')).toBe('WRONG_MODE');
    expect(await reason('LATER')).toBe('NOT_STARTED');
    expect(await reason('BIGBASKET')).toBe('MIN_SUBTOTAL');
    expect(await reason('NOSUCHCODE')).toBe('NOT_FOUND');

    const check = await h
      .http()
      .get('/v1/promo-codes/check')
      .query({
        code: 'bigbasket',
        businessId: shop.businessId,
        mode: 'products',
        subtotalFils: 60_000,
      })
      .set('Authorization', bearer(customer))
      .expect(200);
    expect(promoCheckSchema.parse(check.body)).toMatchObject({ valid: true, code: 'BIGBASKET' });
  });

  it('applies the per-customer limit to paid orders', async () => {
    const shop = await approvedShop(h);
    const product = await listedProduct(h, shop, [{ priceFils: 5_000, stock: 10 }]);
    await createPromo(shop.businessId, shop.owner, { code: 'WELCOME' });
    const { customer, addressId } = await customerWithAddress(h);
    await addToCart(h, customer, product.variantIds[0] as string, 1);
    const quote = (await quoteWith(customer, addressId, 'WELCOME').expect(201)).body;
    await pay(h, await placedOrder(h, customer, quote.quoteId));
    await addToCart(h, customer, product.variantIds[0] as string, 1);
    const refused = await quoteWith(customer, addressId, 'WELCOME').expect(422);
    expect(refused.body.error.fieldErrors.promoCode[0]).toBe('CUSTOMER_LIMIT');
  });

  it('lets operations pause a code, which the business cannot resume', async () => {
    const shop = await approvedShop(h);
    const promo = await createPromo(shop.businessId, shop.owner, { code: 'MODERATED' });
    await h
      .http()
      .post(`/v1/admin/promo-codes/${promo.id}/pause`)
      .set('Authorization', await as('operations'))
      .send({ paused: true, reason: 'Misleading fictional offer' })
      .expect(200);
    const resume = await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/promo-codes/${promo.id}/status`)
      .set('Authorization', bearer(shop.owner))
      .send({ status: 'active' })
      .expect(403);
    expect(resume.body.error.code).toBe('ADMIN_PAUSED');
    // Support cannot moderate promotions.
    await h
      .http()
      .post(`/v1/admin/promo-codes/${promo.id}/pause`)
      .set('Authorization', await as('support'))
      .send({ paused: false, reason: 'Trying without permission' })
      .expect(403);
  });

  it('keeps one business out of another business codes', async () => {
    const shop = await approvedShop(h);
    const other = await approvedShop(h);
    const promo = await createPromo(shop.businessId, shop.owner, { code: 'PRIVATE' });
    await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/promo-codes/${promo.id}/status`)
      .set('Authorization', bearer(other.owner))
      .send({ status: 'ended' })
      .expect(404);
    await h
      .http()
      .post(`/v1/businesses/${other.businessId}/promo-codes/${promo.id}/status`)
      .set('Authorization', bearer(other.owner))
      .send({ status: 'ended' })
      .expect(404);
  });
});

describe('promotion codes in bookings', () => {
  it('takes the discount off the service price on the hold', async () => {
    const v = await approvedVenue(h, { service: { priceFils: 20_000 } });
    await createPromo(v.businessId, v.owner, { code: 'CUT25', discountValue: 25 });
    const customer = await signUp(h, uniqueEmail('booker'));
    const day = dubaiDay(h, 3);
    const res = await h
      .http()
      .post('/v1/bookings/hold')
      .set('Authorization', bearer(customer))
      .set('Idempotency-Key', `hold-promo-${Date.now()}`)
      .send({
        branchId: v.branchId,
        serviceId: v.serviceId,
        startAt: day.at('10:00'),
        promoCode: 'cut25',
      })
      .expect(201);
    const booking = bookingSchema.parse(res.body);
    expect(booking.discountFils).toBe(5_000);
    expect(booking.priceFils).toBe(15_000);

    // The code is for one use per customer; a second hold is refused.
    const second = await h
      .http()
      .post('/v1/bookings/hold')
      .set('Authorization', bearer(customer))
      .set('Idempotency-Key', `hold-promo2-${Date.now()}`)
      .send({
        branchId: v.branchId,
        serviceId: v.serviceId,
        startAt: day.at('13:00'),
        promoCode: 'CUT25',
      })
      .expect(422);
    expect(second.body.error.fieldErrors.promoCode[0]).toBe('CUSTOMER_LIMIT');
    // Without a code the price is unchanged.
    const plain = await holdRequest(h, customer, {
      branchId: v.branchId,
      serviceId: v.serviceId,
      startAt: day.at('15:00'),
    }).expect(201);
    expect(plain.body.priceFils).toBe(20_000);
  });
});

describe('saved venues and location discovery', () => {
  it('saves, lists and removes venues', async () => {
    const v = await approvedVenue(h);
    const customer = await signUp(h, uniqueEmail('saver'));
    const saved = await h
      .http()
      .put(`/v1/me/saved-venues/${v.businessId}`)
      .set('Authorization', bearer(customer))
      .expect(200);
    expect(savedVenueListSchema.parse(saved.body).items.map((i) => i.businessId)).toEqual([
      v.businessId,
    ]);
    // Idempotent.
    await h
      .http()
      .put(`/v1/me/saved-venues/${v.businessId}`)
      .set('Authorization', bearer(customer))
      .expect(200);
    const removed = await h
      .http()
      .delete(`/v1/me/saved-venues/${v.businessId}`)
      .set('Authorization', bearer(customer))
      .expect(200);
    expect(removed.body.items).toEqual([]);
    await h
      .http()
      .put('/v1/me/saved-venues/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(customer))
      .expect(404);
  });

  it('sorts venues and services by distance from the customer', async () => {
    const near = await approvedVenue(h);
    const far = await approvedVenue(h);
    // Fictional positions: one near Dubai Marina, one in Abu Dhabi (~120 km away).
    await h.db
      .updateTable('branches')
      .set({ latitude: 25.08, longitude: 55.14 })
      .where('id', '=', near.branchId)
      .execute();
    await h.db
      .updateTable('branches')
      .set({ latitude: 24.47, longitude: 54.37 })
      .where('id', '=', far.branchId)
      .execute();
    const here = { lat: 25.07, lng: 55.13 };

    const venues = venuePageSchema.parse(
      (
        await h
          .http()
          .get('/v1/venues')
          .query({ ...here, sort: 'distance', limit: 50 })
          .expect(200)
      ).body,
    );
    const ids = venues.items.map((i) => i.businessId);
    expect(ids.indexOf(near.businessId)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(near.businessId)).toBeLessThan(ids.indexOf(far.businessId));
    const nearItem = venues.items.find((i) => i.businessId === near.businessId);
    expect(nearItem?.distanceMetres).toBeLessThan(3_000);

    const within = venuePageSchema.parse(
      (
        await h
          .http()
          .get('/v1/venues')
          .query({ ...here, radiusKm: 20, sort: 'distance', limit: 50 })
          .expect(200)
      ).body,
    );
    expect(within.items.map((i) => i.businessId)).toContain(near.businessId);
    expect(within.items.map((i) => i.businessId)).not.toContain(far.businessId);

    const services = await h
      .http()
      .get('/v1/services')
      .query({ ...here, sort: 'distance', radiusKm: 20, limit: 50 })
      .expect(200);
    const svcIds = services.body.items.map((i: { id: string }) => i.id);
    expect(svcIds).toContain(near.serviceId);
    expect(svcIds).not.toContain(far.serviceId);

    // A distance sort without a position is refused.
    await h.http().get('/v1/services').query({ sort: 'distance' }).expect(400);
  });
});

describe('business clients and settings', () => {
  it('lists only the business own clients, with masked contacts and private notes', async () => {
    const v = await approvedVenue(h);
    const other = await approvedVenue(h);
    const customer = await signUp(h, uniqueEmail('client'));
    // Holds are not clients yet; a paid booking is.
    await confirmedBooking(h, customer, {
      branchId: v.branchId,
      serviceId: v.serviceId,
      startAt: dubaiDay(h, 4).at('11:00'),
    });

    const page = clientPageSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${v.businessId}/clients`)
          .set('Authorization', bearer(v.owner))
          .expect(200)
      ).body,
    );
    const mine = page.items.find((c) => c.userId === customer.user.id);
    expect(mine?.bookings).toBe(1);
    expect(mine?.maskedContact).not.toContain(customer.email);

    await h
      .http()
      .put(`/v1/businesses/${v.businessId}/clients/${customer.user.id}/note`)
      .set('Authorization', bearer(v.owner))
      .send({ note: 'Prefers morning slots (fictional).', tags: ['vip'] })
      .expect(200);
    const detail = clientDetailSchema.parse(
      (
        await h
          .http()
          .get(`/v1/businesses/${v.businessId}/clients/${customer.user.id}`)
          .set('Authorization', bearer(v.owner))
          .expect(200)
      ).body,
    );
    expect(detail).toMatchObject({ note: 'Prefers morning slots (fictional).', tags: ['vip'] });
    expect(detail.history).toHaveLength(1);

    // Another business sees no such client, and cannot reach this business's list.
    await h
      .http()
      .get(`/v1/businesses/${other.businessId}/clients/${customer.user.id}`)
      .set('Authorization', bearer(other.owner))
      .expect(404);
    await h
      .http()
      .get(`/v1/businesses/${v.businessId}/clients`)
      .set('Authorization', bearer(other.owner))
      .expect(404);
  });

  it('saves business settings', async () => {
    const shop = await approvedShop(h);
    const base = `/v1/businesses/${shop.businessId}/settings`;
    const defaults = await h.http().get(base).set('Authorization', bearer(shop.owner)).expect(200);
    expect(defaults.body.notifyNewOrder).toBe(true);
    const body = {
      notifyNewOrder: false,
      notifyNewBooking: true,
      notifyCancellation: true,
      notifyReview: false,
      lowStockThreshold: 7,
      supportEmail: 'Help@Example.test',
      supportPhone: null,
    };
    const saved = await h.http().put(base).set('Authorization', bearer(shop.owner)).send(body);
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ ...body, supportEmail: 'help@example.test' });
  });
});

describe('business alerts follow business settings', () => {
  async function dispatchFor(bookingId: string) {
    const events = await h.db
      .selectFrom('outbox')
      .select('id')
      .where('event_type', '=', 'booking.confirmed')
      .where(sql<boolean>`payload->>'bookingId' = ${bookingId}`)
      .execute();
    await h.app.get(NotificationsService).dispatch(
      10,
      events.map((e) => e.id),
    );
    return h.db
      .selectFrom('notifications')
      .select(['user_id', 'title', 'link'])
      .where('event_type', '=', 'business.booking.confirmed')
      .where(
        'outbox_id',
        'in',
        events.map((e) => e.id),
      )
      .execute();
  }

  it('alerts the team about a new booking only while the setting is on', async () => {
    const v = await approvedVenue(h);
    const customer = await signUp(h, uniqueEmail('alerted'));
    const day = dubaiDay(h, 5);
    const first = await confirmedBooking(h, customer, {
      branchId: v.branchId,
      serviceId: v.serviceId,
      startAt: day.at('10:00'),
    });
    const alerts = await dispatchFor(first.id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      user_id: v.owner.user.id,
      link: `/business/${v.businessId}/calendar/${first.id}`,
    });

    await h
      .http()
      .put(`/v1/businesses/${v.businessId}/settings`)
      .set('Authorization', bearer(v.owner))
      .send({
        notifyNewOrder: true,
        notifyNewBooking: false,
        notifyCancellation: true,
        notifyReview: true,
        lowStockThreshold: 5,
        supportEmail: null,
        supportPhone: null,
      })
      .expect(200);
    const second = await confirmedBooking(h, customer, {
      branchId: v.branchId,
      serviceId: v.serviceId,
      startAt: day.at('14:00'),
    });
    expect(await dispatchFor(second.id)).toHaveLength(0);
  });

  it('uses the business low-stock level for new variants', async () => {
    const shop = await approvedShop(h);
    await h
      .http()
      .put(`/v1/businesses/${shop.businessId}/settings`)
      .set('Authorization', bearer(shop.owner))
      .send({
        notifyNewOrder: true,
        notifyNewBooking: true,
        notifyCancellation: true,
        notifyReview: true,
        lowStockThreshold: 12,
        supportEmail: null,
        supportPhone: null,
      })
      .expect(200);
    const product = await listedProduct(h, shop);
    const variant = await h.db
      .selectFrom('variants')
      .select('low_stock_threshold')
      .where('id', '=', product.variantIds[0] as string)
      .executeTakeFirstOrThrow();
    expect(variant.low_stock_threshold).toBe(12);
  });
});

describe('admin customers', () => {
  it('restricts a customer, ending sessions and refusing sign-in, then reinstates them', async () => {
    const email = uniqueEmail('restricted');
    const customer = await signUp(h, email);
    const auth = await as('support');
    await h
      .http()
      .post(`/v1/admin/customers/${customer.user.id}/restriction`)
      .set('Authorization', auth)
      .send({ restricted: true, reason: 'Fictional abuse report' })
      .expect(200);
    await h.http().get('/v1/me').set('Authorization', bearer(customer)).expect(401);
    const login = await h
      .http()
      .post('/v1/auth/login')
      .send({ identifier: email, password: PASSWORD })
      .expect(403);
    expect(login.body.error.code).toBe('ACCOUNT_RESTRICTED');

    const detail = adminCustomerDetailSchema.parse(
      (
        await h
          .http()
          .get(`/v1/admin/customers/${customer.user.id}`)
          .set('Authorization', auth)
          .expect(200)
      ).body,
    );
    expect(detail).toMatchObject({
      status: 'restricted',
      restrictedReason: 'Fictional abuse report',
    });
    expect(detail.maskedEmail).not.toBe(email);

    await h
      .http()
      .post(`/v1/admin/customers/${customer.user.id}/restriction`)
      .set('Authorization', auth)
      .send({ restricted: false, reason: 'Fictional appeal upheld' })
      .expect(200);
    await h
      .http()
      .post('/v1/auth/login')
      .send({ identifier: email, password: PASSWORD })
      .expect(200);
  });

  it('refuses assisted codes while codes are emailed', async () => {
    const customer = await signUp(h, uniqueEmail('assist'));
    const res = await h
      .http()
      .post(`/v1/admin/customers/${customer.user.id}/assisted-code`)
      .set('Authorization', await as('support'))
      .send({ purpose: 'password_reset', reason: 'Fictional caller verified' })
      .expect(409);
    expect(res.body.error.code).toBe('CODES_ARE_EMAILED');
  });
});

describe('platform campaigns', () => {
  it('lists an active campaign with the codes of participating businesses', async () => {
    const auth = await as('operations');
    const created = campaignSchema.parse(
      (
        await h
          .http()
          .post('/v1/admin/campaigns')
          .set('Authorization', auth)
          .send({
            title: { en: 'Fictional Spring Week', ar: 'أسبوع الربيع التجريبي' },
            subtitle: { en: 'Offers from local salons', ar: 'عروض من الصالونات' },
            mode: 'services',
            emirateCodes: [],
            startsAt: iso(-60_000),
            endsAt: iso(7 * DAY),
          })
          .expect(201)
      ).body,
    );
    expect(created.status).toBe('draft');
    // The customer home shows at most five live campaigns; end campaigns left by earlier runs.
    await h.db
      .updateTable('campaigns')
      .set({ status: 'ended' })
      .where('id', '!=', created.id)
      .execute();
    const v = await approvedVenue(h);
    await createPromo(v.businessId, v.owner, {
      code: 'SPRING',
      appliesTo: 'services',
      campaignId: created.id,
    });
    const before = publicCampaignListSchema.parse(
      (await h.http().get('/v1/campaigns').query({ mode: 'services' }).expect(200)).body,
    );
    expect(before.items.map((c) => c.id)).not.toContain(created.id);

    await h
      .http()
      .post(`/v1/admin/campaigns/${created.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'active', reason: 'Fictional launch approved' })
      .expect(200);
    const live = publicCampaignListSchema.parse(
      (await h.http().get('/v1/campaigns').query({ mode: 'services' }).expect(200)).body,
    );
    const campaign = live.items.find((c) => c.id === created.id);
    expect(campaign?.offers.map((o) => o.code)).toContain('SPRING');
    const shopSide = publicCampaignListSchema.parse(
      (await h.http().get('/v1/campaigns').query({ mode: 'shop' }).expect(200)).body,
    );
    expect(shopSide.items.map((c) => c.id)).not.toContain(created.id);
  });
});

describe('admin-assisted verification without email (NOTIFY_PROVIDER=none)', () => {
  let h2: Harness;
  beforeAll(async () => {
    h2 = await startHarness({ env: { NOTIFY_PROVIDER: 'none' } });
  });
  afterAll(async () => {
    await h2.close();
  });

  it('issues a one-time code an administrator reads to the verified account holder', async () => {
    const email = uniqueEmail('nomail');
    const reg = await h2
      .http()
      .post('/v1/auth/register')
      .send({ email, password: PASSWORD, acceptTerms: true })
      .expect(202);
    const user = await h2.db
      .selectFrom('users')
      .select('id')
      .where('email', '=', email)
      .executeTakeFirstOrThrow();
    const admin = await provisionAdmin(h2, ['support']);
    const auth = bearer(await adminLogin(h2, admin));
    const issued = assistedCodeSchema.parse(
      (
        await h2
          .http()
          .post(`/v1/admin/customers/${user.id}/assisted-code`)
          .set('Authorization', auth)
          .send({ purpose: 'verify_contact', reason: 'Fictional identity checked by phone' })
          .expect(200)
      ).body,
    );
    await h2
      .http()
      .post('/v1/auth/verify')
      .send({ challengeId: reg.body.challengeId, code: issued.code })
      .expect(200);
    const audit = await h2.db
      .selectFrom('audit_logs')
      .select(['action', 'redacted_diff'])
      .where('target_id', '=', user.id)
      .where('action', '=', 'customer.assisted_code_issued')
      .executeTakeFirstOrThrow();
    expect(JSON.stringify(audit.redacted_diff)).not.toContain(issued.code);
  });
});
