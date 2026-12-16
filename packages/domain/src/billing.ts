import type { Mode } from './modes.js';

/**
 * Subscription monetization catalogue (ADR-0049; docs/monetization). Pure types and rules: what
 * a business can buy, the prices in force at a time, and the features (with limits) a set of
 * purchases grants.
 *
 * The prices here are the founder-approved proposals of 5 and 15 December 2026. They are only the
 * **seed** for an empty database (migration 0032 inserts them). From then on every price, status
 * and limit is a database row that finance changes in the admin console; application logic never
 * reads these constants to charge anyone.
 */

/**
 * Live generative AI (Group B) is not approved (M-15, 15 December 2026). Changing this to true is
 * a founder decision recorded in an ADR, never a setting: no generative feature can be sold or
 * used while it is false.
 */
export const LIVE_AI_APPROVED = false;

/**
 * Features whose server-side implementation exists. Finance can mark a feature `live` only when
 * it is listed here, so a feature that is not built can never be sold by flipping a status (the
 * brief: "Do not allow payment for features that are not operational"). Each phase that ships a
 * feature adds it here with its tests.
 */
export const IMPLEMENTED_FEATURES: ReadonlySet<string> = new Set([
  'core.shop',
  'core.services',
  'core.combined_reporting',
  'limit.team_accounts',
  'limit.branches',
  // Paid placements (C5b, migration 0037).
  'ads.local_area_boost',
  'ads.category_spotlight',
  'ads.sponsored_search',
  'ads.homepage_spotlight',
  'ads.featured_product',
  'ads.featured_service',
  'ads.new_business_spotlight',
  // Sponsored Recommendations and Custom Homepage Banner (QA brief section 10, migration 0040).
  'ads.sponsored_recommendations',
  'ads.homepage_banner',
]);

/** Why a feature cannot be marked live, or null when it can. */
export function cannotGoLive(
  feature: { key: string; generativeAi: boolean },
  liveAiApproved: boolean = LIVE_AI_APPROVED,
): 'NOT_IMPLEMENTED' | 'LIVE_AI_NOT_APPROVED' | null {
  if (feature.generativeAi && !liveAiApproved) return 'LIVE_AI_NOT_APPROVED';
  if (!IMPLEMENTED_FEATURES.has(feature.key)) return 'NOT_IMPLEMENTED';
  return null;
}

export const FEATURE_STATUSES = ['live', 'coming_soon', 'disabled'] as const;
export type FeatureStatus = (typeof FEATURE_STATUSES)[number];

/** `access` features are on or off (with an optional usage limit); `quantity` ones add up. */
export const FEATURE_KINDS = ['access', 'quantity'] as const;
export type FeatureKind = (typeof FEATURE_KINDS)[number];

export const FEATURE_GROUPS = [
  'core',
  'limits',
  'advertising',
  'intelligence',
  'loyalty',
  'management',
  'shopper',
] as const;
export type FeatureGroup = (typeof FEATURE_GROUPS)[number];

export const PRODUCT_KINDS = ['plan', 'addon', 'bundle', 'credit_pack'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

/** Who buys it: marketplace businesses, or personal shoppers (Coming Soon, ADR-0049 section 7). */
export const PRODUCT_AUDIENCES = ['business', 'shopper'] as const;
export type ProductAudience = (typeof PRODUCT_AUDIENCES)[number];

export const BILLING_INTERVALS = ['month', 'year', 'week', 'campaign', 'one_time'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** What one unit of a price buys: the whole business, or one seat, branch, area or city. */
export const BILLING_UNITS = ['business', 'seat', 'branch', 'area', 'city'] as const;
export type BillingUnit = (typeof BILLING_UNITS)[number];

/** Usage limits reset each calendar month (UAE time) or never (for the life of the purchase). */
export const LIMIT_PERIODS = ['month', 'lifetime'] as const;
export type LimitPeriod = (typeof LIMIT_PERIODS)[number];

export const FEATURE_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
export const PRODUCT_KEY_PATTERN = /^(plan|addon|bundle|credits)\.[a-z][a-z0-9_]*$/;

export interface CatalogFeature {
  key: string;
  group: FeatureGroup;
  kind: FeatureKind;
  status: FeatureStatus;
  /** Uses a live generative AI provider. Never sellable while live AI is not approved (M-15). */
  generativeAi: boolean;
  name: { en: string; ar: string };
}

export interface CatalogGrant {
  feature: string;
  /** Null: no limit. For `quantity` features, the number of units included. */
  limit: number | null;
  limitPeriod: LimitPeriod | null;
}

export interface CatalogPrice {
  interval: BillingInterval;
  unit: BillingUnit;
  amountFils: number;
  /** "From AED X": the listed amount is the minimum; finance agrees the final price. */
  fromPrice: boolean;
}

export interface CatalogProduct {
  key: string;
  kind: ProductKind;
  audience: ProductAudience;
  group: FeatureGroup;
  status: FeatureStatus;
  /** Plans: the modes they cover. Add-ons: the business needs at least one of these. Empty: any. */
  modes: readonly Mode[];
  name: { en: string; ar: string };
  grants: readonly CatalogGrant[];
  /** Bundles only: the bundles or add-ons this bundle contains (their grants are included). */
  components: readonly string[];
  prices: readonly CatalogPrice[];
}

const aed = (amount: number) => Math.round(amount * 100);

const f = (
  key: string,
  group: FeatureGroup,
  en: string,
  ar: string,
  opts: { status?: FeatureStatus; kind?: FeatureKind; generativeAi?: boolean } = {},
): CatalogFeature => ({
  key,
  group,
  kind: opts.kind ?? 'access',
  status: opts.status ?? 'coming_soon',
  generativeAi: opts.generativeAi ?? false,
  name: { en, ar },
});

/**
 * Every capability a purchase can grant. Only features that work today are `live` (the brief:
 * nothing unfinished may be sold); the rest are Coming Soon until their phase ships.
 */
export const SEED_FEATURES: readonly CatalogFeature[] = [
  // Core marketplace capabilities included in the base plans (already built, phases 3-18).
  f(
    'core.shop',
    'core',
    'Product storefront, catalogue, inventory, orders and returns',
    'متجر المنتجات والكتالوج والمخزون والطلبات والمرتجعات',
    { status: 'live' },
  ),
  f(
    'core.services',
    'core',
    'Service listings, staff, calendars, appointments and home services',
    'الخدمات والموظفون والتقويم والمواعيد والخدمات المنزلية',
    { status: 'live' },
  ),
  f(
    'core.combined_reporting',
    'core',
    'Combined product and service reporting',
    'تقارير موحدة للمنتجات والخدمات',
    { status: 'live' },
  ),
  f('limit.team_accounts', 'limits', 'Team accounts', 'حسابات الفريق', {
    status: 'live',
    kind: 'quantity',
  }),
  f('limit.branches', 'limits', 'Branches and locations', 'الفروع والمواقع', {
    status: 'live',
    kind: 'quantity',
  }),
  f('limit.promotion_areas', 'limits', 'Promotion areas', 'مناطق الترويج', { kind: 'quantity' }),
  // Advertising and visibility (Phase D).
  f('ads.local_area_boost', 'advertising', 'Local Area Boost', 'تعزيز المنطقة المحلية', {
    status: 'live',
  }),
  f('ads.category_spotlight', 'advertising', 'Category Spotlight', 'إبراز في الفئة', {
    status: 'live',
  }),
  f('ads.sponsored_search', 'advertising', 'Sponsored Search', 'نتائج بحث مُموّلة', {
    status: 'live',
  }),
  f('ads.homepage_spotlight', 'advertising', 'Homepage Spotlight', 'إبراز في الصفحة الرئيسية', {
    status: 'live',
  }),
  f('ads.featured_product', 'advertising', 'Featured Product', 'منتج مميز', { status: 'live' }),
  f('ads.featured_service', 'advertising', 'Featured Service', 'خدمة مميزة', { status: 'live' }),
  f('ads.targeted_campaign', 'advertising', 'Targeted Customer Campaign', 'حملة موجهة للعملاء'),
  f('ads.seasonal_campaign', 'advertising', 'Seasonal Campaign', 'حملة موسمية'),
  f('ads.social_media', 'advertising', 'Social Media Promotion', 'ترويج عبر وسائل التواصل'),
  f(
    'ads.homepage_banner',
    'advertising',
    'Custom Homepage Banner',
    'لافتة مخصصة في الصفحة الرئيسية',
    { status: 'live' },
  ),
  f(
    'ads.new_business_spotlight',
    'advertising',
    'New Business Spotlight',
    'إبراز الأعمال الجديدة',
    { status: 'live' },
  ),
  f('ads.sponsored_recommendations', 'advertising', 'Sponsored Recommendations', 'توصيات مُموّلة', {
    status: 'live',
  }),
  f('ads.exclusive_category', 'advertising', 'Exclusive Category Sponsorship', 'رعاية حصرية للفئة'),
  f('ads.exclusive_area', 'advertising', 'Exclusive Area Campaign', 'حملة حصرية للمنطقة'),
  f('ads.brand_campaign', 'advertising', 'Featured Brand Campaign', 'حملة علامة تجارية مميزة'),
  f('ads.major_seasonal', 'advertising', 'Major Seasonal Sponsorship', 'رعاية موسمية كبرى'),
  f(
    'ads.platform_brand',
    'advertising',
    'Platform-wide Brand Campaign',
    'حملة علامة تجارية على مستوى المنصة',
  ),
  // Intelligent tools. Group A (insights.*) needs no external AI (Phase E); Group B (ai.*) is
  // generative and stays Coming Soon until live AI is approved (Phase F, M-15).
  f('ai.business_assistant', 'intelligence', 'AI Business Assistant', 'مساعد الأعمال الذكي', {
    generativeAi: true,
  }),
  f(
    'ai.product_descriptions',
    'intelligence',
    'AI Product Description Generator',
    'مولّد أوصاف المنتجات بالذكاء الاصطناعي',
    { generativeAi: true },
  ),
  f(
    'ai.service_descriptions',
    'intelligence',
    'AI Service Description Generator',
    'مولّد أوصاف الخدمات بالذكاء الاصطناعي',
    { generativeAi: true },
  ),
  f(
    'ai.marketing_content',
    'intelligence',
    'AI Marketing Content Generator',
    'مولّد المحتوى التسويقي بالذكاء الاصطناعي',
    { generativeAi: true },
  ),
  f(
    'ai.campaign_planner',
    'intelligence',
    'AI Campaign Planner',
    'مخطط الحملات بالذكاء الاصطناعي',
    { generativeAi: true },
  ),
  f(
    'ai.support_assistant',
    'intelligence',
    'AI Customer Support Assistant',
    'مساعد دعم العملاء بالذكاء الاصطناعي',
    { generativeAi: true },
  ),
  f(
    'insights.forecasting',
    'intelligence',
    'Sales and Demand Forecasting',
    'توقعات المبيعات والطلب',
  ),
  f('insights.inventory', 'intelligence', 'Inventory Recommendations', 'توصيات المخزون'),
  f('insights.customers', 'intelligence', 'Customer Insights', 'رؤى العملاء'),
  f('insights.pricing', 'intelligence', 'Pricing Recommendations', 'توصيات التسعير'),
  f('insights.appointments', 'intelligence', 'Appointment Optimization', 'تحسين المواعيد'),
  // Loyalty and retention (Phase E). Reminders are in-app only (M-16); money-value points,
  // memberships and gift cards wait for legal review (M-17).
  f('loyalty.points', 'loyalty', 'Loyalty Points', 'نقاط الولاء'),
  f('loyalty.stamp_cards', 'loyalty', 'Digital Stamp Cards', 'بطاقات الأختام الرقمية'),
  f('loyalty.membership', 'loyalty', 'Customer Membership Programs', 'برامج عضوية العملاء'),
  f('loyalty.referrals', 'loyalty', 'Referral System', 'نظام الإحالة'),
  f('loyalty.birthday_offers', 'loyalty', 'Birthday Offers', 'عروض أعياد الميلاد'),
  f('loyalty.abandoned_cart', 'loyalty', 'Abandoned Cart Reminders', 'تذكيرات السلة المتروكة'),
  f('loyalty.rebooking', 'loyalty', 'Rebooking Reminders', 'تذكيرات إعادة الحجز'),
  f('loyalty.vip_segments', 'loyalty', 'VIP Customer Segmentation', 'تصنيف كبار العملاء'),
  f('loyalty.personalized_offers', 'loyalty', 'Personalized Offers', 'عروض مخصصة'),
  // Advanced business management (Phases D-E).
  f('mgmt.staff_reporting', 'management', 'Advanced Staff Reporting', 'تقارير متقدمة للموظفين'),
  f(
    'mgmt.financial_reporting',
    'management',
    'Advanced Financial Reporting',
    'تقارير مالية متقدمة',
  ),
  f('mgmt.advanced_inventory', 'management', 'Advanced Inventory Management', 'إدارة مخزون متقدمة'),
  f(
    'mgmt.low_stock_recommendations',
    'management',
    'Low-stock Recommendations',
    'توصيات انخفاض المخزون',
  ),
  f('mgmt.staff_commission', 'management', 'Staff Commission Management', 'إدارة عمولات الموظفين'),
  f('mgmt.attendance', 'management', 'Attendance Management', 'إدارة الحضور'),
  f('mgmt.crm', 'management', 'Advanced CRM', 'إدارة علاقات العملاء المتقدمة'),
  f('mgmt.gift_cards', 'management', 'Branded Gift Cards', 'بطاقات هدايا بعلامتك التجارية'),
  f('mgmt.custom_storefront', 'management', 'Custom Storefront', 'واجهة متجر مخصصة'),
  f(
    'mgmt.admin_permissions',
    'management',
    'Additional Admin Permissions',
    'صلاحيات إدارية إضافية',
  ),
  f('mgmt.priority_support', 'management', 'Priority Support', 'دعم ذو أولوية'),
  // Personal shopper division (Coming Soon, behind a disabled module flag; Phase G).
  f(
    'shopper.access',
    'shopper',
    'Personal shopper requests and quotations',
    'طلبات وعروض المتسوق الشخصي',
  ),
  f('shopper.additional_city', 'shopper', 'Additional City Coverage', 'تغطية مدينة إضافية', {
    kind: 'quantity',
  }),
  f('shopper.featured', 'shopper', 'Featured Personal Shopper', 'متسوق شخصي مميز'),
  f('shopper.priority_visibility', 'shopper', 'Priority Local Visibility', 'أولوية الظهور المحلي'),
  f(
    'shopper.homepage_spotlight',
    'shopper',
    'Shopper Homepage Spotlight',
    'إبراز المتسوق في الصفحة الرئيسية',
  ),
  f('shopper.analytics', 'shopper', 'Advanced Shopper Analytics', 'تحليلات متقدمة للمتسوق'),
];

const g = (
  feature: string,
  limit: number | null = null,
  limitPeriod: LimitPeriod | null = null,
) => ({
  feature,
  limit,
  limitPeriod,
});
const monthly = (
  amount: number,
  unit: BillingUnit = 'business',
  fromPrice = false,
): CatalogPrice => ({
  interval: 'month',
  unit,
  amountFils: aed(amount),
  fromPrice,
});
const yearly = (amount: number): CatalogPrice => ({
  interval: 'year',
  unit: 'business',
  amountFils: aed(amount),
  fromPrice: false,
});
const weekly = (amount: number): CatalogPrice => ({
  interval: 'week',
  unit: 'business',
  amountFils: aed(amount),
  fromPrice: false,
});
const perCampaign = (amount: number, fromPrice = false): CatalogPrice => ({
  interval: 'campaign',
  unit: 'business',
  amountFils: aed(amount),
  fromPrice,
});
const oneTime = (amount: number): CatalogPrice => ({
  interval: 'one_time',
  unit: 'business',
  amountFils: aed(amount),
  fromPrice: false,
});

type ProductOpts = Partial<Pick<CatalogProduct, 'status' | 'modes' | 'components' | 'audience'>>;
const p = (
  key: string,
  kind: ProductKind,
  group: FeatureGroup,
  en: string,
  ar: string,
  grants: readonly CatalogGrant[],
  prices: readonly CatalogPrice[],
  opts: ProductOpts = {},
): CatalogProduct => ({
  key,
  kind,
  audience: opts.audience ?? 'business',
  group,
  status: opts.status ?? 'coming_soon',
  modes: opts.modes ?? [],
  name: { en, ar },
  grants,
  components: opts.components ?? [],
  prices,
});

/** A single-feature add-on billed monthly. */
const addon = (
  feature: string,
  amount: number,
  modes: readonly Mode[] = [],
  status: FeatureStatus = 'coming_soon',
) => {
  const feat = SEED_FEATURES.find((x) => x.key === feature);
  if (!feat) throw new Error(`Unknown feature ${feature}`);
  return p(
    `addon.${feature.split('.')[1]}`,
    'addon',
    feat.group,
    feat.name.en,
    feat.name.ar,
    [g(feature)],
    [monthly(amount)],
    { modes, status },
  );
};

/** M-10 (approved 15 December 2026): what each base plan includes. */
export const SEED_PLAN_INCLUSIONS = {
  'plan.retail': { teamAccounts: 3, branches: 1 },
  'plan.services': { teamAccounts: 5, branches: 1 },
  'plan.complete': { teamAccounts: 8, branches: 1 },
} as const;

const plan = (
  key: keyof typeof SEED_PLAN_INCLUSIONS,
  en: string,
  ar: string,
  modes: readonly Mode[],
  month: number,
  year: number,
) => {
  const inc = SEED_PLAN_INCLUSIONS[key];
  const core = [
    ...(modes.includes('shop') ? [g('core.shop')] : []),
    ...(modes.includes('services') ? [g('core.services')] : []),
    ...(modes.length > 1 ? [g('core.combined_reporting')] : []),
  ];
  return p(
    key,
    'plan',
    'core',
    en,
    ar,
    [...core, g('limit.team_accounts', inc.teamAccounts), g('limit.branches', inc.branches)],
    [monthly(month), yearly(year)],
    { status: 'live', modes },
  );
};

const GROWTH = [
  g('ads.local_area_boost'),
  g('ads.sponsored_search'),
  g('ads.category_spotlight'),
  g('ads.targeted_campaign', 1, 'month'),
];
// The AI budget ceiling is enforced in the AI credit ledger (Phase F), not as a feature limit.
const INTELLIGENCE = [
  g('insights.customers'),
  g('insights.forecasting'),
  g('insights.inventory'),
  g('insights.pricing'),
  g('insights.appointments'),
  g('ai.business_assistant'),
  g('ai.product_descriptions'),
  g('ai.service_descriptions'),
  g('ai.marketing_content'),
  g('ai.campaign_planner'),
];
const LOYALTY = [
  g('loyalty.points'),
  g('loyalty.stamp_cards'),
  g('loyalty.referrals'),
  g('loyalty.birthday_offers'),
  g('loyalty.rebooking'),
  g('loyalty.abandoned_cart'),
];
const PRO = [
  g('mgmt.financial_reporting'),
  g('mgmt.staff_reporting'),
  g('mgmt.crm'),
  g('mgmt.advanced_inventory'),
  g('mgmt.low_stock_recommendations'),
];

export const SEED_PRODUCTS: readonly CatalogProduct[] = [
  // Base plans (section 3 of the brief).
  plan('plan.retail', 'JOIE Retail', 'جوي للتجزئة', ['shop'], 199, 1_990),
  plan('plan.services', 'JOIE Services', 'جوي للخدمات', ['services'], 299, 2_990),
  plan('plan.complete', 'JOIE Complete', 'جوي الشامل', ['shop', 'services'], 399, 3_990),
  p(
    'plan.enterprise',
    'plan',
    'core',
    'JOIE Enterprise',
    'جوي للمؤسسات',
    [
      g('core.shop'),
      g('core.services'),
      g('core.combined_reporting'),
      g('limit.team_accounts', 25),
      g('limit.branches', 5),
    ],
    [monthly(1_999, 'business', true)],
    { modes: ['shop', 'services'] },
  ),
  // Advertising and visibility.
  addon('ads.local_area_boost', 99, [], 'live'),
  addon('ads.category_spotlight', 159, [], 'live'),
  addon('ads.sponsored_search', 139, [], 'live'),
  p(
    'addon.homepage_spotlight',
    'addon',
    'advertising',
    'Homepage Spotlight',
    'إبراز في الصفحة الرئيسية',
    [g('ads.homepage_spotlight')],
    [weekly(299)],
    { status: 'live' },
  ),
  p(
    'addon.featured_product',
    'addon',
    'advertising',
    'Featured Product',
    'منتج مميز',
    [g('ads.featured_product')],
    [weekly(59)],
    { modes: ['shop'], status: 'live' },
  ),
  p(
    'addon.featured_service',
    'addon',
    'advertising',
    'Featured Service',
    'خدمة مميزة',
    [g('ads.featured_service')],
    [weekly(79)],
    { modes: ['services'], status: 'live' },
  ),
  p(
    'addon.additional_area',
    'addon',
    'advertising',
    'Additional Area Promotion',
    'ترويج منطقة إضافية',
    [g('limit.promotion_areas', 1)],
    [monthly(59, 'area')],
  ),
  p(
    'addon.targeted_campaign',
    'addon',
    'advertising',
    'Targeted Customer Campaign',
    'حملة موجهة للعملاء',
    [g('ads.targeted_campaign', 1, 'lifetime')],
    [perCampaign(99)],
  ),
  p(
    'addon.seasonal_campaign',
    'addon',
    'advertising',
    'Seasonal Campaign',
    'حملة موسمية',
    [g('ads.seasonal_campaign', 1, 'lifetime')],
    [perCampaign(199)],
  ),
  p(
    'addon.social_media',
    'addon',
    'advertising',
    'Social Media Promotion',
    'ترويج عبر وسائل التواصل',
    [g('ads.social_media', 1, 'lifetime')],
    [perCampaign(399, true)],
  ),
  p(
    'addon.homepage_banner',
    'addon',
    'advertising',
    'Custom Homepage Banner',
    'لافتة مخصصة في الصفحة الرئيسية',
    [g('ads.homepage_banner')],
    [weekly(599)],
    { status: 'live' },
  ),
  p(
    'addon.new_business_spotlight',
    'addon',
    'advertising',
    'New Business Spotlight',
    'إبراز الأعمال الجديدة',
    [g('ads.new_business_spotlight')],
    [weekly(119)],
    { status: 'live' },
  ),
  addon('ads.sponsored_recommendations', 159, [], 'live'),
  p(
    'addon.exclusive_category',
    'addon',
    'advertising',
    'Exclusive Category Sponsorship',
    'رعاية حصرية للفئة',
    [g('ads.exclusive_category')],
    [monthly(1_499, 'business', true)],
  ),
  p(
    'addon.exclusive_area',
    'addon',
    'advertising',
    'Exclusive Area Campaign',
    'حملة حصرية للمنطقة',
    [g('ads.exclusive_area')],
    [monthly(1_999, 'business', true)],
  ),
  p(
    'addon.brand_campaign',
    'addon',
    'advertising',
    'Featured Brand Campaign',
    'حملة علامة تجارية مميزة',
    [g('ads.brand_campaign', 1, 'lifetime')],
    [perCampaign(2_499, true)],
  ),
  p(
    'addon.major_seasonal',
    'addon',
    'advertising',
    'Major Seasonal Sponsorship',
    'رعاية موسمية كبرى',
    [g('ads.major_seasonal', 1, 'lifetime')],
    [perCampaign(4_999, true)],
  ),
  p(
    'addon.platform_brand',
    'addon',
    'advertising',
    'Platform-wide Brand Campaign',
    'حملة علامة تجارية على مستوى المنصة',
    [g('ads.platform_brand', 1, 'lifetime')],
    [perCampaign(9_999, true)],
  ),
  // Intelligent business tools.
  addon('ai.business_assistant', 99),
  addon('ai.product_descriptions', 39, ['shop']),
  addon('ai.service_descriptions', 39, ['services']),
  addon('ai.marketing_content', 79),
  addon('ai.campaign_planner', 79),
  addon('insights.forecasting', 119),
  addon('insights.inventory', 79, ['shop']),
  addon('insights.customers', 99),
  addon('insights.pricing', 79),
  addon('ai.support_assistant', 159),
  addon('insights.appointments', 79, ['services']),
  // Loyalty and retention.
  addon('loyalty.points', 79),
  addon('loyalty.stamp_cards', 39),
  addon('loyalty.membership', 99),
  addon('loyalty.referrals', 59),
  addon('loyalty.birthday_offers', 39),
  addon('loyalty.abandoned_cart', 59, ['shop']),
  addon('loyalty.rebooking', 59, ['services']),
  addon('loyalty.vip_segments', 79),
  addon('loyalty.personalized_offers', 79),
  // Advanced business management.
  p(
    'addon.additional_branch',
    'addon',
    'management',
    'Additional Branch',
    'فرع إضافي',
    [g('limit.branches', 1)],
    [monthly(99, 'branch')],
    // Live since C5 (migration 0036): the limit it raises is enforced.
    { status: 'live' },
  ),
  p(
    'addon.additional_staff',
    'addon',
    'management',
    'Additional Staff Account',
    'حساب موظف إضافي',
    [g('limit.team_accounts', 1)],
    [monthly(19, 'seat')],
    { status: 'live' },
  ),
  addon('mgmt.staff_reporting', 59, ['services']),
  addon('mgmt.financial_reporting', 79),
  addon('mgmt.advanced_inventory', 79, ['shop']),
  addon('mgmt.low_stock_recommendations', 39, ['shop']),
  addon('mgmt.staff_commission', 59, ['services']),
  addon('mgmt.attendance', 79, ['services']),
  addon('mgmt.crm', 99),
  addon('mgmt.gift_cards', 39),
  addon('mgmt.custom_storefront', 79),
  addon('mgmt.admin_permissions', 39),
  addon('mgmt.priority_support', 79),
  // Premium bundles (section 6). Overlaps are resolved on features, so nothing is charged twice.
  p('bundle.growth', 'bundle', 'advertising', 'Growth Bundle', 'باقة النمو', GROWTH, [
    monthly(359),
  ]),
  p(
    'bundle.intelligence',
    'bundle',
    'intelligence',
    'Intelligence Bundle',
    'باقة الذكاء',
    INTELLIGENCE,
    [monthly(299)],
  ),
  p(
    'bundle.loyalty',
    'bundle',
    'loyalty',
    'Customer Loyalty Bundle',
    'باقة ولاء العملاء',
    LOYALTY,
    [monthly(199)],
  ),
  p(
    'bundle.business_pro',
    'bundle',
    'management',
    'Business Pro Bundle',
    'باقة الأعمال الاحترافية',
    PRO,
    [monthly(239)],
  ),
  p(
    'bundle.ultimate',
    'bundle',
    'advertising',
    'Ultimate Growth Bundle',
    'باقة النمو الشاملة',
    [],
    [monthly(799)],
    {
      components: ['bundle.growth', 'bundle.intelligence', 'bundle.loyalty', 'bundle.business_pro'],
    },
  ),
  // Prepaid AI credit top-ups (M-15). Credit conversion is set once model prices are verified.
  p(
    'credits.ai_49',
    'credit_pack',
    'intelligence',
    'AI credits AED 49',
    'رصيد ذكاء اصطناعي 49 درهم',
    [],
    [oneTime(49)],
  ),
  p(
    'credits.ai_99',
    'credit_pack',
    'intelligence',
    'AI credits AED 99',
    'رصيد ذكاء اصطناعي 99 درهم',
    [],
    [oneTime(99)],
  ),
  p(
    'credits.ai_199',
    'credit_pack',
    'intelligence',
    'AI credits AED 199',
    'رصيد ذكاء اصطناعي 199 درهم',
    [],
    [oneTime(199)],
  ),
  p(
    'credits.ai_499',
    'credit_pack',
    'intelligence',
    'AI credits AED 499',
    'رصيد ذكاء اصطناعي 499 درهم',
    [],
    [oneTime(499)],
  ),
  // Personal shopper division (Coming Soon).
  p(
    'plan.personal_shopper',
    'plan',
    'shopper',
    'JOIE Personal Shopper',
    'جوي المتسوق الشخصي',
    [g('shopper.access'), g('shopper.additional_city', 1)],
    [monthly(299), yearly(2_990)],
    { audience: 'shopper' },
  ),
  p(
    'addon.shopper_city',
    'addon',
    'shopper',
    'Additional City Coverage',
    'تغطية مدينة إضافية',
    [g('shopper.additional_city', 1)],
    [monthly(99, 'city')],
    { audience: 'shopper' },
  ),
  p(
    'addon.shopper_featured',
    'addon',
    'shopper',
    'Featured Personal Shopper',
    'متسوق شخصي مميز',
    [g('shopper.featured')],
    [monthly(199)],
    { audience: 'shopper' },
  ),
  p(
    'addon.shopper_priority',
    'addon',
    'shopper',
    'Priority Local Visibility',
    'أولوية الظهور المحلي',
    [g('shopper.priority_visibility')],
    [monthly(149)],
    { audience: 'shopper' },
  ),
  p(
    'addon.shopper_homepage',
    'addon',
    'shopper',
    'Shopper Homepage Spotlight',
    'إبراز المتسوق في الصفحة الرئيسية',
    [g('shopper.homepage_spotlight')],
    [weekly(299)],
    { audience: 'shopper' },
  ),
  p(
    'addon.shopper_analytics',
    'addon',
    'shopper',
    'Advanced Shopper Analytics',
    'تحليلات متقدمة للمتسوق',
    [g('shopper.analytics')],
    [monthly(79)],
    { audience: 'shopper' },
  ),
];

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------

export interface PriceVersion {
  productKey: string;
  interval: BillingInterval;
  unit: BillingUnit;
  amountFils: number;
  fromPrice: boolean;
  effectiveAt: Date;
}

/**
 * The price of a product for an interval at a time: the latest version whose effective time is
 * not after `at`. History is never edited; a scheduled change is a version in the future.
 */
export function priceAt(
  versions: readonly PriceVersion[],
  productKey: string,
  interval: BillingInterval,
  at: Date,
): PriceVersion | undefined {
  let best: PriceVersion | undefined;
  for (const v of versions) {
    if (v.productKey !== productKey || v.interval !== interval) continue;
    if (v.effectiveAt.getTime() > at.getTime()) continue;
    if (!best || v.effectiveAt.getTime() > best.effectiveAt.getTime()) best = v;
  }
  return best;
}

/** The next scheduled price after `at`, if one exists (shown to businesses before it applies). */
export function nextPriceAfter(
  versions: readonly PriceVersion[],
  productKey: string,
  interval: BillingInterval,
  at: Date,
): PriceVersion | undefined {
  let best: PriceVersion | undefined;
  for (const v of versions) {
    if (v.productKey !== productKey || v.interval !== interval) continue;
    if (v.effectiveAt.getTime() <= at.getTime()) continue;
    if (!best || v.effectiveAt.getTime() < best.effectiveAt.getTime()) best = v;
  }
  return best;
}

/**
 * A product can be bought only when it and every feature it grants are `live`, and no granted
 * feature is generative AI while live AI is not approved. Coming Soon items are shown, never sold.
 */
export function isPurchasable(
  product: Pick<CatalogProduct, 'status'>,
  grantedFeatures: readonly Pick<CatalogFeature, 'status' | 'generativeAi'>[],
  liveAiApproved: boolean,
): boolean {
  if (product.status !== 'live') return false;
  return grantedFeatures.every(
    (feat) => feat.status === 'live' && (liveAiApproved || !feat.generativeAi),
  );
}

export interface EntitlementSource {
  productKey: string;
  quantity: number;
}

export interface Entitlement {
  feature: string;
  /** Null: unlimited. */
  limit: number | null;
  limitPeriod: LimitPeriod | null;
  /** The purchased products that grant it, for "what includes this" and overlap checks. */
  sources: string[];
}

export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogError';
  }
}

/**
 * The grants of a product with its bundle components expanded, each paired with the product
 * that granted it. Refuses cycles and unknown components.
 */
export function expandGrants(
  products: ReadonlyMap<string, Pick<CatalogProduct, 'grants' | 'components'>>,
  key: string,
  seen: readonly string[] = [],
): { grant: CatalogGrant; via: string }[] {
  if (seen.includes(key)) throw new CatalogError(`Bundle cycle: ${[...seen, key].join(' > ')}`);
  const product = products.get(key);
  if (!product) throw new CatalogError(`Unknown product ${key}`);
  return [
    ...product.grants.map((grant) => ({ grant, via: key })),
    ...product.components.flatMap((c) => expandGrants(products, c, [...seen, key])),
  ];
}

/**
 * The features a business holds from its active purchases (ADR-0049 section 4.3).
 *
 * - `quantity` features add up across sources, multiplied by the purchased quantity (three
 *   extra seats add three team accounts).
 * - `access` features are held if any source grants them; their usage limits add up the same way.
 * - Any source with no limit makes the result unlimited.
 * - Features that are not `live` are left out, so a Coming Soon feature is never usable even if
 *   a bundle lists it, and generative AI only once live AI is approved.
 */
export function resolveEntitlements(input: {
  products: ReadonlyMap<string, Pick<CatalogProduct, 'grants' | 'components'>>;
  features: ReadonlyMap<string, Pick<CatalogFeature, 'status' | 'generativeAi'>>;
  sources: readonly EntitlementSource[];
  liveAiApproved: boolean;
}): Map<string, Entitlement> {
  const out = new Map<string, Entitlement>();
  for (const source of input.sources) {
    if (!Number.isSafeInteger(source.quantity) || source.quantity < 1) {
      throw new CatalogError(`Quantity must be a positive whole number, got ${source.quantity}`);
    }
    for (const { grant } of expandGrants(input.products, source.productKey)) {
      const feat = input.features.get(grant.feature);
      if (!feat || feat.status !== 'live' || (feat.generativeAi && !input.liveAiApproved)) continue;
      const add = grant.limit === null ? null : grant.limit * source.quantity;
      const current = out.get(grant.feature);
      if (!current) {
        out.set(grant.feature, {
          feature: grant.feature,
          limit: add,
          limitPeriod: grant.limitPeriod,
          sources: [source.productKey],
        });
        continue;
      }
      current.limit = current.limit === null || add === null ? null : current.limit + add;
      current.limitPeriod ??= grant.limitPeriod;
      if (!current.sources.includes(source.productKey)) current.sources.push(source.productKey);
    }
  }
  return out;
}

/**
 * Add-ons the business already pays for whose every feature a bundle also grants: the
 * configurator offers to drop them when the bundle is bought, so nothing is paid twice.
 * Quantity features (seats, branches) are never redundant: they add up.
 */
export function redundantAddons(
  products: ReadonlyMap<string, Pick<CatalogProduct, 'grants' | 'components' | 'kind'>>,
  features: ReadonlyMap<string, Pick<CatalogFeature, 'kind'>>,
  heldAddons: readonly string[],
  bundleKey: string,
): string[] {
  const covered = new Set(expandGrants(products, bundleKey).map((x) => x.grant.feature));
  return heldAddons.filter((key) => {
    const product = products.get(key);
    if (!product || product.kind !== 'addon') return false;
    const grants = expandGrants(products, key).map((x) => x.grant);
    return (
      grants.length > 0 &&
      grants.every((gr) => features.get(gr.feature)?.kind === 'access' && covered.has(gr.feature))
    );
  });
}

/**
 * Checks a catalogue for mistakes before it is stored: keys well formed and unique, every grant
 * names a known feature, components exist and are bundles or add-ons, no cycles, plans cover a
 * mode, every product has a positive price for each interval at most once.
 */
export function validateCatalog(
  features: readonly CatalogFeature[],
  products: readonly CatalogProduct[],
): string[] {
  const problems: string[] = [];
  const featureKeys = new Set<string>();
  for (const feat of features) {
    if (!FEATURE_KEY_PATTERN.test(feat.key)) problems.push(`Bad feature key ${feat.key}`);
    if (featureKeys.has(feat.key)) problems.push(`Duplicate feature ${feat.key}`);
    featureKeys.add(feat.key);
  }
  const byKey = new Map(products.map((x) => [x.key, x]));
  if (byKey.size !== products.length) problems.push('Duplicate product key');
  for (const product of products) {
    if (!PRODUCT_KEY_PATTERN.test(product.key)) problems.push(`Bad product key ${product.key}`);
    for (const grant of product.grants) {
      if (!featureKeys.has(grant.feature)) {
        problems.push(`${product.key} grants unknown feature ${grant.feature}`);
      }
      if (grant.limit !== null && (!Number.isSafeInteger(grant.limit) || grant.limit < 0)) {
        problems.push(`${product.key} has a bad limit on ${grant.feature}`);
      }
    }
    if (product.components.length > 0 && product.kind !== 'bundle') {
      problems.push(`${product.key} has components but is not a bundle`);
    }
    for (const c of product.components) {
      const component = byKey.get(c);
      if (!component) problems.push(`${product.key} contains unknown ${c}`);
      else if (component.kind !== 'bundle' && component.kind !== 'addon') {
        problems.push(`${product.key} may only contain bundles or add-ons, not ${c}`);
      }
    }
    if (product.kind === 'plan' && product.audience === 'business' && product.modes.length === 0) {
      problems.push(`${product.key} is a plan that covers no mode`);
    }
    const intervals = new Set<string>();
    for (const price of product.prices) {
      if (intervals.has(price.interval)) problems.push(`${product.key} repeats ${price.interval}`);
      intervals.add(price.interval);
      if (!Number.isSafeInteger(price.amountFils) || price.amountFils <= 0) {
        problems.push(`${product.key} has a bad ${price.interval} price`);
      }
    }
    if (product.prices.length === 0) problems.push(`${product.key} has no price`);
  }
  for (const product of products) {
    try {
      expandGrants(byKey, product.key);
    } catch (err) {
      problems.push((err as Error).message);
    }
  }
  return problems;
}
