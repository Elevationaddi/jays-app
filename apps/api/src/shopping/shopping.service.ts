import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  AdminShopperApplications,
  BusinessShopperView,
  CreateShoppingQuote,
  CreateShoppingRequest,
  ShopperProfileInput,
  ShopperRequestView,
  ShoppingQuoteView,
  ShoppingRequestView,
} from '@jays/contracts';
import type { Database, Db } from '@jays/db';
import {
  plusDays,
  SHOPPER_PLAN_KEY,
  SHOPPING_QUOTE_DEFAULT_DAYS,
  SHOPPING_REQUEST_OPEN_DAYS,
  shoppingQuote,
} from '@jays/domain';
import { type Selectable, sql, type Transaction } from 'kysely';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { setting } from '../finance/ledger.js';
import { PlatformSettingsService } from '../platform/platform-settings.service.js';

type Conn = Db | Transaction<Database>;
type Localized = { en: string; ar: string };
type RequestRow = Selectable<Database['shopping_requests']>;
type QuoteRow = Selectable<Database['shopping_quotes']>;

const err = (status: HttpStatus, code: string, message: string) =>
  new ApiError(status, code, message);
const notFound = () =>
  err(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The request or quote was not found.');

/**
 * Personal shopper and luxury gifting (ADR-0049 section 7). Customers post a request, approved
 * and subscribed shoppers in that emirate quote, and the customer accepts one quote. Paying for
 * it needs the money flow of M-13, which is not approved, so no money moves and nothing is held:
 * no wallet, escrow or stored value. The controllers refuse everything with 503 FEATURE_PAUSED
 * while the `personal_shopper` switch (and `luxury_gifting` for gifts) is off.
 */
@Injectable()
export class ShoppingService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PlatformSettingsService) private readonly settings: PlatformSettingsService,
  ) {}

  // Shared ------------------------------------------------------------------------------------

  private async names(conn: Conn, ids: string[]) {
    if (ids.length === 0) return new Map<string, Localized>();
    const rows = await conn
      .selectFrom('businesses as b')
      .leftJoin('storefronts as s', 's.business_id', 'b.id')
      .select(['b.id', 'b.display_name', 's.live_name'])
      .where('b.id', 'in', ids)
      .execute();
    return new Map(rows.map((r) => [r.id, r.live_name ?? r.display_name]));
  }

  private async quoteViews(conn: Conn, rows: QuoteRow[]): Promise<ShoppingQuoteView[]> {
    const ids = [
      ...new Set(rows.flatMap((q) => [q.shopper_business_id, q.florist_business_id ?? []]).flat()),
    ] as string[];
    const names = await this.names(conn, ids);
    const now = this.clock.now();
    return rows.map((q) => ({
      id: q.id,
      requestId: q.request_id,
      shopper: { businessId: q.shopper_business_id, name: names.get(q.shopper_business_id)! },
      florist: q.florist_business_id
        ? { businessId: q.florist_business_id, name: names.get(q.florist_business_id)! }
        : null,
      goodsFils: q.goods_fils,
      labourFils: q.labour_fils,
      arrangementFils: q.arrangement_fils,
      deliveryFils: q.delivery_fils,
      feeBps: q.fee_bps,
      feeFils: q.fee_fils,
      totalFils: q.total_fils,
      note: q.note,
      validUntil: q.valid_until.toISOString(),
      status: q.status === 'submitted' && q.valid_until <= now ? 'expired' : q.status,
      createdAt: q.created_at.toISOString(),
    }));
  }

  private requestStatus(r: RequestRow) {
    return r.status === 'open' && r.expires_at <= this.clock.now() ? 'expired' : r.status;
  }

  private requestBase(r: RequestRow) {
    return {
      id: r.id,
      kind: r.kind,
      emirateCode: r.emirate_code,
      title: r.title,
      details: r.details,
      budgetFils: r.budget_fils,
      neededBy: r.needed_by ? r.needed_by.toISOString().slice(0, 10) : null,
      giftMessage: r.gift_message,
      status: this.requestStatus(r),
      expiresAt: r.expires_at.toISOString(),
      createdAt: r.created_at.toISOString(),
    };
  }

  /** Queues an in-app notice (templates in migration 0039; recipients in NotificationsService). */
  private async notify(
    trx: Conn,
    eventType:
      | 'shopping.quote_received'
      | 'shopping.quote_accepted'
      | 'shopping.quote_declined'
      | 'shopping.request_canceled'
      | 'shopping.arrangement_confirmed',
    payload: { requestId: string; quoteId?: string },
  ) {
    await trx
      .insertInto('outbox')
      .values({ event_type: eventType, payload: JSON.stringify(payload) })
      .execute();
  }

  private async event(
    trx: Conn,
    requestId: string,
    kind: Database['shopping_events']['kind'],
    actor: { type: 'customer' | 'business_user' | 'admin' | 'system'; id: string | null },
    quoteId: string | null = null,
    note: string | null = null,
  ) {
    await trx
      .insertInto('shopping_events')
      .values({
        request_id: requestId,
        kind,
        actor_type: actor.type,
        actor_id: actor.id,
        quote_id: quoteId,
        note,
      })
      .execute();
  }

  private async assertGifting() {
    await this.settings.assertEnabled('luxury_gifting');
  }

  private async subscribed(conn: Conn, businessId: string) {
    const sub = await conn
      .selectFrom('business_subscriptions')
      .select('id')
      .where('business_id', '=', businessId)
      .where('plan_key', '=', SHOPPER_PLAN_KEY)
      .where('status', '=', 'active')
      .executeTakeFirst();
    return Boolean(sub);
  }

  // Business: applications --------------------------------------------------------------------

  async businessView(businessId: string): Promise<BusinessShopperView> {
    const [shopperEnabled, giftingEnabled, profile, partner, subscribed] = await Promise.all([
      this.settings.isEnabled('personal_shopper'),
      this.settings.isEnabled('luxury_gifting'),
      this.db
        .selectFrom('shopper_profiles')
        .selectAll()
        .where('business_id', '=', businessId)
        .executeTakeFirst(),
      this.db
        .selectFrom('gift_partners')
        .selectAll()
        .where('business_id', '=', businessId)
        .executeTakeFirst(),
      this.subscribed(this.db, businessId),
    ]);
    // Approved florists a shopper can name on a gift quote (only while gifting is on).
    const floristIds =
      giftingEnabled && profile?.status === 'approved'
        ? (
            await this.db
              .selectFrom('gift_partners')
              .select('business_id')
              .where('status', '=', 'approved')
              .where('business_id', '!=', businessId)
              .orderBy('reviewed_at', 'desc')
              .limit(50)
              .execute()
          ).map((r) => r.business_id)
        : [];
    const floristNames = await this.names(this.db, floristIds);
    // A florist gift partner sees the gift quotes that name it: what to make, for when, and what
    // it is paid. No customer identity is shown.
    const arrangementRows = partner
      ? await this.db
          .selectFrom('shopping_quotes as q')
          .innerJoin('shopping_requests as r', 'r.id', 'q.request_id')
          .select([
            'q.id',
            'q.shopper_business_id',
            'q.status',
            'q.valid_until',
            'q.arrangement_fils',
            'q.arrangement_commission_bps',
            'q.arrangement_commission_fils',
            'r.title',
            'r.details',
            'r.gift_message',
            'r.needed_by',
            'r.emirate_code',
          ])
          .where('q.florist_business_id', '=', businessId)
          .orderBy('q.created_at', 'desc')
          .limit(50)
          .execute()
      : [];
    const shopperNames = await this.names(this.db, [
      ...new Set(arrangementRows.map((a) => a.shopper_business_id)),
    ]);
    const now = this.clock.now();
    return {
      shopperEnabled,
      giftingEnabled,
      profile: profile
        ? {
            emirates: profile.emirates,
            specialties: profile.specialties,
            bio: profile.bio,
            status: profile.status,
            reviewReason: profile.review_reason,
          }
        : null,
      giftPartner: partner
        ? { note: partner.note, status: partner.status, reviewReason: partner.review_reason }
        : null,
      subscribed,
      florists: floristIds.map((id) => ({
        businessId: id,
        name: floristNames.get(id) ?? { en: '', ar: '' },
      })),
      arrangements: arrangementRows.map((a) => ({
        quoteId: a.id,
        shopper: shopperNames.get(a.shopper_business_id) ?? { en: '', ar: '' },
        status: a.status === 'submitted' && a.valid_until <= now ? 'expired' : a.status,
        title: a.title,
        details: a.details,
        giftMessage: a.gift_message,
        neededBy: a.needed_by ? a.needed_by.toISOString().slice(0, 10) : null,
        emirateCode: a.emirate_code,
        arrangementFils: a.arrangement_fils,
        commissionBps: a.arrangement_commission_bps,
        commissionFils: a.arrangement_commission_fils,
        payoutFils: a.arrangement_fils - a.arrangement_commission_fils,
      })),
    };
  }

  private async approvedBusiness(conn: Conn, businessId: string) {
    const b = await conn
      .selectFrom('businesses')
      .select('status')
      .where('id', '=', businessId)
      .executeTakeFirst();
    if (b?.status !== 'approved') {
      throw err(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'BUSINESS_NOT_APPROVED',
        'The business must be verified first.',
      );
    }
  }

  /** Applies, or applies again with changes; an admin approves. A suspension stays. */
  async saveProfile(
    userId: string,
    businessId: string,
    input: ShopperProfileInput,
    meta: RequestMeta,
  ) {
    await this.db.transaction().execute(async (trx) => {
      await this.approvedBusiness(trx, businessId);
      const emirates = await trx
        .selectFrom('emirates')
        .select('code')
        .where('code', 'in', input.emirates)
        .where('enabled', '=', true)
        .execute();
      if (emirates.length !== new Set(input.emirates).size) {
        throw err(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'EMIRATE_NOT_AVAILABLE',
          'Choose open emirates.',
        );
      }
      const current = await trx
        .selectFrom('shopper_profiles')
        .select('status')
        .where('business_id', '=', businessId)
        .forUpdate()
        .executeTakeFirst();
      if (current?.status === 'suspended') {
        throw err(HttpStatus.CONFLICT, 'SUSPENDED', 'This shopper profile is suspended.');
      }
      const values = {
        emirates: [...new Set(input.emirates)],
        specialties: input.specialties,
        bio: JSON.stringify(input.bio),
        status: 'submitted' as const,
        submitted_at: this.clock.now(),
        reviewed_at: null,
        reviewed_by: null,
        review_reason: null,
      };
      await trx
        .insertInto('shopper_profiles')
        .values({ business_id: businessId, ...values })
        .onConflict((oc) => oc.column('business_id').doUpdateSet(values))
        .execute();
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'shopper.profile_submitted',
        targetType: 'business',
        targetId: businessId,
        businessId,
        requestId: meta.requestId,
      });
    });
    return this.businessView(businessId);
  }

  async applyGiftPartner(userId: string, businessId: string, note: Localized, meta: RequestMeta) {
    await this.assertGifting();
    await this.db.transaction().execute(async (trx) => {
      await this.approvedBusiness(trx, businessId);
      const current = await trx
        .selectFrom('gift_partners')
        .select('status')
        .where('business_id', '=', businessId)
        .forUpdate()
        .executeTakeFirst();
      if (current?.status === 'suspended') {
        throw err(HttpStatus.CONFLICT, 'SUSPENDED', 'This gift partner is suspended.');
      }
      const values = {
        note: JSON.stringify(note),
        status: 'submitted' as const,
        submitted_at: this.clock.now(),
        reviewed_at: null,
        reviewed_by: null,
        review_reason: null,
      };
      await trx
        .insertInto('gift_partners')
        .values({ business_id: businessId, ...values })
        .onConflict((oc) => oc.column('business_id').doUpdateSet(values))
        .execute();
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'gift_partner.submitted',
        targetType: 'business',
        targetId: businessId,
        businessId,
        requestId: meta.requestId,
      });
    });
    return this.businessView(businessId);
  }

  // Business: requests and quotes -------------------------------------------------------------

  /** Approved profile and an active Personal Shopper subscription, checked on every action. */
  private async activeShopper(conn: Conn, businessId: string) {
    const profile = await conn
      .selectFrom('shopper_profiles')
      .selectAll()
      .where('business_id', '=', businessId)
      .executeTakeFirst();
    if (profile?.status !== 'approved') {
      throw err(
        HttpStatus.FORBIDDEN,
        'SHOPPER_NOT_APPROVED',
        'Your shopper profile is not approved.',
      );
    }
    if (!(await this.subscribed(conn, businessId))) {
      throw err(
        HttpStatus.PAYMENT_REQUIRED,
        'SHOPPER_SUBSCRIPTION_REQUIRED',
        'A Personal Shopper subscription is needed to see requests and quote.',
      );
    }
    return profile;
  }

  async shopperRequests(businessId: string): Promise<ShopperRequestView[]> {
    const profile = await this.activeShopper(this.db, businessId);
    const gifting = await this.settings.isEnabled('luxury_gifting');
    const now = this.clock.now();
    let q = this.db
      .selectFrom('shopping_requests')
      .selectAll()
      .where('status', '=', 'open')
      .where('expires_at', '>', now)
      .where('emirate_code', 'in', profile.emirates)
      .orderBy('created_at', 'desc')
      .limit(100);
    if (!gifting) q = q.where('kind', '=', 'shopping');
    const rows = await q.execute();
    const mine =
      rows.length === 0
        ? []
        : await this.db
            .selectFrom('shopping_quotes')
            .selectAll()
            .where('shopper_business_id', '=', businessId)
            .where(
              'request_id',
              'in',
              rows.map((r) => r.id),
            )
            .orderBy('created_at', 'desc')
            .execute();
    const views = await this.quoteViews(this.db, mine);
    return rows.map((r) => ({
      ...this.requestBase(r),
      // Newest first; a quote that still holds the shopper's one slot (submitted, accepted
      // or lapsed) wins over withdrawn and declined ones, so the page offers a new quote only
      // when the API would take one.
      myQuote:
        views.find(
          (v) =>
            v.requestId === r.id &&
            (v.status === 'submitted' || v.status === 'accepted' || v.status === 'expired'),
        ) ??
        views.find((v) => v.requestId === r.id) ??
        null,
    }));
  }

  async quote(
    userId: string,
    businessId: string,
    requestId: string,
    input: CreateShoppingQuote,
    meta: RequestMeta,
  ) {
    const now = this.clock.now();
    const quoteId = await this.db.transaction().execute(async (trx) => {
      const profile = await this.activeShopper(trx, businessId);
      const request = await trx
        .selectFrom('shopping_requests')
        .selectAll()
        .where('id', '=', requestId)
        .forUpdate()
        .executeTakeFirst();
      if (!request || !profile.emirates.includes(request.emirate_code)) throw notFound();
      if (this.requestStatus(request) !== 'open') {
        throw err(HttpStatus.CONFLICT, 'REQUEST_NOT_OPEN', 'This request is no longer open.');
      }
      if (request.kind === 'gift') {
        await this.assertGifting();
        if (!input.floristBusinessId || input.arrangementFils <= 0) {
          throw err(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'FLORIST_REQUIRED',
            'A gift quote needs an approved florist and the arrangement price.',
          );
        }
        if (input.floristBusinessId === businessId) {
          throw err(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'FLORIST_REQUIRED',
            'Choose another business as florist.',
          );
        }
        const florist = await trx
          .selectFrom('gift_partners')
          .select('status')
          .where('business_id', '=', input.floristBusinessId)
          .executeTakeFirst();
        if (florist?.status !== 'approved') {
          throw err(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'FLORIST_NOT_APPROVED',
            'That florist is not an approved gift partner.',
          );
        }
      } else if (input.floristBusinessId || input.arrangementFils > 0) {
        throw err(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'FLORIST_NOT_ALLOWED',
          'Only gift requests have an arrangement.',
        );
      }
      const [limit, feeBps, arrangementBps, labourBps] = await Promise.all([
        setting(trx, 'shopper_goods_limit_fils', now),
        setting(trx, 'shopper_service_fee_bps', now),
        setting(trx, 'gift_arrangement_commission_bps', now),
        setting(trx, 'shopper_labour_commission_bps', now),
      ]);
      if (input.goodsFils > limit) {
        throw err(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'GOODS_LIMIT',
          `Goods are limited to AED ${limit / 100} per request at launch.`,
        );
      }
      const amounts = shoppingQuote({
        goodsFils: input.goodsFils,
        labourFils: input.labourFils,
        arrangementFils: input.arrangementFils,
        deliveryFils: input.deliveryFils,
        feeBps,
        arrangementCommissionBps: arrangementBps,
        labourCommissionBps: labourBps,
      });
      const existing = await trx
        .selectFrom('shopping_quotes')
        .select('id')
        .where('request_id', '=', requestId)
        .where('shopper_business_id', '=', businessId)
        .where('status', '=', 'submitted')
        .executeTakeFirst();
      if (existing) {
        throw err(HttpStatus.CONFLICT, 'ALREADY_QUOTED', 'Withdraw your current quote first.');
      }
      const row = await trx
        .insertInto('shopping_quotes')
        .values({
          request_id: requestId,
          shopper_business_id: businessId,
          florist_business_id: input.floristBusinessId ?? null,
          goods_fils: input.goodsFils,
          labour_fils: input.labourFils,
          arrangement_fils: input.arrangementFils,
          delivery_fils: input.deliveryFils,
          fee_bps: feeBps,
          fee_fils: amounts.feeFils,
          arrangement_commission_bps: arrangementBps,
          arrangement_commission_fils: amounts.arrangementCommissionFils,
          labour_commission_bps: labourBps,
          labour_commission_fils: amounts.labourCommissionFils,
          total_fils: amounts.totalFils,
          note: input.note ?? null,
          valid_until: plusDays(now, input.validDays ?? SHOPPING_QUOTE_DEFAULT_DAYS),
          created_by: userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.event(trx, requestId, 'quoted', { type: 'business_user', id: userId }, row.id);
      await this.notify(trx, 'shopping.quote_received', { requestId, quoteId: row.id });
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'shopper.quoted',
        targetType: 'shopping_request',
        targetId: requestId,
        businessId,
        diff: { quoteId: row.id, totalFils: amounts.totalFils },
        requestId: meta.requestId,
      });
      return row.id;
    });
    const row = await this.db
      .selectFrom('shopping_quotes')
      .selectAll()
      .where('id', '=', quoteId)
      .executeTakeFirstOrThrow();
    return (await this.quoteViews(this.db, [row]))[0]!;
  }

  async withdraw(userId: string, businessId: string, quoteId: string) {
    await this.db.transaction().execute(async (trx) => {
      const q = await trx
        .selectFrom('shopping_quotes')
        .select(['id', 'request_id', 'status'])
        .where('id', '=', quoteId)
        .where('shopper_business_id', '=', businessId)
        .forUpdate()
        .executeTakeFirst();
      if (!q) throw notFound();
      if (q.status !== 'submitted') {
        throw err(HttpStatus.CONFLICT, 'QUOTE_NOT_OPEN', 'Only an open quote can be withdrawn.');
      }
      await trx
        .updateTable('shopping_quotes')
        .set({ status: 'withdrawn' })
        .where('id', '=', q.id)
        .execute();
      await this.event(
        trx,
        q.request_id,
        'quote_withdrawn',
        { type: 'business_user', id: userId },
        q.id,
      );
    });
  }

  // Customers ---------------------------------------------------------------------------------

  async createRequest(userId: string, input: CreateShoppingRequest): Promise<ShoppingRequestView> {
    if (input.kind === 'gift') await this.assertGifting();
    else if (input.giftMessage) {
      throw err(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'VALIDATION_FAILED',
        'Only gifts carry a message.',
      );
    }
    const now = this.clock.now();
    const id = await this.db.transaction().execute(async (trx) => {
      const em = await trx
        .selectFrom('emirates')
        .select('code')
        .where('code', '=', input.emirateCode)
        .where('enabled', '=', true)
        .executeTakeFirst();
      if (!em) {
        throw err(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'EMIRATE_NOT_AVAILABLE',
          'That emirate is not open.',
        );
      }
      const limit = await setting(trx, 'shopper_goods_limit_fils', now);
      if (input.budgetFils > limit) {
        throw err(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'GOODS_LIMIT',
          `Requests are limited to AED ${limit / 100} of goods at launch.`,
        );
      }
      const open = await trx
        .selectFrom('shopping_requests')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('user_id', '=', userId)
        .where('status', '=', 'open')
        .where('expires_at', '>', now)
        .executeTakeFirstOrThrow();
      if (open.n >= 5) {
        throw err(
          HttpStatus.CONFLICT,
          'TOO_MANY_OPEN_REQUESTS',
          'You can have 5 open requests at a time.',
        );
      }
      const row = await trx
        .insertInto('shopping_requests')
        .values({
          user_id: userId,
          kind: input.kind,
          emirate_code: input.emirateCode,
          title: input.title,
          details: input.details,
          budget_fils: input.budgetFils,
          needed_by: input.neededBy ?? null,
          gift_message: input.giftMessage ?? null,
          expires_at: plusDays(now, SHOPPING_REQUEST_OPEN_DAYS),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.event(trx, row.id, 'requested', { type: 'customer', id: userId });
      return row.id;
    });
    return this.myRequest(userId, id);
  }

  async myRequests(userId: string): Promise<ShoppingRequestView[]> {
    const rows = await this.db
      .selectFrom('shopping_requests')
      .selectAll()
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .limit(50)
      .execute();
    return this.requestViews(rows);
  }

  private async requestViews(rows: RequestRow[]): Promise<ShoppingRequestView[]> {
    const quotes =
      rows.length === 0
        ? []
        : await this.db
            .selectFrom('shopping_quotes')
            .selectAll()
            .where(
              'request_id',
              'in',
              rows.map((r) => r.id),
            )
            .where('status', '!=', 'withdrawn')
            .orderBy('total_fils')
            .execute();
    const views = await this.quoteViews(this.db, quotes);
    return rows.map((r) => ({
      ...this.requestBase(r),
      acceptedQuoteId: r.accepted_quote_id,
      quotes: views.filter((q) => q.requestId === r.id),
      payment: 'not_available' as const,
    }));
  }

  async myRequest(userId: string, id: string): Promise<ShoppingRequestView> {
    const row = await this.db
      .selectFrom('shopping_requests')
      .selectAll()
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    if (!row) throw notFound();
    return (await this.requestViews([row]))[0]!;
  }

  /**
   * Chooses a quote. The others are declined. Payment is the next step, and it is not available
   * until the M-13 money flow is approved, so nothing is charged or held.
   */
  async accept(userId: string, id: string, quoteId: string) {
    const now = this.clock.now();
    await this.db.transaction().execute(async (trx) => {
      const r = await trx
        .selectFrom('shopping_requests')
        .selectAll()
        .where('id', '=', id)
        .where('user_id', '=', userId)
        .forUpdate()
        .executeTakeFirst();
      if (!r) throw notFound();
      if (r.kind === 'gift') await this.assertGifting();
      if (this.requestStatus(r) !== 'open') {
        throw err(HttpStatus.CONFLICT, 'REQUEST_NOT_OPEN', 'This request is no longer open.');
      }
      const q = await trx
        .selectFrom('shopping_quotes')
        .selectAll()
        .where('id', '=', quoteId)
        .where('request_id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!q) throw notFound();
      if (q.status !== 'submitted' || q.valid_until <= now) {
        throw err(HttpStatus.CONFLICT, 'QUOTE_NOT_OPEN', 'This quote can no longer be accepted.');
      }
      await trx
        .updateTable('shopping_quotes')
        .set({ status: 'accepted' })
        .where('id', '=', q.id)
        .execute();
      const declined = await trx
        .updateTable('shopping_quotes')
        .set({ status: 'declined' })
        .where('request_id', '=', id)
        .where('status', '=', 'submitted')
        .returning('id')
        .execute();
      await trx
        .updateTable('shopping_requests')
        .set({ status: 'accepted', accepted_quote_id: q.id })
        .where('id', '=', id)
        .execute();
      await this.event(trx, id, 'accepted', { type: 'customer', id: userId }, q.id);
      await this.notify(trx, 'shopping.quote_accepted', { requestId: id, quoteId: q.id });
      if (q.florist_business_id) {
        await this.notify(trx, 'shopping.arrangement_confirmed', { requestId: id, quoteId: q.id });
      }
      for (const d of declined) {
        await this.event(trx, id, 'quote_declined', { type: 'system', id: null }, d.id);
        await this.notify(trx, 'shopping.quote_declined', { requestId: id, quoteId: d.id });
      }
    });
    return this.myRequest(userId, id);
  }

  async cancel(userId: string, id: string) {
    const now = this.clock.now();
    await this.db.transaction().execute(async (trx) => {
      const r = await trx
        .selectFrom('shopping_requests')
        .select(['id', 'status'])
        .where('id', '=', id)
        .where('user_id', '=', userId)
        .forUpdate()
        .executeTakeFirst();
      if (!r) throw notFound();
      if (r.status !== 'open' && r.status !== 'accepted') {
        throw err(HttpStatus.CONFLICT, 'REQUEST_NOT_OPEN', 'This request is already closed.');
      }
      await trx
        .updateTable('shopping_requests')
        .set({ status: 'canceled', canceled_at: now, accepted_quote_id: null })
        .where('id', '=', id)
        .execute();
      const released = await trx
        .updateTable('shopping_quotes')
        .set({ status: 'declined' })
        .where('request_id', '=', id)
        .where('status', 'in', ['submitted', 'accepted'])
        .returning('id')
        .execute();
      await this.event(trx, id, 'canceled', { type: 'customer', id: userId });
      for (const q of released) {
        await this.notify(trx, 'shopping.request_canceled', { requestId: id, quoteId: q.id });
      }
    });
    return this.myRequest(userId, id);
  }

  // Admin -------------------------------------------------------------------------------------

  async applications(): Promise<AdminShopperApplications> {
    const [shoppers, partners, counts, shopperEnabled, giftingEnabled] = await Promise.all([
      this.db.selectFrom('shopper_profiles').selectAll().orderBy('submitted_at', 'desc').execute(),
      this.db.selectFrom('gift_partners').selectAll().orderBy('submitted_at', 'desc').execute(),
      this.db
        .selectFrom('shopping_requests')
        .select([
          sql<number>`count(*) FILTER (WHERE status = 'open' AND expires_at > now())::int`.as(
            'open',
          ),
          sql<number>`count(*) FILTER (WHERE status = 'accepted')::int`.as('accepted'),
        ])
        .executeTakeFirstOrThrow(),
      this.settings.isEnabled('personal_shopper'),
      this.settings.isEnabled('luxury_gifting'),
    ]);
    const names = await this.names(this.db, [
      ...shoppers.map((s) => s.business_id),
      ...partners.map((p) => p.business_id),
    ]);
    return {
      shoppers: await Promise.all(
        shoppers.map(async (s) => ({
          businessId: s.business_id,
          businessName: names.get(s.business_id)!,
          emirates: s.emirates,
          specialties: s.specialties,
          bio: s.bio,
          status: s.status,
          subscribed: await this.subscribed(this.db, s.business_id),
          submittedAt: s.submitted_at.toISOString(),
          reviewReason: s.review_reason,
        })),
      ),
      giftPartners: partners.map((p) => ({
        businessId: p.business_id,
        businessName: names.get(p.business_id)!,
        note: p.note,
        status: p.status,
        submittedAt: p.submitted_at.toISOString(),
        reviewReason: p.review_reason,
      })),
      requests: { open: counts.open, accepted: counts.accepted },
      shopperEnabled,
      giftingEnabled,
    };
  }

  async decide(
    adminId: string,
    table: 'shopper_profiles' | 'gift_partners',
    businessId: string,
    input: { decision: 'approve' | 'reject' | 'suspend'; reason: string },
    meta: RequestMeta,
  ) {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom(table)
        .select('status')
        .where('business_id', '=', businessId)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      const allowed: Record<typeof input.decision, string[]> = {
        approve: ['submitted', 'suspended'],
        reject: ['submitted'],
        suspend: ['approved'],
      };
      if (!allowed[input.decision].includes(row.status)) {
        throw err(
          HttpStatus.CONFLICT,
          'INVALID_TRANSITION',
          `Cannot ${input.decision} from ${row.status}.`,
        );
      }
      const status = ({ approve: 'approved', reject: 'rejected', suspend: 'suspended' } as const)[
        input.decision
      ];
      await trx
        .updateTable(table)
        .set({
          status,
          reviewed_at: this.clock.now(),
          reviewed_by: adminId,
          review_reason: input.reason,
        })
        .where('business_id', '=', businessId)
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: table === 'shopper_profiles' ? `shopper.${status}` : `gift_partner.${status}`,
        targetType: 'business',
        targetId: businessId,
        businessId,
        reason: input.reason,
        requestId: meta.requestId,
      });
    });
    return this.applications();
  }
}
