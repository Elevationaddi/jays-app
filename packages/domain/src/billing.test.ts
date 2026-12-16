import { describe, expect, it } from 'vitest';
import {
  cannotGoLive,
  CatalogError,
  IMPLEMENTED_FEATURES,
  expandGrants,
  isPurchasable,
  nextPriceAfter,
  priceAt,
  redundantAddons,
  resolveEntitlements,
  SEED_FEATURES,
  SEED_PRODUCTS,
  validateCatalog,
  type CatalogProduct,
  type PriceVersion,
} from './billing.js';

const products = new Map(SEED_PRODUCTS.map((x) => [x.key, x]));
const features = new Map(SEED_FEATURES.map((x) => [x.key, x]));
const price = (key: string, interval: 'month' | 'year' | 'week' | 'campaign' | 'one_time') =>
  products.get(key)?.prices.find((x) => x.interval === interval)?.amountFils;

describe('seed catalogue (founder-approved prices, 15 December 2026)', () => {
  it('is valid', () => {
    expect(validateCatalog(SEED_FEATURES, SEED_PRODUCTS)).toEqual([]);
  });

  it('has the approved plan prices in fils', () => {
    expect(price('plan.retail', 'month')).toBe(19_900);
    expect(price('plan.retail', 'year')).toBe(199_000);
    expect(price('plan.services', 'month')).toBe(29_900);
    expect(price('plan.services', 'year')).toBe(299_000);
    expect(price('plan.complete', 'month')).toBe(39_900);
    expect(price('plan.complete', 'year')).toBe(399_000);
    expect(products.get('plan.enterprise')?.prices[0]).toMatchObject({
      amountFils: 199_900,
      fromPrice: true,
    });
    expect(products.get('plan.enterprise')?.status).toBe('coming_soon');
  });

  it('has every add-on and bundle price from the brief', () => {
    const expected: [string, 'month' | 'week' | 'campaign' | 'one_time', number][] = [
      ['addon.local_area_boost', 'month', 99],
      ['addon.category_spotlight', 'month', 159],
      ['addon.sponsored_search', 'month', 139],
      ['addon.homepage_spotlight', 'week', 299],
      ['addon.featured_product', 'week', 59],
      ['addon.featured_service', 'week', 79],
      ['addon.additional_area', 'month', 59],
      ['addon.targeted_campaign', 'campaign', 99],
      ['addon.seasonal_campaign', 'campaign', 199],
      ['addon.social_media', 'campaign', 399],
      ['addon.homepage_banner', 'week', 599],
      ['addon.new_business_spotlight', 'week', 119],
      ['addon.sponsored_recommendations', 'month', 159],
      ['addon.exclusive_category', 'month', 1_499],
      ['addon.exclusive_area', 'month', 1_999],
      ['addon.brand_campaign', 'campaign', 2_499],
      ['addon.major_seasonal', 'campaign', 4_999],
      ['addon.platform_brand', 'campaign', 9_999],
      ['addon.business_assistant', 'month', 99],
      ['addon.product_descriptions', 'month', 39],
      ['addon.service_descriptions', 'month', 39],
      ['addon.marketing_content', 'month', 79],
      ['addon.campaign_planner', 'month', 79],
      ['addon.forecasting', 'month', 119],
      ['addon.inventory', 'month', 79],
      ['addon.customers', 'month', 99],
      ['addon.pricing', 'month', 79],
      ['addon.support_assistant', 'month', 159],
      ['addon.appointments', 'month', 79],
      ['addon.points', 'month', 79],
      ['addon.stamp_cards', 'month', 39],
      ['addon.membership', 'month', 99],
      ['addon.referrals', 'month', 59],
      ['addon.birthday_offers', 'month', 39],
      ['addon.abandoned_cart', 'month', 59],
      ['addon.rebooking', 'month', 59],
      ['addon.vip_segments', 'month', 79],
      ['addon.personalized_offers', 'month', 79],
      ['addon.additional_branch', 'month', 99],
      ['addon.additional_staff', 'month', 19],
      ['addon.staff_reporting', 'month', 59],
      ['addon.financial_reporting', 'month', 79],
      ['addon.advanced_inventory', 'month', 79],
      ['addon.low_stock_recommendations', 'month', 39],
      ['addon.staff_commission', 'month', 59],
      ['addon.attendance', 'month', 79],
      ['addon.crm', 'month', 99],
      ['addon.gift_cards', 'month', 39],
      ['addon.custom_storefront', 'month', 79],
      ['addon.admin_permissions', 'month', 39],
      ['addon.priority_support', 'month', 79],
      ['bundle.growth', 'month', 359],
      ['bundle.intelligence', 'month', 299],
      ['bundle.loyalty', 'month', 199],
      ['bundle.business_pro', 'month', 239],
      ['bundle.ultimate', 'month', 799],
      ['credits.ai_49', 'one_time', 49],
      ['credits.ai_99', 'one_time', 99],
      ['credits.ai_199', 'one_time', 199],
      ['credits.ai_499', 'one_time', 499],
      ['plan.personal_shopper', 'month', 299],
      ['addon.shopper_city', 'month', 99],
      ['addon.shopper_featured', 'month', 199],
      ['addon.shopper_priority', 'month', 149],
      ['addon.shopper_homepage', 'week', 299],
      ['addon.shopper_analytics', 'month', 79],
    ];
    for (const [key, interval, amount] of expected) {
      expect(price(key, interval), key).toBe(amount * 100);
    }
    expect(price('plan.personal_shopper', 'year')).toBe(299_000);
  });

  it('sells nothing unfinished: base plans, extra team accounts and branches, placements', () => {
    const live = SEED_PRODUCTS.filter((x) => x.status === 'live').map((x) => x.key);
    expect(live.sort()).toEqual([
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
    for (const product of SEED_PRODUCTS) {
      const granted = expandGrants(products, product.key).map((x) =>
        features.get(x.grant.feature)!,
      );
      expect(isPurchasable(product, granted, false), product.key).toBe(live.includes(product.key));
    }
  });

  it('marks generative features as generative AI and nothing else', () => {
    const generative = SEED_FEATURES.filter((x) => x.generativeAi).map((x) => x.key);
    expect(generative.every((k) => k.startsWith('ai.'))).toBe(true);
    expect(
      SEED_FEATURES.filter((x) => x.key.startsWith('insights.')).every((x) => !x.generativeAi),
    ).toBe(true);
  });
});

describe('priceAt and nextPriceAfter', () => {
  const v = (amount: number, at: string): PriceVersion => ({
    productKey: 'plan.retail',
    interval: 'month',
    unit: 'business',
    amountFils: amount,
    fromPrice: false,
    effectiveAt: new Date(at),
  });
  const versions = [v(19_900, '2026-12-01T00:00:00Z'), v(21_900, '2027-03-01T00:00:00Z')];

  it('uses the latest version in force and keeps history', () => {
    expect(
      priceAt(versions, 'plan.retail', 'month', new Date('2027-01-15T00:00:00Z'))?.amountFils,
    ).toBe(19_900);
    expect(
      priceAt(versions, 'plan.retail', 'month', new Date('2027-03-01T00:00:00Z'))?.amountFils,
    ).toBe(21_900);
    expect(
      priceAt(versions, 'plan.retail', 'month', new Date('2026-11-30T00:00:00Z')),
    ).toBeUndefined();
    expect(
      priceAt(versions, 'plan.retail', 'year', new Date('2027-01-15T00:00:00Z')),
    ).toBeUndefined();
  });

  it('shows the scheduled change before it applies', () => {
    expect(
      nextPriceAfter(versions, 'plan.retail', 'month', new Date('2027-01-15T00:00:00Z'))
        ?.amountFils,
    ).toBe(21_900);
    expect(
      nextPriceAfter(versions, 'plan.retail', 'month', new Date('2027-03-02T00:00:00Z')),
    ).toBeUndefined();
  });
});

describe('resolveEntitlements', () => {
  const live = new Map(SEED_FEATURES.map((x) => [x.key, { ...x, status: 'live' as const }]));

  it('gives a plan its core features and included seats and branches', () => {
    const e = resolveEntitlements({
      products,
      features,
      sources: [{ productKey: 'plan.retail', quantity: 1 }],
      liveAiApproved: false,
    });
    expect(e.has('core.shop')).toBe(true);
    expect(e.has('core.services')).toBe(false);
    expect(e.get('limit.team_accounts')?.limit).toBe(3);
    expect(e.get('limit.branches')?.limit).toBe(1);
  });

  it('adds seat and branch add-ons by quantity', () => {
    const e = resolveEntitlements({
      products,
      features,
      sources: [
        { productKey: 'plan.services', quantity: 1 },
        { productKey: 'addon.additional_staff', quantity: 3 },
        { productKey: 'addon.additional_branch', quantity: 2 },
      ],
      liveAiApproved: false,
    });
    expect(e.get('limit.team_accounts')).toMatchObject({
      limit: 8,
      sources: ['plan.services', 'addon.additional_staff'],
    });
    expect(e.get('limit.branches')?.limit).toBe(3);
  });

  it('leaves out features that are not live, even inside a bundle', () => {
    const e = resolveEntitlements({
      products,
      features,
      sources: [{ productKey: 'bundle.ultimate', quantity: 1 }],
      liveAiApproved: false,
    });
    // Only the paid placements in the Growth bundle are live (C5b); everything else is left out.
    expect([...e.keys()].sort()).toEqual([
      'ads.category_spotlight',
      'ads.local_area_boost',
      'ads.sponsored_search',
    ]);
  });

  it('expands bundles of bundles and leaves generative AI out until it is approved', () => {
    const base = {
      products,
      features: live,
      sources: [{ productKey: 'bundle.ultimate', quantity: 1 }],
    };
    const without = resolveEntitlements({ ...base, liveAiApproved: false });
    expect(without.has('ads.local_area_boost')).toBe(true);
    expect(without.has('insights.forecasting')).toBe(true);
    expect(without.has('loyalty.points')).toBe(true);
    expect(without.has('mgmt.crm')).toBe(true);
    expect(without.has('ai.business_assistant')).toBe(false);
    expect(without.get('ads.targeted_campaign')).toMatchObject({ limit: 1, limitPeriod: 'month' });
    const withAi = resolveEntitlements({ ...base, liveAiApproved: true });
    expect(withAi.has('ai.business_assistant')).toBe(true);
  });

  it('adds usage limits from overlapping sources and lets unlimited win', () => {
    const e = resolveEntitlements({
      products,
      features: live,
      sources: [
        { productKey: 'bundle.growth', quantity: 1 },
        { productKey: 'addon.targeted_campaign', quantity: 2 },
        { productKey: 'addon.local_area_boost', quantity: 1 },
      ],
      liveAiApproved: false,
    });
    expect(e.get('ads.targeted_campaign')?.limit).toBe(3);
    expect(e.get('ads.local_area_boost')).toMatchObject({
      limit: null,
      sources: ['bundle.growth', 'addon.local_area_boost'],
    });
  });

  it('refuses bad quantities and unknown products', () => {
    const run = (productKey: string, quantity: number) =>
      resolveEntitlements({
        products,
        features,
        sources: [{ productKey, quantity }],
        liveAiApproved: false,
      });
    expect(() => run('plan.retail', 0)).toThrow(CatalogError);
    expect(() => run('plan.retail', 1.5)).toThrow(CatalogError);
    expect(() => run('plan.nope', 1)).toThrow(CatalogError);
  });
});

describe('redundantAddons', () => {
  it('finds add-ons a bundle already covers, never seats or branches', () => {
    expect(
      redundantAddons(
        products,
        features,
        ['addon.local_area_boost', 'addon.sponsored_search', 'addon.crm', 'addon.additional_staff'],
        'bundle.growth',
      ),
    ).toEqual(['addon.local_area_boost', 'addon.sponsored_search']);
    expect(
      redundantAddons(
        products,
        features,
        ['addon.crm', 'addon.points', 'addon.membership'],
        'bundle.ultimate',
      ),
    ).toEqual(['addon.crm', 'addon.points']);
  });
});

describe('validateCatalog', () => {
  const base = (over: Partial<CatalogProduct>): CatalogProduct => ({
    key: 'addon.x',
    kind: 'addon',
    audience: 'business',
    group: 'management',
    status: 'live',
    modes: [],
    name: { en: 'X', ar: 'X' },
    grants: [{ feature: 'mgmt.crm', limit: null, limitPeriod: null }],
    components: [],
    prices: [{ interval: 'month', unit: 'business', amountFils: 100, fromPrice: false }],
    ...over,
  });

  it('reports cycles, unknown features, plans without a mode and bad prices', () => {
    const problems = validateCatalog(SEED_FEATURES, [
      base({ key: 'bundle.a', kind: 'bundle', components: ['bundle.b'] }),
      base({ key: 'bundle.b', kind: 'bundle', components: ['bundle.a'] }),
      base({
        key: 'addon.y',
        grants: [{ feature: 'nope.feature', limit: null, limitPeriod: null }],
      }),
      base({ key: 'plan.z', kind: 'plan' }),
      base({
        key: 'addon.w',
        prices: [{ interval: 'month', unit: 'business', amountFils: 0, fromPrice: false }],
      }),
    ]);
    expect(problems.some((x) => x.startsWith('Bundle cycle'))).toBe(true);
    expect(problems).toContain('addon.y grants unknown feature nope.feature');
    expect(problems).toContain('plan.z is a plan that covers no mode');
    expect(problems).toContain('addon.w has a bad month price');
  });
});

describe('cannotGoLive', () => {
  it('allows only implemented features, and generative AI only once approved', () => {
    expect(cannotGoLive({ key: 'core.shop', generativeAi: false })).toBeNull();
    expect(cannotGoLive({ key: 'loyalty.points', generativeAi: false })).toBe('NOT_IMPLEMENTED');
    expect(cannotGoLive({ key: 'ai.business_assistant', generativeAi: true })).toBe(
      'LIVE_AI_NOT_APPROVED',
    );
  });

  it('agrees with the seed: every live seed feature is implemented', () => {
    for (const feat of SEED_FEATURES.filter((x) => x.status === 'live')) {
      expect(IMPLEMENTED_FEATURES.has(feat.key), feat.key).toBe(true);
    }
  });
});
