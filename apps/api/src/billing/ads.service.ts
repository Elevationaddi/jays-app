import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  AdBookingView,
  BookAdInput,
  BusinessAdsView,
  SponsoredItem,
  SponsoredQuery,
} from '@jays/contracts';
import type { AdBanner, Db } from '@jays/db';
import {
  AD_BOOKING_HORIZON_DAYS,
  adPeriod,
  adPhase,
  isCalendarDate,
  isNewBusiness,
  plusDays,
  postings,
  SUBSCRIPTION_CUTOVER_APPROVED,
  uaeMidnight,
  uaeToday,
} from '@jays/domain';
import { sql } from 'kysely';
import { LIMITS } from '../auth/policy.js';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import { RATE_LIMITER, type RateLimiter } from '../common/rate-limit.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';
import { post } from '../finance/ledger.js';
import {
  type Conn,
  lockSubscription,
  nextNumber,
  openSubscription,
  SYSTEM,
  type Trx,
  vatFor,
  voidInvoice,
} from './subscription-lifecycle.js';
import { hasAdReviewColumns } from './ad-schema.js';

type AdReviewStatus = 'not_required' | 'awaiting' | 'approved' | 'rejected';
import { SubscriptionsService } from './subscriptions.service.js';

type Localized = { en: string; ar: string };
type PlacementKey = AdBookingView['placement'];
type Blocker = BusinessAdsView['placements'][number]['blockers'][number];

const conflict = (code: string, message: string) =>
  new ApiError(HttpStatus.CONFLICT, code, message);
const invalid = (code: string, message: string) =>
  new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, code, message);
const notFound = () =>
  new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The placement booking was not found.');

/** How many sponsored items each customer surface shows at most. */
const SURFACE_LIMIT = { home: 6, category: 3, search: 3, recommendations: 4 } as const;

interface PlacementRow {
  key: PlacementKey;
  product_key: string;
  unit: 'week' | 'month';
  target: 'business' | 'product' | 'service' | 'listing';
  scope: 'none' | 'category' | 'emirate';
  capacity: number;
  max_units: number;
  status: string;
  modes: string[];
  name: Localized;
  price_id: string | null;
  unit_fils: number | null;
  from_price: boolean | null;
}

/**
 * Paid placements and sponsored listings (ADR-0049 section 5, M-18; C5b). A business on an
 * active plan books a placement for whole weeks or months and pays one invoice up front through
 * the simulated payment system (production refuses until the cutover). The money waits in
 * deferred revenue until the placement starts. Customers always see "Sponsored" on a paid slot;
 * organic ranking, editorial picks, ratings and reviews are never changed by payment.
 */
@Injectable()
export class AdsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(SubscriptionsService) private readonly subs: SubscriptionsService,
  ) {}

  private available() {
    return this.env.APP_ENV !== 'production' || SUBSCRIPTION_CUTOVER_APPROVED;
  }

  private mediaUrl(id: string | null | undefined) {
    return id ? `${this.env.API_PUBLIC_URL.replace(/\/$/, '')}/media/${id}` : null;
  }

  // Catalogue ---------------------------------------------------------------------------------

  /** The placements with their product, name and the price in force at `at`. */
  private async placements(conn: Conn, at: Date, key?: PlacementKey): Promise<PlacementRow[]> {
    let q = conn
      .selectFrom('ad_placements as ap')
      .innerJoin('billing_products as bp', 'bp.key', 'ap.product_key')
      .select([
        'ap.key',
        'ap.product_key',
        'ap.unit',
        'ap.target',
        'ap.scope',
        'ap.capacity',
        'ap.max_units',
        'bp.status',
        'bp.modes',
        'bp.name_en',
        'bp.name_ar',
        (eb) =>
          eb
            .selectFrom('billing_prices as pr')
            .select(
              sql<string>`json_build_object('id', pr.id, 'amount', pr.amount_fils, 'from', pr.from_price)::text`.as(
                'p',
              ),
            )
            .whereRef('pr.product_key', '=', 'ap.product_key')
            .whereRef('pr.billing_interval', '=', 'ap.unit')
            .where('pr.effective_at', '<=', at)
            .orderBy('pr.effective_at', 'desc')
            .limit(1)
            .as('price'),
      ])
      .orderBy('bp.sort_order');
    if (key) q = q.where('ap.key', '=', key);
    const rows = await q.execute();
    return rows.map((r) => {
      const price = r.price
        ? (JSON.parse(r.price) as { id: string; amount: number; from: boolean })
        : null;
      return {
        key: r.key,
        product_key: r.product_key,
        unit: r.unit,
        target: r.target,
        scope: r.scope,
        capacity: r.capacity,
        max_units: r.max_units,
        status: r.status,
        modes: r.modes,
        name: { en: r.name_en, ar: r.name_ar },
        price_id: price?.id ?? null,
        unit_fils: price?.amount ?? null,
        from_price: price?.from ?? null,
      };
    });
  }

  private onSale(p: PlacementRow) {
    return p.status === 'live' && p.unit_fils !== null && p.from_price === false;
  }

  /** What the business has that a placement could promote, and whether it is new. */
  private async businessFacts(conn: Conn, businessId: string) {
    const [business, modes, products, services] = await Promise.all([
      conn
        .selectFrom('businesses')
        .select(['id', 'status', 'reviewed_at', 'address_emirate_code'])
        .where('id', '=', businessId)
        .executeTakeFirst(),
      conn
        .selectFrom('business_modes')
        .select('mode')
        .where('business_id', '=', businessId)
        .where('status', '=', 'active')
        .execute(),
      conn
        .selectFrom('products')
        .select(['id', sql<Localized>`coalesce(live_title, title)`.as('title')])
        .where('business_id', '=', businessId)
        .where('status', '=', 'active')
        .orderBy('published_at', 'desc')
        .limit(200)
        .execute(),
      conn
        .selectFrom('services')
        .select(['id', 'title'])
        .where('business_id', '=', businessId)
        .where('status', '=', 'active')
        .orderBy('created_at', 'desc')
        .limit(200)
        .execute(),
    ]);
    if (!business) throw notFound();
    return {
      business,
      modes: new Set(modes.map((m) => m.mode)),
      products: products.map((p) => ({ id: p.id, title: p.title })),
      services: services.map((s) => ({ id: s.id, title: s.title })),
    };
  }

  private blockers(
    p: PlacementRow,
    facts: Awaited<ReturnType<AdsService['businessFacts']>>,
    startsAt: Date,
  ): Blocker[] {
    const out: Blocker[] = [];
    if (!this.onSale(p)) out.push('not_on_sale');
    const needs =
      p.target === 'product'
        ? ['shop']
        : p.target === 'service'
          ? ['services']
          : p.modes.length > 0
            ? p.modes
            : ['shop', 'services'];
    if (!needs.some((m) => facts.modes.has(m as 'shop' | 'services'))) out.push('mode_not_active');
    if (p.key === 'new_business' && !isNewBusiness(facts.business.reviewed_at, startsAt)) {
      out.push('not_new_business');
    }
    if (p.target === 'product' && facts.products.length === 0) out.push('no_listings');
    if (p.target === 'service' && facts.services.length === 0) out.push('no_listings');
    if (
      p.target === 'listing' &&
      (facts.modes.has('shop') ? facts.products.length : 0) +
        (facts.modes.has('services') ? facts.services.length : 0) ===
        0
    ) {
      out.push('no_listings');
    }
    return out;
  }

  // Business views ----------------------------------------------------------------------------

  private async bookingViews(
    conn: Conn,
    where: { businessId?: string; limit?: number },
  ): Promise<(AdBookingView & { businessId: string })[]> {
    const now = this.clock.now();
    const reviewCols = await hasAdReviewColumns(conn);
    let q = conn
      .selectFrom('ad_bookings as ab')
      .innerJoin('billing_invoices as i', 'i.id', 'ab.invoice_id')
      .innerJoin('ad_placements as apl', 'apl.key', 'ab.placement')
      .innerJoin('billing_products as bp', 'bp.key', 'apl.product_key')
      .innerJoin('businesses as b', 'b.id', 'ab.business_id')
      .leftJoin('products as p', 'p.id', 'ab.product_id')
      .leftJoin('services as s', 's.id', 'ab.service_id')
      .leftJoin('categories as c', 'c.id', 'ab.category_id')
      .select([
        'ab.id',
        'ab.business_id',
        'ab.placement',
        'ab.product_id',
        'ab.service_id',
        'ab.category_id',
        'ab.emirate_code',
        'ab.starts_at',
        'ab.ends_at',
        'ab.units',
        'ab.amount_fils',
        'ab.status',
        reviewCols
          ? sql<AdBanner | null>`ab.banner`.as('banner')
          : sql<AdBanner | null>`NULL::jsonb`.as('banner'),
        reviewCols
          ? sql<AdReviewStatus>`ab.review_status`.as('review_status')
          : sql<AdReviewStatus>`'not_required'`.as('review_status'),
        reviewCols
          ? sql<string | null>`ab.review_reason`.as('review_reason')
          : sql<string | null>`NULL::text`.as('review_reason'),
        'ab.invoice_id',
        'i.number',
        'i.total_fils',
        'bp.name_en',
        'bp.name_ar',
        'b.display_name',
        sql<Localized | null>`coalesce(p.live_title, p.title)`.as('product_title'),
        's.title as service_title',
        'c.name as category_name',
        (eb) =>
          eb
            .selectFrom('ad_daily_stats as st')
            .select(sql<number>`coalesce(sum(st.impressions), 0)::int`.as('n'))
            .whereRef('st.booking_id', '=', 'ab.id')
            .as('impressions'),
        (eb) =>
          eb
            .selectFrom('ad_daily_stats as st')
            .select(sql<number>`coalesce(sum(st.clicks), 0)::int`.as('n'))
            .whereRef('st.booking_id', '=', 'ab.id')
            .as('clicks'),
      ])
      .orderBy('ab.starts_at', 'desc')
      .orderBy('ab.created_at', 'desc')
      .limit(where.limit ?? 200);
    if (where.businessId) q = q.where('ab.business_id', '=', where.businessId);
    const rows = await q.execute();
    return rows.map((r) => ({
      id: r.id,
      businessId: r.business_id,
      placement: r.placement,
      placementName: { en: r.name_en, ar: r.name_ar },
      targetTitle: r.product_title ?? r.service_title ?? r.display_name,
      productId: r.product_id,
      serviceId: r.service_id,
      categoryId: r.category_id,
      categoryName: r.category_name,
      emirateCode: r.emirate_code,
      startsAt: r.starts_at.toISOString(),
      endsAt: r.ends_at.toISOString(),
      units: r.units,
      amountFils: r.amount_fils,
      status: r.status,
      phase: adPhase(r.status, r.starts_at, r.ends_at, now),
      banner: r.banner,
      reviewStatus: r.review_status,
      reviewReason: r.review_reason,
      invoiceId: r.invoice_id,
      invoiceNumber: r.number,
      totalFils: r.total_fils,
      impressions: r.impressions ?? 0,
      clicks: r.clicks ?? 0,
    }));
  }

  async businessAds(businessId: string): Promise<BusinessAdsView> {
    const now = this.clock.now();
    const [sub, facts, placements, bookings, categories, emirates] = await Promise.all([
      openSubscription(this.db, businessId),
      this.businessFacts(this.db, businessId),
      this.placements(this.db, now),
      this.bookingViews(this.db, { businessId }),
      this.db
        .selectFrom('categories')
        .select(['id', 'name', 'mode'])
        .where('parent_id', 'is', null)
        .where('status', '=', 'active')
        .where('enabled', '=', true)
        .orderBy('mode')
        .orderBy('sort_order')
        .execute(),
      this.db
        .selectFrom('emirates')
        .select(['code', 'name'])
        .where('enabled', '=', true)
        .orderBy('sort_order')
        .execute(),
    ]);
    const today = uaeMidnight(uaeToday(now));
    return {
      available: this.available() && sub?.status === 'active',
      placements: placements.map((p) => ({
        key: p.key,
        productKey: p.product_key,
        name: p.name,
        unit: p.unit,
        target: p.target,
        scope: p.scope,
        unitFils: p.unit_fils ?? 0,
        capacity: p.capacity,
        maxUnits: p.max_units,
        blockers: this.blockers(p, facts, today),
      })),
      bookings: bookings.map(({ businessId: _b, ...rest }) => rest),
      products: facts.products,
      services: facts.services,
      categories: categories.filter((c) => facts.modes.has(c.mode)),
      emirates,
    };
  }

  // Booking -----------------------------------------------------------------------------------

  /**
   * Books a placement and issues its invoice. The placement row is locked while capacity is
   * counted, so two businesses can never take the last slot together. The slot is held while
   * the invoice is open; an unpaid booking is canceled when its start day passes.
   */
  async book(userId: string, businessId: string, input: BookAdInput, meta: RequestMeta) {
    if (!this.available()) {
      throw conflict(
        'CUTOVER_NOT_APPROVED',
        'Paid placements are not available in production until the founder approves the switch from commission.',
      );
    }
    const now = this.clock.now();
    const today = uaeToday(now);
    if (!isCalendarDate(input.startDate) || input.startDate < today) {
      throw invalid('START_DATE_INVALID', 'Choose a start date from today onwards.');
    }
    if (uaeMidnight(input.startDate).getTime() > plusDays(now, AD_BOOKING_HORIZON_DAYS).getTime()) {
      throw invalid(
        'START_DATE_INVALID',
        `A placement can start at most ${AD_BOOKING_HORIZON_DAYS} days ahead.`,
      );
    }

    const result = await this.db.transaction().execute(async (trx) => {
      const open = await openSubscription(trx, businessId);
      if (!open)
        throw conflict('SUBSCRIPTION_NOT_ACTIVE', 'Choose a plan before booking placements.');
      const sub = await lockSubscription(trx, open.id);
      if (sub.status !== 'active') {
        throw conflict('SUBSCRIPTION_NOT_ACTIVE', 'Your plan must be active to book placements.');
      }
      // Serialises bookings of this placement: capacity is counted under the lock.
      await trx
        .selectFrom('ad_placements')
        .select('key')
        .where('key', '=', input.placement)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const [placement] = await this.placements(trx, now, input.placement);
      if (!placement) throw invalid('PLACEMENT_NOT_AVAILABLE', 'This placement is not offered.');
      const { startsAt, endsAt } = adPeriod(input.startDate, placement.unit, input.units);
      const facts = await this.businessFacts(trx, businessId);
      const blockers = this.blockers(placement, facts, startsAt);
      if (blockers.includes('not_on_sale')) {
        throw invalid('PLACEMENT_NOT_AVAILABLE', 'This placement is not on sale.');
      }
      if (blockers.length > 0) {
        throw invalid(
          'PLACEMENT_NOT_ELIGIBLE',
          `This business cannot book it: ${blockers.join(', ')}.`,
        );
      }
      if (input.units > placement.max_units) {
        throw invalid('TOO_MANY_UNITS', `Book at most ${placement.max_units} at a time.`);
      }
      await this.assertTarget(trx, businessId, placement, input, facts.modes);
      const isBanner = placement.key === 'home_banner';
      if (isBanner && !input.banner) {
        throw invalid('BANNER_REQUIRED', 'Write the banner headline and text in both languages.');
      }
      if (!isBanner && input.banner) {
        throw invalid('INVALID_TARGET', 'Only the homepage banner takes banner text.');
      }

      const overlapping = trx
        .selectFrom('ad_bookings')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('placement', '=', placement.key)
        .where('status', '!=', 'canceled')
        .where('starts_at', '<', endsAt)
        .where('ends_at', '>', startsAt);
      const scoped =
        placement.scope === 'category'
          ? overlapping.where('category_id', '=', input.categoryId!)
          : placement.scope === 'emirate'
            ? overlapping.where('emirate_code', '=', input.emirateCode!)
            : overlapping;
      const taken = await scoped.executeTakeFirstOrThrow();
      if (taken.n >= placement.capacity) {
        throw conflict('PLACEMENT_FULL', 'Every slot is taken for those dates. Try other dates.');
      }
      const mine = await scoped
        .where('business_id', '=', businessId)
        .where((eb) =>
          eb.and([
            input.productId ? eb('product_id', '=', input.productId) : eb('product_id', 'is', null),
            input.serviceId ? eb('service_id', '=', input.serviceId) : eb('service_id', 'is', null),
          ]),
        )
        .executeTakeFirstOrThrow();
      if (mine.n > 0) {
        throw conflict(
          'ALREADY_BOOKED',
          'You already have this placement for some of those dates.',
        );
      }

      const amount = placement.unit_fils! * input.units;
      const { vatBps, vatFils } = await vatFor(trx, amount, now);
      const unitEn = placement.unit === 'week' ? 'week' : 'month';
      const unitAr = placement.unit === 'week' ? 'أسبوع' : 'شهر';
      const invoice = await trx
        .insertInto('billing_invoices')
        .values({
          number: await nextNumber(trx, 'JSI', now),
          business_id: businessId,
          subscription_id: sub.id,
          kind: 'ad',
          plan_key: sub.plan_key,
          billing_interval: 'month',
          price_id: placement.price_id,
          period_start: startsAt,
          period_end: endsAt,
          subtotal_fils: amount,
          net_fils: amount,
          vat_bps: vatBps,
          vat_fils: vatFils,
          total_fils: amount + vatFils,
          // Pay before it starts; a placement starting today gets a day.
          due_at: new Date(Math.max(startsAt.getTime(), plusDays(now, 1).getTime())),
          issued_at: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('billing_invoice_lines')
        .values({
          invoice_id: invoice.id,
          line_no: 1,
          kind: 'ad',
          product_key: placement.product_key,
          description_en: `${placement.name.en}, ${input.units} ${unitEn}${input.units > 1 ? 's' : ''} from ${input.startDate}`,
          description_ar: `${placement.name.ar}، ${input.units} ${unitAr} من ${input.startDate}`,
          quantity: input.units,
          amount_fils: amount,
        })
        .execute();
      const booking = await trx
        .insertInto('ad_bookings')
        .values({
          business_id: businessId,
          subscription_id: sub.id,
          placement: placement.key,
          product_id: input.productId ?? null,
          service_id: input.serviceId ?? null,
          category_id: input.categoryId ?? null,
          emirate_code: input.emirateCode ?? null,
          starts_at: startsAt,
          ends_at: endsAt,
          units: input.units,
          unit_price_fils: placement.unit_fils!,
          amount_fils: amount,
          invoice_id: invoice.id,
          status: 'pending',
          created_by: userId,
          // A banner's words are reviewed before its invoice can be paid. Without migration 0040
          // there is no banner placement, so the columns are simply left out.
          ...(isBanner
            ? { banner: JSON.stringify(input.banner), review_status: 'awaiting' as const }
            : {}),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'ad.booked',
        targetType: 'ad_booking',
        targetId: booking.id,
        businessId,
        diff: { placement: placement.key, startDate: input.startDate, units: input.units, amount },
        requestId: meta.requestId,
      });
      return { bookingId: booking.id, invoiceId: invoice.id, awaitingReview: isBanner };
    });

    const payment = result.awaitingReview
      ? null
      : await this.subs.payInvoice(businessId, result.invoiceId);
    const views = await this.bookingViews(this.db, { businessId });
    const view = views.find((b) => b.id === result.bookingId)!;
    const { businessId: _b, ...booking } = view;
    return { booking, payment };
  }

  private async assertTarget(
    trx: Trx,
    businessId: string,
    p: PlacementRow,
    input: BookAdInput,
    modes: Set<string>,
  ) {
    const bad = (message: string) => invalid('INVALID_TARGET', message);
    if (p.target === 'product') {
      if (!input.productId || input.serviceId) throw bad('Choose one of your products.');
      const ok = await trx
        .selectFrom('products')
        .select('id')
        .where('id', '=', input.productId)
        .where('business_id', '=', businessId)
        .where('status', '=', 'active')
        .executeTakeFirst();
      if (!ok) throw bad('That product is not live in your shop.');
    } else if (p.target === 'service') {
      if (!input.serviceId || input.productId) throw bad('Choose one of your services.');
      const ok = await trx
        .selectFrom('services')
        .select('id')
        .where('id', '=', input.serviceId)
        .where('business_id', '=', businessId)
        .where('status', '=', 'active')
        .executeTakeFirst();
      if (!ok) throw bad('That service is not live.');
    } else if (p.target === 'listing') {
      if (!!input.productId === !!input.serviceId) {
        throw bad('Choose one of your products or one of your services.');
      }
      const ok = input.productId
        ? modes.has('shop') &&
          (await trx
            .selectFrom('products')
            .select('id')
            .where('id', '=', input.productId)
            .where('business_id', '=', businessId)
            .where('status', '=', 'active')
            .executeTakeFirst())
        : modes.has('services') &&
          (await trx
            .selectFrom('services')
            .select('id')
            .where('id', '=', input.serviceId!)
            .where('business_id', '=', businessId)
            .where('status', '=', 'active')
            .executeTakeFirst());
      if (!ok) throw bad('That listing is not live.');
    } else if (input.productId || input.serviceId) {
      throw bad('This placement promotes your business, not one listing.');
    }
    if (p.scope === 'category') {
      if (!input.categoryId) throw bad('Choose a category.');
      const cat = await trx
        .selectFrom('categories')
        .select(['mode'])
        .where('id', '=', input.categoryId)
        .where('parent_id', 'is', null)
        .where('status', '=', 'active')
        .where('enabled', '=', true)
        .executeTakeFirst();
      if (!cat || !modes.has(cat.mode)) throw bad('Choose a main category you sell in.');
    } else if (input.categoryId) {
      throw bad('This placement is not for a category.');
    }
    if (p.scope === 'emirate') {
      if (!input.emirateCode) throw bad('Choose an emirate.');
      const em = await trx
        .selectFrom('emirates')
        .select('code')
        .where('code', '=', input.emirateCode)
        .where('enabled', '=', true)
        .executeTakeFirst();
      if (!em) throw bad('That emirate is not open.');
    } else if (input.emirateCode) {
      throw bad('This placement is not for an area.');
    }
  }

  /** Cancels a booking that is not paid yet; its invoice is voided. Paid ones cannot be. */
  async cancelUnpaid(userId: string, businessId: string, bookingId: string, meta: RequestMeta) {
    await this.db.transaction().execute(async (trx) => {
      const booking = await trx
        .selectFrom('ad_bookings')
        .select(['id', 'status', 'invoice_id'])
        .where('id', '=', bookingId)
        .where('business_id', '=', businessId)
        .executeTakeFirst();
      if (!booking) throw notFound();
      if (booking.status !== 'pending') {
        throw conflict(
          'AD_NOT_CANCELABLE',
          'Only an unpaid placement can be canceled. Paid placements are not refunded yet.',
        );
      }
      const inv = await trx
        .selectFrom('billing_invoices')
        .select(['id', 'subscription_id', 'status', 'kind'])
        .where('id', '=', booking.invoice_id)
        .executeTakeFirstOrThrow();
      await voidInvoice(
        trx,
        inv,
        'Placement canceled before payment',
        { type: 'business_user', id: userId },
        this.clock.now(),
      );
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'ad.canceled',
        targetType: 'ad_booking',
        targetId: bookingId,
        businessId,
        requestId: meta.requestId,
      });
    });
    return this.businessAds(businessId);
  }

  // Scheduler ---------------------------------------------------------------------------------

  /**
   * Cancels bookings not paid by their due time, and moves each placement's prepayment from
   * deferred revenue to advertising revenue when it starts. Safe to run any number of times.
   */
  async runSchedule(now = this.clock.now()) {
    const counts = { expired: 0, released: 0 };
    const unpaid = await this.db
      .selectFrom('billing_invoices')
      .select(['id', 'subscription_id', 'status', 'kind'])
      .where('kind', '=', 'ad')
      .where('status', '=', 'open')
      .where('due_at', '<=', now)
      .execute();
    for (const inv of unpaid) {
      await this.db.transaction().execute(async (trx) => {
        const fresh = await trx
          .selectFrom('billing_invoices')
          .select(['id', 'subscription_id', 'status', 'kind'])
          .where('id', '=', inv.id)
          .forUpdate()
          .executeTakeFirstOrThrow();
        await voidInvoice(trx, fresh, 'Placement not paid before it started', SYSTEM, now);
      });
      counts.expired += 1;
    }
    const starting = await this.db
      .selectFrom('ad_bookings')
      .select('id')
      .where('status', '=', 'booked')
      .where('released_at', 'is', null)
      .where('starts_at', '<=', now)
      .execute();
    for (const { id } of starting) {
      const done = await this.db.transaction().execute(async (trx) => {
        const b = await trx
          .selectFrom('ad_bookings as ab')
          .innerJoin('billing_invoices as i', 'i.id', 'ab.invoice_id')
          .select(['ab.id', 'ab.business_id', 'ab.released_at', 'i.net_fils', 'i.number'])
          .where('ab.id', '=', id)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (b.released_at) return false;
        await post(
          trx,
          {
            kind: 'ad_release',
            sourceType: 'ad_booking',
            sourceId: b.id,
            businessId: b.business_id,
            occurredAt: now,
            memo: `${b.number}: placement started`,
          },
          postings.adRelease(b.net_fils),
        );
        await trx
          .updateTable('ad_bookings')
          .set({ released_at: now })
          .where('id', '=', b.id)
          .execute();
        return true;
      });
      if (done) counts.released += 1;
    }
    return counts;
  }

  // Customers ---------------------------------------------------------------------------------

  /**
   * The sponsored items for one surface, running now, from businesses customers can see. The
   * order rotates every hour so every booked slot gets its turn; it never moves organic results.
   */
  async sponsored(query: SponsoredQuery): Promise<{ items: SponsoredItem[] }> {
    const now = this.clock.now();
    const keys: PlacementKey[] =
      query.surface === 'home'
        ? [
            'home_banner',
            'home_spotlight',
            'new_business',
            query.mode === 'shop' ? 'featured_product' : 'featured_service',
            ...(query.emirate ? (['local_area'] as const) : []),
          ]
        : query.surface === 'recommendations'
          ? ['sponsored_recommendations']
          : query.surface === 'category'
            ? query.categoryId
              ? ['category_spotlight']
              : []
            : query.q
              ? ['sponsored_search']
              : [];
    if (keys.length === 0) return { items: [] };
    const reviewCols = await hasAdReviewColumns(this.db);

    let q = this.db
      .selectFrom('ad_bookings as ab')
      .innerJoin('businesses as b', 'b.id', 'ab.business_id')
      .innerJoin('storefronts as sf', 'sf.business_id', 'b.id')
      .innerJoin('business_subscriptions as bs', 'bs.id', 'ab.subscription_id')
      .leftJoin('products as p', 'p.id', 'ab.product_id')
      .leftJoin('services as s', 's.id', 'ab.service_id')
      .select([
        'ab.id',
        'ab.placement',
        'ab.business_id',
        'ab.product_id',
        'ab.service_id',
        reviewCols
          ? sql<AdBanner | null>`ab.banner`.as('banner')
          : sql<AdBanner | null>`NULL::jsonb`.as('banner'),
        'b.display_name',
        'sf.live_name',
        'p.live_title',
        'p.live_media_ids',
        's.title as service_title',
        's.price_fils as service_price',
        (eb) =>
          eb
            .selectFrom('variants as v')
            .select(sql<number>`min(v.price_fils)::int`.as('m'))
            .whereRef('v.product_id', '=', 'p.id')
            .where('v.status', '=', 'active')
            .as('product_price'),
      ])
      .where('ab.placement', 'in', keys)
      .where('ab.status', '=', 'booked')
      .where('ab.starts_at', '<=', now)
      .where('ab.ends_at', '>', now)
      .where('bs.status', '=', 'active')
      .where('b.status', '=', 'approved')
      .where('sf.published_at', 'is not', null)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('business_modes as bm')
            .select('bm.id')
            .whereRef('bm.business_id', '=', 'b.id')
            .where('bm.mode', '=', query.mode)
            .where('bm.status', '=', 'active'),
        ),
      )
      // A promoted listing must itself be visible; a business slot needs no listing.
      .where((eb) =>
        eb.or([
          eb.and([eb('ab.product_id', 'is', null), eb('ab.service_id', 'is', null)]),
          eb.and([
            eb('p.status', '=', 'active'),
            sql<boolean>`category_is_live(p.live_category_id)`,
          ]),
          eb.and([eb('s.status', '=', 'active'), sql<boolean>`category_is_live(s.category_id)`]),
        ]),
      );
    if (query.emirate) {
      q = q.where((eb) =>
        eb.or([eb('ab.placement', '!=', 'local_area'), eb('ab.emirate_code', '=', query.emirate!)]),
      );
    }
    if (query.surface === 'recommendations') {
      // Only listings of the mode being browsed, and never the viewed business's own.
      q = q.where(query.mode === 'shop' ? 'ab.product_id' : 'ab.service_id', 'is not', null);
      if (query.excludeBusinessId) q = q.where('ab.business_id', '!=', query.excludeBusinessId);
    }
    if (query.surface === 'category') {
      // The spotlight is booked on a main category and shows on it and every sub-category.
      q = q.where(
        'ab.category_id',
        '=',
        sql<string>`(WITH RECURSIVE up AS (
          SELECT id, parent_id FROM categories WHERE id = ${query.categoryId!}
          UNION ALL SELECT c.id, c.parent_id FROM categories c JOIN up ON c.id = up.parent_id
        ) SELECT id FROM up WHERE parent_id IS NULL)`,
      );
    }
    if (query.surface === 'search') {
      const like = `%${query.q!.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      q = q.where((eb) =>
        eb.or([
          sql<boolean>`(b.display_name->>'en' ILIKE ${like} OR b.display_name->>'ar' ILIKE ${like})`,
          sql<boolean>`(sf.live_name->>'en' ILIKE ${like} OR sf.live_name->>'ar' ILIKE ${like})`,
          eb.exists(
            eb
              .selectFrom('products as sp')
              .select('sp.id')
              .whereRef('sp.business_id', '=', 'b.id')
              .where('sp.status', '=', 'active')
              .where(
                sql<boolean>`(sp.live_title->>'en' ILIKE ${like} OR sp.live_title->>'ar' ILIKE ${like})`,
              ),
          ),
          eb.exists(
            eb
              .selectFrom('services as ss')
              .select('ss.id')
              .whereRef('ss.business_id', '=', 'b.id')
              .where('ss.status', '=', 'active')
              .where(
                sql<boolean>`(ss.title->>'en' ILIKE ${like} OR ss.title->>'ar' ILIKE ${like})`,
              ),
          ),
        ]),
      );
    }
    const hour = Math.floor(now.getTime() / 3_600_000);
    const rows = await q
      // The one homepage banner always leads; the rest rotate hourly.
      .orderBy(sql`(ab.placement = 'home_banner')`, 'desc')
      .orderBy(sql`md5(ab.id::text || ${String(hour)})`)
      .limit(SURFACE_LIMIT[query.surface])
      .execute();
    return {
      items: rows.map((r) => {
        const businessName = r.live_name ?? r.display_name;
        const kind = r.product_id ? 'product' : r.service_id ? 'service' : 'business';
        return {
          bookingId: r.id,
          placement: r.placement,
          sponsored: true as const,
          kind,
          businessId: r.business_id,
          businessName,
          productId: r.product_id,
          serviceId: r.service_id,
          title:
            kind === 'product'
              ? (r.live_title ?? businessName)
              : kind === 'service'
                ? (r.service_title ?? businessName)
                : businessName,
          imageUrl: kind === 'product' ? this.mediaUrl(r.live_media_ids?.[0]) : null,
          priceFils:
            kind === 'product'
              ? (r.product_price ?? null)
              : kind === 'service'
                ? (r.service_price ?? null)
                : null,
          banner: r.banner ? { headline: r.banner.headline, body: r.banner.body } : null,
        };
      }),
    };
  }

  /**
   * Counts an impression or a click on a running placement for today (UAE). Only daily totals
   * are kept, never who saw it. Over the per-address limit, events are dropped silently.
   */
  async recordEvent(bookingId: string, kind: 'impression' | 'click', meta: RequestMeta) {
    const allowed = await this.limiter.consume(LIMITS.adEventPerIp, meta.ip);
    if (!allowed.allowed) return;
    const now = this.clock.now();
    const running = await this.db
      .selectFrom('ad_bookings')
      .select('id')
      .where('id', '=', bookingId)
      .where('status', '=', 'booked')
      .where('starts_at', '<=', now)
      .where('ends_at', '>', now)
      .executeTakeFirst();
    if (!running) return;
    const day = uaeToday(now);
    await this.db
      .insertInto('ad_daily_stats')
      .values({
        booking_id: bookingId,
        day,
        impressions: kind === 'impression' ? 1 : 0,
        clicks: kind === 'click' ? 1 : 0,
      })
      .onConflict((oc) =>
        oc.columns(['booking_id', 'day']).doUpdateSet({
          impressions: sql`ad_daily_stats.impressions + excluded.impressions`,
          clicks: sql`ad_daily_stats.clicks + excluded.clicks`,
        }),
      )
      .execute();
  }

  // Admin -------------------------------------------------------------------------------------

  /**
   * Reviews the words of a Custom Homepage Banner. Approving lets the business pay its invoice;
   * rejecting voids the unpaid invoice, which cancels the booking and frees the slot.
   */
  async reviewBanner(
    adminId: string,
    bookingId: string,
    input: { decision: 'approve' | 'reject'; reason: string },
    meta: RequestMeta,
  ) {
    const now = this.clock.now();
    if (!(await hasAdReviewColumns(this.db))) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
    }
    await this.db.transaction().execute(async (trx) => {
      const b = await trx
        .selectFrom('ad_bookings')
        .select(['id', 'business_id', 'status', 'review_status', 'invoice_id'])
        .where('id', '=', bookingId)
        .forUpdate()
        .executeTakeFirst();
      if (!b) throw notFound();
      if (b.review_status !== 'awaiting' || b.status !== 'pending') {
        throw conflict('NOT_AWAITING_REVIEW', 'This booking is not waiting for review.');
      }
      await trx
        .updateTable('ad_bookings')
        .set({
          review_status: input.decision === 'approve' ? 'approved' : 'rejected',
          reviewed_by: adminId,
          reviewed_at: now,
          review_reason: input.reason,
        })
        .where('id', '=', b.id)
        .execute();
      if (input.decision === 'reject') {
        const inv = await trx
          .selectFrom('billing_invoices')
          .select(['id', 'subscription_id', 'status', 'kind'])
          .where('id', '=', b.invoice_id)
          .executeTakeFirstOrThrow();
        await voidInvoice(
          trx,
          inv,
          `Banner not approved: ${input.reason}`.slice(0, 500),
          { type: 'admin', id: adminId },
          now,
        );
      }
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: input.decision === 'approve' ? 'ad.banner_approved' : 'ad.banner_rejected',
        targetType: 'ad_booking',
        targetId: b.id,
        businessId: b.business_id,
        diff: { reason: input.reason },
        requestId: meta.requestId,
      });
    });
    return this.adminList();
  }

  async adminList() {
    const now = this.clock.now();
    const [bookings, placements] = await Promise.all([
      this.bookingViews(this.db, { limit: 500 }),
      this.placements(this.db, now),
    ]);
    const ids = [...new Set(bookings.map((b) => b.businessId))];
    const names =
      ids.length === 0
        ? []
        : await this.db
            .selectFrom('businesses')
            .select(['id', 'display_name', 'is_demo'])
            .where('id', 'in', ids)
            .execute();
    const byId = new Map(names.map((b) => [b.id, b]));
    return {
      bookings: bookings.map(({ businessId, ...b }) => {
        const biz = byId.get(businessId)!;
        return { ...b, business: { id: biz.id, name: biz.display_name, isDemo: biz.is_demo } };
      }),
      placements: placements.map((p) => ({
        key: p.key,
        productKey: p.product_key,
        name: p.name,
        unit: p.unit,
        target: p.target,
        scope: p.scope,
        unitFils: p.unit_fils ?? 0,
        capacity: p.capacity,
        maxUnits: p.max_units,
      })),
    };
  }
}
