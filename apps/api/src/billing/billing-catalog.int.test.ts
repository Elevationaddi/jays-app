import { SEED_FEATURES, SEED_PRODUCTS } from '@jays/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminLogin,
  bearer,
  type Harness,
  provisionAdmin,
  startHarness,
} from '../testing/harness.js';

// Subscription catalogue (ADR-0049, migration 0032).
let h: Harness;
let finance: string;
let support: string;
const testKey = `addon.t${Date.now().toString(36)}`;

beforeAll(async () => {
  h = await startHarness();
  finance = bearer(await adminLogin(h, await provisionAdmin(h, ['finance'])));
  support = bearer(await adminLogin(h, await provisionAdmin(h, ['support'])));
  // A test-only product, so this file never changes the seeded catalogue other files rely on.
  await h.db
    .insertInto('billing_products')
    .values({
      key: testKey,
      kind: 'addon',
      product_group: 'management',
      name_en: 'Test add-on',
      name_ar: 'إضافة تجريبية',
    })
    .execute();
  await h.db
    .insertInto('billing_product_features')
    .values({
      product_key: testKey,
      feature_key: 'core.shop',
      limit_value: null,
      limit_period: null,
    })
    .execute();
});
afterAll(async () => {
  await h.close();
});

const at = (iso: string) => new Date(iso).toISOString();

describe('billing catalogue (ADR-0049)', () => {
  it('migrates exactly the founder-approved seed', async () => {
    const res = await h
      .http()
      .get('/v1/admin/billing/catalog')
      .set('Authorization', finance)
      .expect(200);
    for (const seed of SEED_PRODUCTS) {
      const product = res.body.products.find((p: { key: string }) => p.key === seed.key);
      expect(product, seed.key).toBeDefined();
      expect(product.status).toBe(seed.status);
      expect(product.modes).toEqual(seed.modes);
      expect(product.components).toEqual(seed.components);
      for (const price of seed.prices) {
        const row = res.body.priceHistory.find(
          (x: { productKey: string; interval: string; effectiveAt: string }) =>
            x.productKey === seed.key &&
            x.interval === price.interval &&
            x.effectiveAt === at('2026-12-15T00:00:00Z'),
        );
        expect(row, `${seed.key} ${price.interval}`).toMatchObject({
          amountFils: price.amountFils,
          unit: price.unit,
          fromPrice: price.fromPrice,
        });
      }
    }
    for (const seed of SEED_FEATURES) {
      const feature = res.body.features.find((f: { key: string }) => f.key === seed.key);
      expect(feature, seed.key).toMatchObject({
        status: seed.status,
        kind: seed.kind,
        generativeAi: seed.generativeAi,
      });
    }
    expect(res.body.liveAiApproved).toBe(false);
  });

  it('shows businesses the price list without sign-in; only working products are for sale', async () => {
    const res = await h.http().get('/v1/billing/catalog').expect(200);
    const forSale = res.body.products
      .filter((p: { purchasable: boolean }) => p.purchasable)
      .map((p: { key: string }) => p.key)
      .sort();
    // Base plans, the extra branch and team account add-ons (C5a, migration 0036) and the seven
    // paid placements (C5b, migration 0037), recommendations and the reviewed banner (0040).
    expect(forSale).toEqual([
      'addon.additional_branch',
      'addon.additional_staff',
      'addon.category_spotlight',
      'addon.featured_product',
      'addon.featured_service',
      'addon.homepage_banner',
      'addon.homepage_spotlight',
      'addon.local_area_boost',
      'addon.new_business_spotlight',
      'addon.sponsored_recommendations',
      'addon.sponsored_search',
      'plan.complete',
      'plan.retail',
      'plan.services',
    ]);
    const retail = res.body.products.find((p: { key: string }) => p.key === 'plan.retail');
    expect(
      retail.prices.map((x: { interval: string; amountFils: number }) => [
        x.interval,
        x.amountFils,
      ]),
    ).toEqual([
      ['month', 19_900],
      ['year', 199_000],
    ]);
    expect(
      retail.grants.find((g: { feature: string }) => g.feature === 'limit.team_accounts').limit,
    ).toBe(3);
    const ultimate = res.body.products.find((p: { key: string }) => p.key === 'bundle.ultimate');
    expect(ultimate.status).toBe('coming_soon');
    expect(ultimate.grants.length).toBeGreaterThan(20);
    expect(res.body.products.some((p: { audience: string }) => p.audience === 'shopper')).toBe(
      false,
    );
    const shopper = await h.http().get('/v1/billing/catalog?audience=shopper').expect(200);
    expect(shopper.body.products.every((p: { purchasable: boolean }) => !p.purchasable)).toBe(true);
    await h.http().get('/v1/billing/catalog?audience=nobody').expect(400);
  });

  it('schedules prices as new versions, never in the past, and shows the next one', async () => {
    const post = (body: Record<string, unknown>, auth = finance) =>
      h.http().post('/v1/admin/billing/prices').set('Authorization', auth).send(body);
    await post(
      { productKey: testKey, interval: 'month', amountFils: 5_900, reason: 'Test price' },
      support,
    ).expect(403);
    await post({ productKey: testKey, interval: 'month', amountFils: 5_900 }).expect(400);
    const past = await post({
      productKey: testKey,
      interval: 'month',
      amountFils: 5_900,
      effectiveAt: '2026-01-01T00:00:00Z',
      reason: 'Back-dated',
    });
    expect(past.status).toBe(422);
    expect(past.body.error.code).toBe('EFFECTIVE_IN_PAST');
    await post({
      productKey: 'addon.nothing',
      interval: 'month',
      amountFils: 5_900,
      reason: 'Unknown',
    }).expect(404);
    await post({
      productKey: testKey,
      interval: 'month',
      amountFils: 5_900,
      reason: 'Launch price',
    }).expect(201);
    const later = '2036-01-01T00:00:00.000Z';
    await post({
      productKey: testKey,
      interval: 'month',
      amountFils: 6_900,
      effectiveAt: later,
      reason: `Planned rise ${testKey}`,
    }).expect(201);
    const dup = await post({
      productKey: testKey,
      interval: 'month',
      amountFils: 7_900,
      effectiveAt: later,
      reason: 'Twice',
    });
    expect(dup.status).toBe(409);
    const res = await h
      .http()
      .get('/v1/admin/billing/catalog')
      .set('Authorization', finance)
      .expect(200);
    const product = res.body.products.find((p: { key: string }) => p.key === testKey);
    expect(product.prices[0]).toMatchObject({
      interval: 'month',
      amountFils: 5_900,
      next: { amountFils: 6_900, effectiveAt: later },
    });
    const audit = await h.db
      .selectFrom('audit_logs')
      .select(['action', 'reason'])
      .where('action', '=', 'billing.price_scheduled')
      .where('reason', '=', `Planned rise ${testKey}`)
      .execute();
    expect(audit).toHaveLength(1);
    // Append-only: history cannot be rewritten even directly.
    await expect(
      h.db
        .updateTable('billing_prices')
        .set({ amount_fils: 1 })
        .where('product_key', '=', testKey)
        .execute(),
    ).rejects.toThrow();
  });

  it('puts a product on sale only when every feature in it is live and built', async () => {
    const status = (kind: 'products' | 'features', key: string, body: Record<string, unknown>) =>
      h
        .http()
        .post(`/v1/admin/billing/${kind}/${key}/status`)
        .set('Authorization', finance)
        .send(body);
    const bundle = await status('products', 'bundle.growth', {
      status: 'live',
      reason: 'Try to sell',
    });
    expect(bundle.status).toBe(422);
    expect(bundle.body.error.code).toBe('FEATURES_NOT_LIVE');
    // Growth needs targeted campaigns, which are not built yet.
    expect(bundle.body.error.fieldErrors.features).toContain('ads.targeted_campaign');
    const notBuilt = await status('features', 'loyalty.points', {
      status: 'live',
      reason: 'Try to sell',
    });
    expect(notBuilt.body.error.code).toBe('NOT_IMPLEMENTED');
    const ai = await status('features', 'ai.business_assistant', {
      status: 'live',
      reason: 'Try AI',
    });
    expect(ai.body.error.code).toBe('LIVE_AI_NOT_APPROVED');
    await status('features', 'nope', { status: 'live', reason: 'Bad key' }).expect(404);

    const on = await status('products', testKey, { status: 'live', reason: 'On sale' }).expect(200);
    expect(on.body.products.find((p: { key: string }) => p.key === testKey).purchasable).toBe(true);
    const off = await status('products', testKey, {
      status: 'disabled',
      reason: 'Withdrawn',
    }).expect(200);
    expect(off.body.products.find((p: { key: string }) => p.key === testKey).purchasable).toBe(
      false,
    );
    const pub = await h.http().get('/v1/billing/catalog').expect(200);
    expect(pub.body.products.some((p: { key: string }) => p.key === testKey)).toBe(false);
  });
});
