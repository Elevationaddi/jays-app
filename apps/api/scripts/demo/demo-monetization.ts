// Monetization demonstration data (ADR-0049, QA brief of 16 December 2026, sections 9 and 10).
//
// Runs inside the demo loader's harness after the businesses and customers exist and before any
// order or booking, so orders and bookings of subscription businesses carry the customer service
// fee while the rest stay on the legacy 10% commission. Everything goes through the real API with
// the simulated payment system: plans are chosen and paid, add-ons bought, placements booked and
// paid, a plan canceled at the period end. Personal shopper and luxury gifting are switched on
// here because this is the protected staging demo (production refuses both switches).
//
// Not created, because it would need time to pass: plans in grace or suspended, expired plans and
// expired placements. Those are covered by the integration tests with a test clock.
import {
  adCheckoutSchema,
  shoppingQuoteSchema,
  shoppingRequestSchema,
  subscriptionCheckoutSchema,
  type Session,
} from '@jays/contracts';
import { addDays, uaeToday } from '@jays/domain';
import type { Harness } from '../../src/testing/harness.js';

type Status = (
  expected: number,
) => (res: { status: number; body: unknown; req?: { method?: string; path?: string } }) => void;

export interface MonetizationContext {
  h: Harness;
  status: Status;
  businesses: { key: string; businessId: string; owner: { session: Session } }[];
  /** A fresh bearer header for a business owner. */
  ownerAuth: (key: string) => Promise<string>;
  adminAuth: (role: 'operations' | 'compliance') => Promise<string>;
  customers: { key: string; session: Session; emirate: string }[];
  customerAuth: (key: string) => Promise<string>;
  log: (message: string) => void;
}

/** Who is on which plan. velvet-hue (the product persona) stays on the legacy commission. */
const PLANS: {
  key: string;
  planKey: string;
  interval: 'month' | 'year';
  addons?: { productKey: string; quantity: number }[];
}[] = [
  { key: 'oud-orchid', planKey: 'plan.complete', interval: 'year' },
  // Two branches: Services includes one, so it is bought with an extra branch.
  {
    key: 'luma-hair',
    planKey: 'plan.services',
    interval: 'month',
    addons: [{ productKey: 'addon.additional_branch', quantity: 1 }],
  },
  { key: 'lumen-pigment', planKey: 'plan.retail', interval: 'month' },
  { key: 'stride-co', planKey: 'plan.retail', interval: 'year' },
  { key: 'polish-petal', planKey: 'plan.services', interval: 'month' },
  { key: 'nail-nectar', planKey: 'plan.complete', interval: 'month' },
];

export async function loadMonetization(ctx: MonetizationContext) {
  const { h, status, log } = ctx;
  const ids = new Map(ctx.businesses.map((b) => [b.key, b.businessId]));
  const id = (key: string) => {
    const v = ids.get(key);
    if (!v) throw new Error(`unknown demo business ${key}`);
    return v;
  };
  const counts = { plans: 0, addons: 0, placements: 0, shopping: 0 };

  async function pay(payment: { intentId: string; clientSecret: string } | null) {
    if (!payment) return; // founding offer: the first period is free
    await h
      .http()
      .post(`/v1/mock-psp/intents/${payment.intentId}/confirm`)
      .send({ clientSecret: payment.clientSecret, outcome: 'success' })
      .expect(status(200));
  }

  // --- Plans and add-ons ------------------------------------------------------------------------

  for (const p of PLANS) {
    const res = await h
      .http()
      .post(`/v1/businesses/${id(p.key)}/billing/subscription`)
      .set('Authorization', await ctx.ownerAuth(p.key))
      .send({ planKey: p.planKey, interval: p.interval, ...(p.addons ? { addons: p.addons } : {}) })
      .expect(status(201));
    await pay(subscriptionCheckoutSchema.parse(res.body).payment);
    counts.plans += 1;
  }
  await h.deliverWebhooks();

  // An add-on bought on a running plan (pro-rated for the rest of the month).
  const addon = await h
    .http()
    .post(`/v1/businesses/${id('lumen-pigment')}/billing/addons`)
    .set('Authorization', await ctx.ownerAuth('lumen-pigment'))
    .send({ productKey: 'addon.additional_staff', quantity: 2 })
    .expect(status(201));
  await pay(subscriptionCheckoutSchema.parse(addon.body).payment);
  counts.addons += 1;
  // Cancellations: an annual plan inside its 14-day refund window ends now and is refunded; a
  // monthly plan runs to its period end (the owner can resume it until then).
  for (const [key, reason] of [
    ['stride-co', 'Demonstration: annual plan canceled within the refund window'],
    ['polish-petal', 'Demonstration: canceled at the end of the month'],
  ] as const) {
    await h
      .http()
      .post(`/v1/businesses/${id(key)}/billing/subscription/cancel`)
      .set('Authorization', await ctx.ownerAuth(key))
      .send({ reason })
      .expect(status(200));
  }
  await h.deliverWebhooks();
  log(
    `plans: ${counts.plans} chosen and paid, ${counts.addons} add-on bought, 1 refunded cancellation, 1 canceled at period end`,
  );

  // --- Paid placements ----------------------------------------------------------------------------

  const firstProduct = async (key: string) =>
    await h.db
      .selectFrom('products')
      .select(['id', 'category_id'])
      .where('business_id', '=', id(key))
      .where('status', '=', 'active')
      .orderBy('created_at')
      .limit(1)
      .executeTakeFirstOrThrow();
  const firstService = async (key: string) =>
    (
      await h.db
        .selectFrom('services')
        .select('id')
        .where('business_id', '=', id(key))
        .orderBy('created_at')
        .limit(1)
        .executeTakeFirstOrThrow()
    ).id;
  // Category Spotlight is sold per main category.
  const mainCategory = async (categoryId: string) => {
    let current = categoryId;
    for (;;) {
      const row = await h.db
        .selectFrom('categories')
        .select('parent_id')
        .where('id', '=', current)
        .executeTakeFirstOrThrow();
      if (!row.parent_id) return current;
      current = row.parent_id;
    }
  };
  const today = uaeToday(h.clock.now());
  const lumen = await firstProduct('lumen-pigment');
  const oudProduct = await firstProduct('oud-orchid');
  const oudEmirate = (
    await h.db
      .selectFrom('branches')
      .select('emirate_code')
      .where('business_id', '=', id('oud-orchid'))
      .executeTakeFirstOrThrow()
  ).emirate_code;
  const bookings: { key: string; body: Record<string, unknown> }[] = [
    { key: 'oud-orchid', body: { placement: 'home_spotlight', units: 2 } },
    {
      key: 'lumen-pigment',
      body: { placement: 'featured_product', productId: lumen.id, units: 2 },
    },
    {
      key: 'oud-orchid',
      body: { placement: 'featured_product', productId: oudProduct.id, units: 1 },
    },
    {
      key: 'luma-hair',
      body: { placement: 'featured_service', serviceId: await firstService('luma-hair'), units: 2 },
    },
    {
      key: 'lumen-pigment',
      body: {
        placement: 'category_spotlight',
        categoryId: await mainCategory(lumen.category_id),
        units: 1,
      },
    },
    { key: 'nail-nectar', body: { placement: 'sponsored_search', units: 1 } },
    { key: 'polish-petal', body: { placement: 'new_business', units: 1 } },
    { key: 'oud-orchid', body: { placement: 'local_area', emirateCode: oudEmirate, units: 1 } },
    // Shown under "You may also like" on other stores' product pages.
    {
      key: 'lumen-pigment',
      body: { placement: 'sponsored_recommendations', productId: lumen.id, units: 1 },
    },
    // Starts next week: shows as scheduled.
    {
      key: 'nail-nectar',
      body: { placement: 'home_spotlight', units: 1, startDate: addDays(today, 7) },
    },
  ];
  for (const b of bookings) {
    const res = await h
      .http()
      .post(`/v1/businesses/${id(b.key)}/ads`)
      .set('Authorization', await ctx.ownerAuth(b.key))
      .send({ startDate: today, ...b.body })
      .expect(status(201));
    await pay(adCheckoutSchema.parse(res.body).payment);
    counts.placements += 1;
  }
  // One booking left unpaid: it holds its slot until its start day, then is released.
  await h
    .http()
    .post(`/v1/businesses/${id('polish-petal')}/ads`)
    .set('Authorization', await ctx.ownerAuth('polish-petal'))
    .send({
      placement: 'featured_service',
      serviceId: await firstService('polish-petal'),
      units: 1,
      startDate: addDays(today, 3),
    })
    .expect(status(201));
  // A Custom Homepage Banner whose words wait for an administrator's review before it can be paid.
  await h
    .http()
    .post(`/v1/businesses/${id('oud-orchid')}/ads`)
    .set('Authorization', await ctx.ownerAuth('oud-orchid'))
    .send({
      placement: 'home_banner',
      units: 1,
      startDate: addDays(today, 1),
      banner: {
        headline: { en: 'Winter oud week', ar: 'أسبوع العود الشتوي' },
        body: {
          en: 'Fictional demo banner: new oud blends this week.',
          ar: 'إعلان تجريبي خيالي: خلطات عود جديدة هذا الأسبوع.',
        },
      },
    })
    .expect(status(201));
  await h.deliverWebhooks();
  log(
    `placements: ${counts.placements} booked and paid, 1 awaiting payment, 1 banner awaiting review`,
  );

  // --- Personal shopper and luxury gifting (staging demo only) ---------------------------------

  const ops = await ctx.adminAuth('operations');
  for (const key of ['personal_shopper', 'luxury_gifting']) {
    await h
      .http()
      .put(`/v1/admin/settings/switches/${key}`)
      .set('Authorization', ops)
      .send({ enabled: true, reason: 'Protected staging demonstration (fictional data only)' })
      .expect(status(200));
  }
  const compliance = await ctx.adminAuth('compliance');
  const decide = async (kind: 'profiles' | 'gift-partners', key: string) =>
    h
      .http()
      .post(`/v1/admin/shopper/${kind}/${id(key)}/decision`)
      .set('Authorization', compliance)
      .send({ decision: 'approve', reason: 'Demonstration: fictional checks passed' })
      .expect(status(200));

  // gilded-crescent (jewellery, legacy commission) becomes the demo shopper with its own plan;
  // calm-corner applies and waits for review; saffron-veil is the approved florist.
  const shopper = 'gilded-crescent';
  const bio = {
    en: 'Fictional personal shopper for watches, jewellery and limited editions in Dubai.',
    ar: 'متسوقة شخصية وهمية للساعات والمجوهرات والإصدارات المحدودة في دبي.',
  };
  for (const key of [shopper, 'calm-corner']) {
    await h
      .http()
      .put(`/v1/businesses/${id(key)}/shopper/profile`)
      .set('Authorization', await ctx.ownerAuth(key))
      .send({ emirates: ['DXB', 'AUH'], specialties: ['watches', 'jewellery'], bio })
      .expect(status(200));
  }
  await decide('profiles', shopper);
  await h
    .http()
    .put(`/v1/businesses/${id('saffron-veil')}/shopper/gift-partner`)
    .set('Authorization', await ctx.ownerAuth('saffron-veil'))
    .send({
      note: {
        en: 'Fictional florist: hand-tied roses and orchid arrangements.',
        ar: 'بائع زهور وهمي: باقات ورد وتنسيقات أوركيد.',
      },
    })
    .expect(status(200));
  await decide('gift-partners', 'saffron-veil');
  const plan = await h
    .http()
    .post(`/v1/businesses/${id(shopper)}/billing/subscription`)
    .set('Authorization', await ctx.ownerAuth(shopper))
    .send({ planKey: 'plan.personal_shopper', interval: 'month' })
    .expect(status(201));
  await pay(subscriptionCheckoutSchema.parse(plan.body).payment);
  await h.deliverWebhooks();

  // The customer persona (Amira) owns the first two requests, so the portal's customer account
  // shows a chosen quote and an open gift request; the third goes to a Dubai customer.
  const persona = ctx.customers.find((c) => c.key === 'customer.amira');
  const dubai = [
    ...(persona ? [persona, persona] : []),
    ...ctx.customers.filter((c) => c.emirate === 'DXB'),
  ];
  const asks = [
    {
      kind: 'shopping',
      title: 'Limited edition rose gold watch',
      details: 'Looking for a fictional limited edition rose gold watch, boxed with papers.',
      budgetFils: 280_000,
    },
    {
      kind: 'gift',
      title: 'Anniversary gift with flowers',
      details: 'A fictional perfume gift set delivered with a white rose arrangement.',
      budgetFils: 120_000,
      giftMessage: 'Happy anniversary (demonstration)',
    },
    {
      kind: 'shopping',
      title: 'Designer handbag in green',
      details: 'A fictional designer handbag in emerald green, medium size.',
      budgetFils: 250_000,
    },
  ] as const;
  const requests: { id: string; customer: string }[] = [];
  for (const [i, ask] of asks.entries()) {
    const customer = dubai[i % dubai.length]!;
    const res = await h
      .http()
      .post('/v1/me/shopping-requests')
      .set('Authorization', await ctx.customerAuth(customer.key))
      .send({ emirateCode: 'DXB', ...ask })
      .expect(status(201));
    requests.push({ id: shoppingRequestSchema.parse(res.body).id, customer: customer.key });
    counts.shopping += 1;
  }
  const quote = async (requestId: string, body: Record<string, unknown>) =>
    shoppingQuoteSchema.parse(
      (
        await h
          .http()
          .post(`/v1/businesses/${id(shopper)}/shopper/requests/${requestId}/quotes`)
          .set('Authorization', await ctx.ownerAuth(shopper))
          .send(body)
          .expect(status(201))
      ).body,
    );
  const watch = await quote(requests[0]!.id, {
    goodsFils: 265_000,
    labourFils: 15_000,
    deliveryFils: 2_500,
    note: 'Found at a fictional Dubai Mall boutique.',
  });
  await quote(requests[1]!.id, {
    goodsFils: 60_000,
    labourFils: 8_000,
    arrangementFils: 25_000,
    deliveryFils: 3_000,
    floristBusinessId: id('saffron-veil'),
  });
  // The first customer chooses the watch quote (payment stays unavailable, M-13).
  await h
    .http()
    .post(`/v1/me/shopping-requests/${requests[0]!.id}/quotes/${watch.id}/accept`)
    .set('Authorization', await ctx.customerAuth(requests[0]!.customer))
    .expect(status(200));
  log(
    `personal shopper: switches on (staging), 1 approved shopper with plan, 1 pending, 1 florist, ${counts.shopping} requests`,
  );
  return counts;
}
