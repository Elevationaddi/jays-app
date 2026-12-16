import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { NotificationTemplateView } from '@jays/contracts';
import type { Db } from '@jays/db';
import {
  ADMIN_ALERT_CAPABILITY,
  ADMIN_ALERT_TYPES,
  type AdminAlertType,
  type BusinessCapability,
  type MutableNotificationType,
  hasBusinessCapability,
  isAdminAlertType,
  NOTIFICATION_MAX_ATTEMPTS,
  notificationPreferenceFor,
  renderTemplate,
  retryDelayMs,
  templatePlaceholders,
} from '@jays/domain';
import { sql } from 'kysely';
import type { Notifier } from '../auth/notifier.js';
import { EmailBudgetExceededError } from '../notify/email-budget.js';
import { PUSH_SENDER, type PushSender } from '../notify/push.js';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import { afterCursor, cursorTs, decodeCursor, toPage } from '../common/pagination.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB, NOTIFIER } from '../common/tokens.js';
import { feeRules } from '../finance/ledger.js';
import { API_ENV, type ApiEnv } from '../config.js';

type Localized = { en: string; ar: string };
type Locale = 'en' | 'ar';

interface Recipient {
  userId: string;
  locale: Locale;
  email: string | null;
  /** True when the person has push on (D14); devices are looked up at send time. */
  push: boolean;
  link: string | null;
  /** In-app categories the person switched off (ADR-0043). */
  muted: readonly string[];
}

interface Prepared {
  recipients: Recipient[];
  params: Record<string, string>;
}

const NIL = '00000000-0000-0000-0000-000000000000';

/** The stored text in the asked language, if the row has translations. */
export function inLocale(value: unknown, locale: Locale | undefined): string | null {
  if (!locale || !value || typeof value !== 'object') return null;
  const text = (value as Record<string, unknown>)[locale];
  return typeof text === 'string' && text.length > 0 ? text : null;
}

/** 'ar' when the Accept-Language header prefers Arabic; otherwise 'en'. */
export function localeFromHeader(header: string | undefined): Locale {
  const first = header?.split(',')[0]?.trim().toLowerCase() ?? '';
  return first.startsWith('ar') ? 'ar' : 'en';
}
const ref = (id: string) => id.slice(0, 8).toUpperCase();
const aed = (fils: number) => `AED ${(fils / 100).toFixed(2)}`;
const dubaiTime = (d: Date, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  }).format(d);

/**
 * Notifications (docs/05-workflows.md; T12; ADR-0016). The dispatcher reads committed outbox
 * events, finds who should hear about each one, renders the newest template in the recipient's
 * language, stores an in-app notification and emails verified addresses. Each recipient gets at
 * most one in-app record and one email per event (unique keys), so a retry after a partial
 * failure only sends what is missing. Failures back off exponentially; after the last attempt
 * the event is marked failed and shows on the admin outbox health card.
 */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(PUSH_SENDER) private readonly push: PushSender | null,
  ) {}

  /**
   * Processes up to `limit` due events and returns how many were handled (sent, retried or
   * failed). `onlyIds` limits the run to some events (tests and support tooling).
   */
  async dispatch(limit = 50, onlyIds?: string[]): Promise<number> {
    let handled = 0;
    for (; handled < limit; handled += 1) {
      const now = this.clock.now();
      const row = await this.db.transaction().execute(async (trx) => {
        const r = await trx
          .selectFrom('outbox')
          .select(['id', 'event_type', 'payload', 'attempts'])
          .where((eb) =>
            eb.or([
              eb.and([eb('status', '=', 'pending'), eb('available_at', '<=', now)]),
              // A dispatcher that died mid-event leaves it processing; take it over later.
              eb.and([
                eb('status', '=', 'processing'),
                eb('updated_at', '<', sql<Date>`now() - interval '10 minutes'`),
              ]),
            ]),
          )
          .$if(!!onlyIds, (qb) => qb.where('id', 'in', onlyIds?.length ? onlyIds : [NIL]))
          .orderBy('available_at')
          .orderBy('id')
          .limit(1)
          .forUpdate()
          .skipLocked()
          .executeTakeFirst();
        if (!r) return null;
        await trx
          .updateTable('outbox')
          .set({ status: 'processing', attempts: r.attempts + 1 })
          .where('id', '=', r.id)
          .execute();
        return { ...r, attempts: r.attempts + 1 };
      });
      if (!row) break;
      try {
        await this.deliver(row.id, row.event_type, row.payload as Record<string, unknown>);
        await this.db
          .updateTable('outbox')
          .set({ status: 'sent', last_error: null })
          .where('id', '=', row.id)
          .execute();
      } catch (error) {
        if (error instanceof EmailBudgetExceededError) {
          // Over the email plan's allowance: not a failure. Keep the event for the next window;
          // what was already delivered (in-app, push, some emails) is not sent again.
          this.log.warn({ outboxId: row.id }, 'email allowance reached; retrying later');
          await this.db
            .updateTable('outbox')
            .set({
              status: 'pending',
              attempts: row.attempts - 1,
              available_at: error.retryAt,
              last_error: 'email allowance reached',
            })
            .where('id', '=', row.id)
            .execute();
          continue;
        }
        const failed = row.attempts >= NOTIFICATION_MAX_ATTEMPTS;
        this.log.warn({ err: error, outboxId: row.id, attempts: row.attempts }, 'delivery failed');
        await this.db
          .updateTable('outbox')
          .set({
            status: failed ? 'failed' : 'pending',
            available_at: new Date(now.getTime() + retryDelayMs(row.attempts)),
            last_error: String((error as Error).message ?? error).slice(0, 500),
          })
          .where('id', '=', row.id)
          .execute();
      }
    }
    return handled;
  }

  private async deliver(outboxId: string, eventType: string, payload: Record<string, unknown>) {
    await this.deliverBusinessAlerts(outboxId, eventType, payload);
    await this.deliverAdminAlert(outboxId, eventType, payload);
    const prepared = await this.prepare(eventType, payload, 'en');
    if (!prepared || prepared.recipients.length === 0) return;
    const templates = await this.latestTemplates(eventType);
    const en = templates.get('en');
    if (!en) return; // No template for this event: nothing to say.
    // Both languages are stored, so the inbox can follow the language in use (audit 15 Dec).
    const params: Record<Locale, Record<string, string>> = { en: prepared.params, ar: {} };
    const arPrepared = templates.has('ar') ? await this.prepare(eventType, payload, 'ar') : null;
    params.ar = arPrepared?.params ?? prepared.params;
    const text = {
      en: { title: renderTemplate(en.title, params.en), body: renderTemplate(en.body, params.en) },
      ar: (() => {
        const t = templates.get('ar') ?? en;
        const v = templates.has('ar') ? params.ar : params.en;
        return { title: renderTemplate(t.title, v), body: renderTemplate(t.body, v) };
      })(),
    };
    const preference = notificationPreferenceFor(eventType);
    for (const r of prepared.recipients) {
      // A muted optional category sends nothing on any channel (ADR-0043).
      if (preference && r.muted.includes(preference)) continue;
      const { title, body } = text[r.locale];
      await this.db
        .insertInto('notifications')
        .values({
          user_id: r.userId,
          outbox_id: outboxId,
          event_type: eventType,
          title,
          body,
          title_i18n: JSON.stringify({ en: text.en.title, ar: text.ar.title }),
          body_i18n: JSON.stringify({ en: text.en.body, ar: text.ar.body }),
          link: r.link,
        })
        .onConflict((oc) => oc.columns(['outbox_id', 'user_id']).doNothing())
        .execute();
      // Push before email, so a full email allowance never holds push back.
      if (r.push) await this.sendPush(outboxId, r, title, body);
      // In-app only when no email provider exists (NOTIFY_PROVIDER=none, ADR-0041).
      if (!r.email || !this.notifier.supports('email')) continue;
      const sent = await this.db
        .selectFrom('notification_deliveries')
        .select('id')
        .where('outbox_id', '=', outboxId)
        .where('user_id', '=', r.userId)
        .where('channel', '=', 'email')
        .executeTakeFirst();
      if (sent) continue;
      await this.notifier.send({
        channel: 'email',
        to: r.email,
        template: 'notification',
        locale: r.locale,
        params: { title, body },
        idempotencyKey: `notify-${outboxId}-${r.userId}-email`,
      });
      await this.db
        .insertInto('notification_deliveries')
        .values({ outbox_id: outboxId, user_id: r.userId, channel: 'email' })
        .onConflict((oc) => oc.columns(['outbox_id', 'user_id', 'channel']).doNothing())
        .execute();
    }
  }

  /**
   * Sends one push per active device, once per event and person. Tokens FCM reports as gone are
   * revoked. A provider outage throws, so the event is retried (devices sent to before the
   * outage may get the push twice; push carries no money or security action).
   */
  private async sendPush(outboxId: string, r: Recipient, title: string, body: string) {
    if (!this.push) return;
    const done = await this.db
      .selectFrom('notification_deliveries')
      .select('id')
      .where('outbox_id', '=', outboxId)
      .where('user_id', '=', r.userId)
      .where('channel', '=', 'push')
      .executeTakeFirst();
    if (done) return;
    const devices = await this.db
      .selectFrom('push_devices')
      .select(['id', 'token'])
      .where('user_id', '=', r.userId)
      .where('revoked_at', 'is', null)
      .execute();
    if (devices.length === 0) return;
    for (const d of devices) {
      const result = await this.push.send({ token: d.token, title, body, link: r.link });
      if (result === 'invalid') {
        await this.db
          .updateTable('push_devices')
          .set({ revoked_at: this.clock.now(), revoke_reason: 'invalid' })
          .where('id', '=', d.id)
          .execute();
      }
    }
    await this.db
      .insertInto('notification_deliveries')
      .values({ outbox_id: outboxId, user_id: r.userId, channel: 'push' })
      .onConflict((oc) => oc.columns(['outbox_id', 'user_id', 'channel']).doNothing())
      .execute();
  }

  /** Who hears about an event, and the values its template can use. */
  /**
   * Finds the recipients of an event and the values for its template. Values that depend on the
   * language (names, dates) are written in `forLocale`, or in the first recipient's language.
   */
  private async prepare(
    eventType: string,
    p: Record<string, unknown>,
    forLocale?: Locale,
  ): Promise<Prepared | null> {
    const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : null);
    switch (eventType) {
      case 'order.paid': {
        const order = await this.db
          .selectFrom('orders')
          .select(['id', 'user_id', 'total_fils'])
          .where('id', '=', str('orderId') ?? '')
          .executeTakeFirst();
        if (!order) return null;
        return {
          recipients: await this.users([order.user_id], `/orders/${order.id}`),
          params: { ref: ref(order.id), amount: aed(order.total_fils) },
        };
      }
      case 'order.shipped':
      case 'order.delivered':
      case 'order.canceled': {
        const mo = await this.suborder(str('merchantOrderId'));
        if (!mo) return null;
        return {
          recipients: await this.users([mo.user_id], `/orders/${mo.order_id}`),
          params: {
            ref: ref(mo.order_id),
            amount: aed(mo.total_fils),
            business: mo.business,
            carrier: mo.carrier ?? '',
            tracking: mo.tracking_number ?? '',
            reason: mo.cancel_reason ?? '',
          },
        };
      }
      case 'return.requested':
      case 'return.approved':
      case 'return.rejected':
      case 'return.refunded': {
        const rr = await this.db
          .selectFrom('return_requests')
          .select(['id', 'order_id', 'business_id', 'user_id', 'amount_fils', 'decision_reason'])
          .where('id', '=', str('returnId') ?? '')
          .executeTakeFirst();
        if (!rr) return null;
        const mo = await this.suborder(str('merchantOrderId'));
        const params = {
          ref: ref(rr.order_id),
          amount: aed(rr.amount_fils),
          business: mo?.business ?? '',
          reason: rr.decision_reason ?? '',
        };
        if (eventType === 'return.requested') {
          return {
            recipients: await this.members(
              rr.business_id,
              'returns.manage',
              `/business/${rr.business_id}/returns`,
            ),
            params,
          };
        }
        return { recipients: await this.users([rr.user_id], `/orders/${rr.order_id}`), params };
      }
      case 'booking.confirmed':
      case 'booking.canceled':
      case 'booking.rescheduled':
      case 'booking.reminder':
      case 'booking.travel_started': {
        const b = await this.db
          .selectFrom('bookings as bk')
          .innerJoin('businesses as b', 'b.id', 'bk.business_id')
          .leftJoin('storefronts as sf', 'sf.business_id', 'b.id')
          .select([
            'bk.id',
            'bk.user_id',
            'bk.start_at',
            'bk.snapshot',
            'b.display_name',
            'sf.live_name',
          ])
          .where('bk.id', '=', str('bookingId') ?? '')
          .executeTakeFirst();
        if (!b?.user_id) return null;
        const recipients = await this.users([b.user_id], `/bookings/${b.id}`);
        const name = (b.live_name ?? b.display_name) as Localized;
        return {
          recipients,
          params: {
            business: name.en,
            ref: ref(b.id),
            when: dubaiTime(b.start_at, forLocale ?? recipients[0]?.locale ?? 'en'),
            staff: (b.snapshot as { staff?: { displayName?: string } }).staff?.displayName ?? '',
          },
        };
      }
      case 'booking.waitlist_opened': {
        const w = await this.db
          .selectFrom('booking_waitlist as w')
          .innerJoin('services as s', 's.id', 'w.service_id')
          .innerJoin('businesses as b', 'b.id', 'w.business_id')
          .leftJoin('storefronts as sf', 'sf.business_id', 'b.id')
          .select([
            'w.user_id',
            'w.business_id',
            'w.service_id',
            's.title',
            'b.display_name',
            'sf.live_name',
          ])
          .where('w.id', '=', str('waitlistId') ?? '')
          .where('w.status', '=', 'notified')
          .executeTakeFirst();
        const startAt = str('startAt');
        if (!w || !startAt) return null;
        const recipients = await this.users(
          [w.user_id],
          `/venues/${w.business_id}/services/${w.service_id}`,
        );
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        return {
          recipients,
          params: {
            business: ((w.live_name ?? w.display_name) as Localized)[locale],
            service: (w.title as Localized)[locale],
            when: dubaiTime(new Date(startAt), locale),
          },
        };
      }
      case 'shopping.quote_received': {
        // Personal shopper (ADR-0049 section 7): the customer hears about each new quote.
        const r = await this.db
          .selectFrom('shopping_requests')
          .select(['id', 'user_id', 'title'])
          .where('id', '=', str('requestId') ?? '')
          .executeTakeFirst();
        if (!r) return null;
        return {
          recipients: await this.users([r.user_id], `/shopping/${r.id}`),
          params: { title: r.title },
        };
      }
      case 'shopping.quote_accepted':
      case 'shopping.quote_declined':
      case 'shopping.request_canceled':
      case 'shopping.arrangement_confirmed': {
        // The shopper hears what happened to their quote; the florist named on a chosen gift
        // quote hears that the arrangement is confirmed.
        const q = await this.db
          .selectFrom('shopping_quotes as q')
          .innerJoin('shopping_requests as r', 'r.id', 'q.request_id')
          .select([
            'q.shopper_business_id',
            'q.florist_business_id',
            'q.arrangement_fils',
            'r.title',
            'r.needed_by',
          ])
          .where('q.id', '=', str('quoteId') ?? '')
          .executeTakeFirst();
        if (!q) return null;
        const businessId =
          eventType === 'shopping.arrangement_confirmed'
            ? q.florist_business_id
            : q.shopper_business_id;
        if (!businessId) return null;
        return {
          recipients: await this.members(
            businessId,
            'business.edit',
            `/business/${businessId}/shopper`,
          ),
          params: {
            title: q.title,
            amount: aed(q.arrangement_fils),
            neededBy: q.needed_by ? q.needed_by.toISOString().slice(0, 10) : '—',
          },
        };
      }
      case 'ticket.replied': {
        const t = await this.db
          .selectFrom('support_tickets')
          .select(['id', 'user_id', 'subject'])
          .where('id', '=', str('ticketId') ?? '')
          .executeTakeFirst();
        if (!t) return null;
        return {
          recipients: await this.users([t.user_id], `/support/${t.id}`),
          params: { subject: t.subject },
        };
      }
      case 'review.replied': {
        const r = await this.db
          .selectFrom('reviews as r')
          .innerJoin('businesses as b', 'b.id', 'r.business_id')
          .leftJoin('storefronts as sf', 'sf.business_id', 'b.id')
          .select(['r.user_id', 'b.display_name', 'sf.live_name'])
          .where('r.id', '=', str('reviewId') ?? '')
          .executeTakeFirst();
        if (!r) return null;
        return {
          recipients: await this.users([r.user_id], '/reviews'),
          params: { business: ((r.live_name ?? r.display_name) as Localized).en },
        };
      }
      case 'product.back_in_stock': {
        const v = await this.db
          .selectFrom('variants as v')
          .innerJoin('products as p', 'p.id', 'v.product_id')
          .select(['v.name', 'p.id', 'p.live_title', 'p.status'])
          .where('v.id', '=', str('variantId') ?? '')
          .executeTakeFirst();
        const userId = str('userId');
        // Only a product still on sale is announced.
        if (!v || !userId || v.status !== 'active' || !v.live_title) return null;
        const recipients = await this.users([userId], `/products/${v.id}`);
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        return {
          recipients,
          params: {
            product: (v.live_title as Localized)[locale],
            variant: (v.name as Localized)[locale],
          },
        };
      }
      case 'pilot.promotion_ending': {
        const businessId = str('businessId');
        const endsAt = str('endsAt');
        if (!businessId || !endsAt) return null;
        const recipients = await this.members(
          businessId,
          'finance.view',
          `/business/${businessId}/finance`,
        );
        const at = new Date(endsAt);
        const rates = await Promise.all(
          (['shop', 'services'] as const).map((mode) => feeRules(this.db, mode, businessId, at)),
        );
        const unique = [...new Set(rates.filter((r) => r).map((r) => r!.commissionBps))];
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        return {
          recipients,
          params: {
            when: dubaiTime(at, locale),
            rate: unique.length > 0 ? unique.map((bps) => `${bps / 100}%`).join(' / ') : '—',
          },
        };
      }
      case 'subscription.activated':
      case 'subscription.invoice_issued':
      case 'subscription.renewal_reminder':
      case 'subscription.payment_failed':
      case 'subscription.grace_notice':
      case 'subscription.suspended':
      case 'subscription.reactivated':
      case 'subscription.plan_changed':
      case 'subscription.ended': {
        // JOIE's own billing notices reach the owner and finance members (ADR-0049 4.1).
        const businessId = str('businessId');
        const planKey = str('planKey');
        const when = str('when');
        if (!businessId || !planKey || !when) return null;
        const recipients = await this.members(
          businessId,
          'finance.view',
          `/business/${businessId}/billing`,
        );
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        const plan = await this.db
          .selectFrom('billing_products')
          .select(['name_en', 'name_ar'])
          .where('key', '=', planKey)
          .executeTakeFirst();
        const invoiceId = str('invoiceId');
        const invoice = invoiceId
          ? await this.db
              .selectFrom('billing_invoices')
              .select(['number', 'total_fils'])
              .where('id', '=', invoiceId)
              .executeTakeFirst()
          : undefined;
        return {
          recipients,
          params: {
            plan: plan ? (locale === 'ar' ? plan.name_ar : plan.name_en) : planKey,
            when: dubaiTime(new Date(when), locale),
            invoice: invoice?.number ?? '—',
            amount: invoice ? aed(invoice.total_fils) : '—',
          },
        };
      }
      case 'business.approved':
      case 'business.rejected':
      case 'business.suspended':
      case 'business.reactivated': {
        // Review outcomes reach every active member who can see the business (ADR-0043).
        const businessId = str('businessId');
        if (!businessId) return null;
        const b = await this.db
          .selectFrom('businesses as b')
          .leftJoin('storefronts as sf', 'sf.business_id', 'b.id')
          .select(['b.display_name', 'sf.live_name'])
          .where('b.id', '=', businessId)
          .executeTakeFirst();
        if (!b) return null;
        const recipients = await this.members(
          businessId,
          'business.view',
          `/business/${businessId}/dashboard`,
        );
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        return {
          recipients,
          params: {
            business: ((b.live_name ?? b.display_name) as Localized)[locale],
            reason: str('reason') ?? '—',
          },
        };
      }
      case 'commission.changed': {
        const businessId = str('businessId');
        const effectiveAt = str('effectiveAt');
        const bps = typeof p['commissionBps'] === 'number' ? p['commissionBps'] : null;
        if (!businessId || !effectiveAt || bps === null) return null;
        const recipients = await this.members(
          businessId,
          'finance.view',
          `/business/${businessId}/finance`,
        );
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        const mode = str('mode') === 'services' ? 'services' : 'shop';
        const modeLabel = {
          en: { shop: 'product', services: 'service' },
          ar: { shop: 'المنتجات', services: 'الخدمات' },
        };
        return {
          recipients,
          params: {
            when: dubaiTime(new Date(effectiveAt), locale),
            rate: `${bps / 100}%`,
            mode: modeLabel[locale][mode],
          },
        };
      }
      case 'commission.notice': {
        // Commission changes at any scope (ADR-0045): previous and new rate, date, scope, reason.
        const id = str('noticeId');
        if (!id) return null;
        const n = await this.db
          .selectFrom('commission_notices as n')
          .leftJoin('categories as c', 'c.id', 'n.category_id')
          .select([
            'n.business_id',
            'n.mode',
            'n.scope',
            'n.previous_bps',
            'n.new_bps',
            'n.effective_at',
            'n.reason',
            'c.name as category_name',
          ])
          .where('n.id', '=', id)
          .executeTakeFirst();
        if (!n) return null;
        const recipients = await this.members(
          n.business_id,
          'finance.view',
          `/business/${n.business_id}/finance`,
        );
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        const category = n.category_name as Localized | null;
        const scopeLabel =
          n.scope === 'category' && category
            ? locale === 'ar'
              ? `فئة ${category.ar}`
              : `the ${category.en} category`
            : n.scope === 'business'
              ? locale === 'ar'
                ? 'نشاطك التجاري'
                : 'your business'
              : locale === 'ar'
                ? 'جميع الأنشطة التجارية'
                : 'all businesses';
        const modeLabel = {
          en: { shop: 'product', services: 'service' },
          ar: { shop: 'المنتجات', services: 'الخدمات' },
        };
        return {
          recipients,
          params: {
            when: dubaiTime(n.effective_at, locale),
            mode: modeLabel[locale][n.mode],
            scope: scopeLabel,
            previous: n.previous_bps === null ? '—' : `${n.previous_bps / 100}%`,
            rate: `${n.new_bps / 100}%`,
            reason: n.reason,
          },
        };
      }
      case 'inventory.low_stock': {
        // Low-stock alert (ADR-0045), to members who adjust stock, unless the business turned it off.
        const variantId = str('variantId');
        if (!variantId) return null;
        const v = await this.db
          .selectFrom('variants as v')
          .innerJoin('products as p', 'p.id', 'v.product_id')
          .leftJoin('business_settings as s', 's.business_id', 'v.business_id')
          .select([
            'v.business_id',
            'v.product_id',
            'v.name as variant_name',
            'p.title as product_title',
            'v.stock_on_hand',
            'v.stock_reserved',
            'v.low_stock_threshold',
            's.notify_low_stock',
          ])
          .where('v.id', '=', variantId)
          .executeTakeFirst();
        if (!v || v.notify_low_stock === false) return null;
        const recipients = await this.members(
          v.business_id,
          'inventory.adjust',
          `/business/${v.business_id}/inventory`,
        );
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        return {
          recipients,
          params: {
            product: (v.product_title as Localized)[locale],
            variant: (v.variant_name as Localized)[locale],
            available: String(v.stock_on_hand - v.stock_reserved),
            threshold: String(v.low_stock_threshold),
          },
        };
      }
      case 'security.password_changed': {
        const userId = str('userId');
        if (!userId) return null;
        return { recipients: await this.users([userId], null), params: {} };
      }
      case 'security.two_factor_changed': {
        const userId = str('userId');
        if (!userId) return null;
        const on = str('state') === 'on';
        const recipients = await this.users([userId], null);
        const locale = forLocale ?? recipients[0]?.locale ?? 'en';
        const state = { en: on ? 'turned on' : 'turned off', ar: on ? 'تفعيل' : 'إيقاف' };
        return { recipients, params: { state: state[locale] } };
      }
      default:
        return null; // Internal events (payment.*, merchant_order.paid ...) notify no one.
    }
  }

  private async suborder(id: string | null) {
    if (!id) return null;
    const mo = await this.db
      .selectFrom('merchant_orders as mo')
      .innerJoin('orders as o', 'o.id', 'mo.order_id')
      .innerJoin('businesses as b', 'b.id', 'mo.business_id')
      .leftJoin('storefronts as sf', 'sf.business_id', 'b.id')
      .select([
        'mo.order_id',
        'mo.total_fils',
        'mo.carrier',
        'mo.tracking_number',
        'mo.cancel_reason',
        'o.user_id',
        'b.display_name',
        'sf.live_name',
      ])
      .where('mo.id', '=', id)
      .executeTakeFirst();
    if (!mo) return null;
    return { ...mo, business: ((mo.live_name ?? mo.display_name) as Localized).en };
  }

  private async users(ids: string[], link: string | null): Promise<Recipient[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .selectFrom('users')
      .select([
        'id',
        'locale',
        'email',
        'email_verified_at',
        'status',
        'notify_email',
        'notify_push',
        'muted_notification_types',
      ])
      .where('id', 'in', ids)
      .execute();
    return rows
      .filter((u) => u.status === 'active')
      .map((u) => ({
        userId: u.id,
        locale: u.locale,
        // In-app always; email only to a verified address the person has not switched off (D14).
        email: u.email_verified_at && u.notify_email ? u.email : null,
        push: u.notify_push,
        link,
        muted: u.muted_notification_types,
      }));
  }

  /**
   * In-app alerts for a business's team (new order, new booking, customer cancellation, new
   * review), each switched on or off in the business's settings (ADR-0042). Only members whose
   * role can act on the alert receive it. In-app only: no email or push is sent for these.
   */
  private async deliverBusinessAlerts(
    outboxId: string,
    eventType: string,
    p: Record<string, unknown>,
  ) {
    const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : null);
    const alerts: {
      businessId: string;
      flag: 'notify_new_order' | 'notify_new_booking' | 'notify_cancellation' | 'notify_review';
      capability: BusinessCapability;
      link: string;
      text: Record<Locale, { title: string; body: string }>;
    }[] = [];
    if (eventType === 'order.paid') {
      const rows = await this.db
        .selectFrom('merchant_orders')
        .select(['id', 'business_id', 'total_fils'])
        .where('order_id', '=', str('orderId') ?? NIL)
        .execute();
      for (const mo of rows) {
        alerts.push({
          businessId: mo.business_id,
          flag: 'notify_new_order',
          capability: 'orders.fulfill',
          link: `/business/${mo.business_id}/orders/${mo.id}`,
          text: {
            en: {
              title: `New order ${ref(mo.id)}`,
              body: `A paid order for ${aed(mo.total_fils)} is ready to fulfil.`,
            },
            ar: {
              title: `طلب جديد ${ref(mo.id)}`,
              body: `طلب مدفوع بقيمة ${aed(mo.total_fils)} جاهز للتجهيز.`,
            },
          },
        });
      }
    } else if (
      (eventType === 'booking.confirmed' && str('source') !== 'manual') ||
      (eventType === 'booking.canceled' && str('by') === 'customer')
    ) {
      const b = await this.db
        .selectFrom('bookings')
        .select(['id', 'business_id', 'start_at'])
        .where('id', '=', str('bookingId') ?? NIL)
        .executeTakeFirst();
      if (b) {
        const confirmed = eventType === 'booking.confirmed';
        const when = { en: dubaiTime(b.start_at, 'en'), ar: dubaiTime(b.start_at, 'ar') };
        alerts.push({
          businessId: b.business_id,
          flag: confirmed ? 'notify_new_booking' : 'notify_cancellation',
          capability: 'bookings.schedule',
          link: `/business/${b.business_id}/calendar/${b.id}`,
          text: confirmed
            ? {
                en: { title: `New booking ${ref(b.id)}`, body: `Booked and paid for ${when.en}.` },
                ar: { title: `حجز جديد ${ref(b.id)}`, body: `تم الحجز والدفع لموعد ${when.ar}.` },
              }
            : {
                en: {
                  title: `Booking ${ref(b.id)} cancelled`,
                  body: `The customer cancelled ${when.en}.`,
                },
                ar: { title: `إلغاء الحجز ${ref(b.id)}`, body: `ألغى العميل موعد ${when.ar}.` },
              },
        });
      }
    } else if (eventType === 'review.created') {
      const businessId = str('businessId');
      if (businessId) {
        alerts.push({
          businessId,
          flag: 'notify_review',
          capability: 'reviews.respond',
          link: `/business/${businessId}/reviews`,
          text: {
            en: {
              title: 'New review',
              body: 'A customer left a review. You can reply from Reviews.',
            },
            ar: { title: 'تقييم جديد', body: 'ترك عميل تقييمًا. يمكنك الرد من صفحة التقييمات.' },
          },
        });
      }
    }
    for (const a of alerts) {
      const settings = await this.db
        .selectFrom('business_settings')
        .select(['notify_new_order', 'notify_new_booking', 'notify_cancellation', 'notify_review'])
        .where('business_id', '=', a.businessId)
        .executeTakeFirst();
      // No saved settings means the defaults, which are all on.
      if (settings && !settings[a.flag]) continue;
      const recipients = await this.members(a.businessId, a.capability, a.link);
      if (recipients.length === 0) continue;
      await this.db
        .insertInto('notifications')
        .values(
          recipients.map((r) => ({
            user_id: r.userId,
            outbox_id: outboxId,
            event_type: `business.${eventType}`,
            title: a.text[r.locale].title,
            body: a.text[r.locale].body,
            title_i18n: JSON.stringify({ en: a.text.en.title, ar: a.text.ar.title }),
            body_i18n: JSON.stringify({ en: a.text.en.body, ar: a.text.ar.body }),
            link: r.link,
          })),
        )
        .onConflict((oc) => oc.columns(['outbox_id', 'user_id']).doNothing())
        .execute();
    }
  }

  /**
   * The admin notification centre (ADR-0043): one alert per event, visible to every admin whose
   * role holds the capability. Read state and muting are per admin and applied when listing.
   */
  private async deliverAdminAlert(outboxId: string, eventType: string, p: Record<string, unknown>) {
    if (!isAdminAlertType(eventType)) return;
    const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : null);
    let text: { title: Localized; body: Localized; link: string } | null = null;
    switch (eventType) {
      case 'business.submitted': {
        const id = str('businessId');
        const b = id
          ? await this.db
              .selectFrom('businesses')
              .select('display_name')
              .where('id', '=', id)
              .executeTakeFirst()
          : undefined;
        if (!id || !b) return;
        const name = b.display_name as Localized;
        text = {
          title: { en: 'Business ready for review', ar: 'نشاط تجاري جاهز للمراجعة' },
          body: {
            en: `${name.en} submitted its application.`,
            ar: `أرسل ${name.ar} طلبه للمراجعة.`,
          },
          link: `/admin/businesses/${id}`,
        };
        break;
      }
      case 'ticket.escalated': {
        const id = str('ticketId');
        if (!id) return;
        text = {
          title: { en: `Ticket ${ref(id)} escalated`, ar: `تم تصعيد التذكرة ${ref(id)}` },
          body: {
            en: `Escalated to ${str('escalation') ?? 'a specialist'}. It needs an answer.`,
            ar: 'تم تصعيد التذكرة وتحتاج إلى رد.',
          },
          link: `/admin/support/${id}`,
        };
        break;
      }
      case 'dispute.opened': {
        const id = str('disputeId');
        if (!id) return;
        text = {
          title: { en: `Dispute ${ref(id)} opened`, ar: `تم فتح النزاع ${ref(id)}` },
          body: {
            en: 'A simulated earning is on hold until the dispute is resolved.',
            ar: 'تم تعليق أرباح محاكاة حتى يُحسم النزاع.',
          },
          link: '/admin/finance/disputes',
        };
        break;
      }
      case 'reconciliation.mismatch': {
        const n = typeof p['mismatches'] === 'number' ? p['mismatches'] : 0;
        text = {
          title: { en: 'Reconciliation found differences', ar: 'وجدت المطابقة فروقات' },
          body: {
            en: `${n} record(s) did not match. Review the run.`,
            ar: `${n} سجل غير مطابق. راجع عملية المطابقة.`,
          },
          link: '/admin/finance/reconciliation',
        };
        break;
      }
      case 'risk.flagged': {
        const id = str('flagId');
        if (!id) return;
        const kind = str('kind') ?? '';
        const labels: Record<string, Localized> = {
          payment_failures: { en: 'many failed payments', ar: 'محاولات دفع فاشلة كثيرة' },
          refund_velocity: { en: 'frequent refund requests', ar: 'طلبات استرداد متكررة' },
          review_burst: { en: 'many reviews in a day', ar: 'تقييمات كثيرة في يوم واحد' },
          business_cancellations: {
            en: 'many appointments cancelled by the business',
            ar: 'مواعيد كثيرة ألغاها النشاط التجاري',
          },
        };
        const label = labels[kind] ?? { en: kind, ar: kind };
        text = {
          title: { en: 'Risk signal to review', ar: 'مؤشر خطر للمراجعة' },
          body: {
            en: `A ${str('subjectType') ?? 'account'} shows ${label.en}. Nothing was blocked; review it.`,
            ar: `يظهر على حساب ${label.ar}. لم يُحظر شيء؛ يرجى المراجعة.`,
          },
          link: '/admin/settings/risk',
        };
        break;
      }
      case 'system.health_warning': {
        const lag = typeof p['outboxLagMinutes'] === 'number' ? p['outboxLagMinutes'] : 0;
        const failed = typeof p['failedEvents'] === 'number' ? p['failedEvents'] : 0;
        const attention =
          typeof p['paymentsNeedingAttention'] === 'number' ? p['paymentsNeedingAttention'] : 0;
        text = {
          title: { en: 'Platform health warning', ar: 'تحذير بشأن سلامة المنصة' },
          body: {
            en: `Notifications delayed ${lag} min, ${failed} failed in the last hour, ${attention} payment(s) need attention.`,
            ar: `تأخر الإشعارات ${lag} دقيقة، ${failed} فشلت خلال الساعة الماضية، ${attention} دفعة تحتاج إلى متابعة.`,
          },
          link: '/admin/settings',
        };
        break;
      }
    }
    if (!text) return;
    await this.db
      .insertInto('admin_alerts')
      .values({
        outbox_id: outboxId,
        event_type: eventType,
        capability: ADMIN_ALERT_CAPABILITY[eventType],
        title: JSON.stringify(text.title),
        body: JSON.stringify(text.body),
        link: text.link,
      })
      .onConflict((oc) => oc.column('outbox_id').doNothing())
      .execute();
  }

  private async members(businessId: string, capability: BusinessCapability, link: string) {
    const rows = await this.db
      .selectFrom('memberships')
      .select(['user_id', 'permissions'])
      .where('business_id', '=', businessId)
      .where('status', '=', 'active')
      .execute();
    return this.users(
      rows.filter((m) => hasBusinessCapability(m.permissions, capability)).map((m) => m.user_id),
      link,
    );
  }

  private async latestTemplates(eventType: string) {
    const rows = await this.db
      .selectFrom('notification_templates')
      .select(['locale', 'title', 'body', 'version'])
      .where('event_type', '=', eventType)
      .orderBy('version', 'desc')
      .execute();
    const map = new Map<Locale, { title: string; body: string }>();
    for (const r of rows) if (!map.has(r.locale)) map.set(r.locale, r);
    return map;
  }

  // Customer ---------------------------------------------------------------------------------------

  async list(
    userId: string,
    query: { cursor?: string | undefined; limit: number },
    locale?: Locale,
  ) {
    const key = decodeCursor(query.cursor);
    let q = this.db
      .selectFrom('notifications')
      .select([
        'id',
        'event_type',
        'title',
        'body',
        'title_i18n',
        'body_i18n',
        'link',
        'read_at',
        'created_at',
        cursorTs('created_at').as('cursor_ts'),
      ])
      .where('user_id', '=', userId);
    if (key) q = q.where(afterCursor('created_at', 'id', key, 'desc'));
    const [rows, unread] = await Promise.all([
      q
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(query.limit + 1)
        .execute(),
      this.db
        .selectFrom('notifications')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('user_id', '=', userId)
        .where('read_at', 'is', null)
        .executeTakeFirstOrThrow(),
    ]);
    return {
      ...toPage(rows, query.limit, (n) => ({
        id: n.id,
        eventType: n.event_type,
        title: inLocale(n.title_i18n, locale) ?? n.title,
        body: inLocale(n.body_i18n, locale) ?? n.body,
        link: n.link,
        readAt: n.read_at?.toISOString() ?? null,
        createdAt: n.created_at.toISOString(),
      })),
      unread: Number(unread.n),
    };
  }

  async markRead(userId: string, ids: string[] | undefined, locale?: Locale) {
    let q = this.db
      .updateTable('notifications')
      .set({ read_at: this.clock.now() })
      .where('user_id', '=', userId)
      .where('read_at', 'is', null);
    if (ids) q = q.where('id', 'in', ids.length ? ids : [NIL]);
    await q.execute();
    return this.list(userId, { limit: 20 }, locale);
  }

  /** Which optional in-app categories the person has muted (ADR-0043). */
  async preferences(userId: string) {
    const u = await this.db
      .selectFrom('users')
      .select('muted_notification_types')
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    return { muted: u.muted_notification_types as MutableNotificationType[] };
  }

  async setPreferences(userId: string, muted: readonly MutableNotificationType[]) {
    await this.db
      .updateTable('users')
      .set({ muted_notification_types: [...new Set(muted)].sort() })
      .where('id', '=', userId)
      .execute();
    return this.preferences(userId);
  }

  // Admin notification centre (ADR-0043) -----------------------------------------------------------

  /** Alerts this admin may see (by role) and has not muted, newest first, with read state. */
  async adminAlerts(
    adminId: string,
    capabilities: readonly string[],
    query: { cursor?: string | undefined; limit: number; unreadOnly?: boolean },
  ) {
    const me = await this.db
      .selectFrom('admin_accounts')
      .select('muted_alert_types')
      .where('id', '=', adminId)
      .executeTakeFirstOrThrow();
    const visible = ADMIN_ALERT_TYPES.filter(
      (t) => capabilities.includes(ADMIN_ALERT_CAPABILITY[t]) && !me.muted_alert_types.includes(t),
    );
    const types = visible.length ? [...visible] : ['none.none'];
    const key = decodeCursor(query.cursor);
    let q = this.db
      .selectFrom('admin_alerts as a')
      .leftJoin('admin_alert_reads as r', (j) =>
        j.onRef('r.alert_id', '=', 'a.id').on('r.admin_id', '=', adminId),
      )
      .select([
        'a.id',
        'a.event_type',
        'a.title',
        'a.body',
        'a.link',
        'a.created_at',
        'r.read_at',
        cursorTs('a.created_at').as('cursor_ts'),
      ])
      .where('a.event_type', 'in', types);
    if (query.unreadOnly) q = q.where('r.read_at', 'is', null);
    if (key) q = q.where(afterCursor('a.created_at', 'a.id', key, 'desc'));
    const [rows, unread] = await Promise.all([
      q
        .orderBy('a.created_at', 'desc')
        .orderBy('a.id', 'desc')
        .limit(query.limit + 1)
        .execute(),
      this.db
        .selectFrom('admin_alerts as a')
        .leftJoin('admin_alert_reads as r', (j) =>
          j.onRef('r.alert_id', '=', 'a.id').on('r.admin_id', '=', adminId),
        )
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('a.event_type', 'in', types)
        .where('r.read_at', 'is', null)
        .executeTakeFirstOrThrow(),
    ]);
    return {
      ...toPage(rows, query.limit, (a) => ({
        id: a.id,
        eventType: a.event_type as AdminAlertType,
        title: a.title,
        body: a.body,
        link: a.link,
        readAt: a.read_at?.toISOString() ?? null,
        createdAt: a.created_at.toISOString(),
      })),
      unread: Number(unread.n),
    };
  }

  /** Marks the given alerts (or every visible one) read for this admin. */
  async markAdminAlertsRead(
    adminId: string,
    capabilities: readonly string[],
    ids: string[] | undefined,
  ) {
    const visible = ADMIN_ALERT_TYPES.filter((t) =>
      capabilities.includes(ADMIN_ALERT_CAPABILITY[t]),
    );
    if (visible.length > 0) {
      let q = this.db
        .selectFrom('admin_alerts')
        .select((eb) => [eb.val(adminId).as('admin_id'), 'id as alert_id'])
        .where('event_type', 'in', [...visible]);
      if (ids) q = q.where('id', 'in', ids.length ? ids : [NIL]);
      await this.db
        .insertInto('admin_alert_reads')
        .columns(['admin_id', 'alert_id'])
        .expression(q)
        .onConflict((oc) => oc.columns(['admin_id', 'alert_id']).doNothing())
        .execute();
    }
    return this.adminAlerts(adminId, capabilities, { limit: 20 });
  }

  async adminAlertPreferences(adminId: string) {
    const a = await this.db
      .selectFrom('admin_accounts')
      .select('muted_alert_types')
      .where('id', '=', adminId)
      .executeTakeFirstOrThrow();
    return { muted: a.muted_alert_types as AdminAlertType[] };
  }

  async setAdminAlertPreferences(adminId: string, muted: readonly AdminAlertType[]) {
    await this.db
      .updateTable('admin_accounts')
      .set({ muted_alert_types: [...new Set(muted)].sort() })
      .where('id', '=', adminId)
      .execute();
    return this.adminAlertPreferences(adminId);
  }

  // Admin ------------------------------------------------------------------------------------------

  async templates(): Promise<NotificationTemplateView[]> {
    const rows = await this.db
      .selectFrom('notification_templates as t')
      .leftJoin('admin_accounts as a', 'a.id', 't.created_by')
      .select([
        't.event_type',
        't.locale',
        't.version',
        't.title',
        't.body',
        't.created_at',
        't.created_by',
        'a.display_name',
      ])
      .orderBy('t.event_type')
      .orderBy('t.locale')
      .orderBy('t.version', 'desc')
      .execute();
    const seen = new Set<string>();
    const out: NotificationTemplateView[] = [];
    for (const r of rows) {
      const k = `${r.event_type}/${r.locale}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({
        eventType: r.event_type,
        locale: r.locale,
        version: r.version,
        title: r.title,
        body: r.body,
        placeholders: templatePlaceholders(`${r.title} ${r.body}`),
        updatedBy:
          r.created_by && r.display_name ? { id: r.created_by, name: r.display_name } : null,
        updatedAt: r.created_at.toISOString(),
      });
    }
    return out;
  }

  /**
   * Adds a new version of a template. Only events that already have a template can be edited, and
   * only with placeholders the first version offered, so an edit cannot ask for data the
   * dispatcher does not provide.
   */
  async createTemplate(
    adminId: string,
    body: { eventType: string; locale: Locale; title: string; body: string },
    meta: RequestMeta,
  ) {
    await this.db.transaction().execute(async (trx) => {
      await trx.executeQuery(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`template:${body.eventType}:${body.locale}`}))`.compile(
          trx,
        ),
      );
      const versions = await trx
        .selectFrom('notification_templates')
        .select(['version', 'title', 'body'])
        .where('event_type', '=', body.eventType)
        .where('locale', '=', body.locale)
        .orderBy('version', 'asc')
        .execute();
      const first = versions[0];
      if (!first) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'UNKNOWN_EVENT',
          'There is no notification for this event.',
        );
      }
      const allowed = new Set(templatePlaceholders(`${first.title} ${first.body}`));
      const unknown = templatePlaceholders(`${body.title} ${body.body}`).filter(
        (p) => !allowed.has(p),
      );
      if (unknown.length > 0) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'UNKNOWN_PLACEHOLDER',
          `These placeholders are not available for this event: ${unknown.join(', ')}.`,
        );
      }
      const version = versions[versions.length - 1]!.version + 1;
      await trx
        .insertInto('notification_templates')
        .values({
          event_type: body.eventType,
          locale: body.locale,
          version,
          title: body.title,
          body: body.body,
          created_by: adminId,
        })
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'notification_template.update',
        targetType: 'notification_template',
        targetId: null,
        diff: { eventType: body.eventType, locale: body.locale, version },
        requestId: meta.requestId,
      });
    });
    return this.templates();
  }

  /** The most recent events that gave up, newest first, for the admin console. */
  async failedEvents(limit = 50) {
    const rows = await this.db
      .selectFrom('outbox')
      .select(['id', 'event_type', 'attempts', 'last_error', 'created_at', 'updated_at'])
      .where('status', '=', 'failed')
      .orderBy('updated_at', 'desc')
      .limit(limit)
      .execute();
    return rows.map((r) => ({
      id: r.id,
      eventType: r.event_type,
      attempts: r.attempts,
      lastError: r.last_error ? r.last_error.slice(0, 500) : null,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
    }));
  }

  /**
   * Puts a failed event back in the queue with fresh attempts. Deliveries already made are recorded
   * per (event, user, channel), so the retry only sends what is still missing. Audited.
   */
  async retryFailed(adminId: string, outboxId: string, meta: RequestMeta) {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('outbox')
        .select(['status', 'event_type', 'attempts'])
        .where('id', '=', outboxId)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'Not found.');
      if (row.status !== 'failed') {
        throw new ApiError(409, 'NOT_FAILED', 'Only a failed event can be retried.');
      }
      await trx
        .updateTable('outbox')
        .set({ status: 'pending', attempts: 0, available_at: this.clock.now() })
        .where('id', '=', outboxId)
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'notification.retried',
        targetType: 'outbox',
        targetId: outboxId,
        diff: { eventType: row.event_type, attemptsBefore: row.attempts },
        requestId: meta.requestId,
      });
    });
    return this.outboxHealth();
  }

  async outboxHealth() {
    const r = await this.db
      .selectFrom('outbox')
      .select((eb) => [
        eb.fn
          .count<string>('id')
          .filterWhere('status', 'in', ['pending', 'processing'])
          .as('pending'),
        eb.fn
          .count<string>('id')
          .filterWhere((w) => w.and([w('status', '=', 'pending'), w('attempts', '>', 0)]))
          .as('retrying'),
        eb.fn.count<string>('id').filterWhere('status', '=', 'failed').as('failed'),
        eb.fn.min('created_at').filterWhere('status', 'in', ['pending', 'processing']).as('oldest'),
      ])
      .executeTakeFirstOrThrow();
    const oldest = r.oldest as Date | null;
    return {
      pending: Number(r.pending),
      retrying: Number(r.retrying),
      failed: Number(r.failed),
      oldestPendingSeconds: oldest
        ? Math.max(0, Math.floor((this.clock.now().getTime() - oldest.getTime()) / 1000))
        : null,
    };
  }
}

/**
 * Runs the dispatcher every few seconds in the API process (ADR-0016: the notifier adapter lives
 * here, like the payment adapter). Several instances are safe: rows are claimed with SKIP LOCKED.
 * Off in tests, which call `dispatch()` directly.
 */
@Injectable()
export class NotificationScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(NotificationScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap() {
    // On Vercel the cron routes run this instead (ADR-0033).
    if (this.env.APP_ENV === 'test' || this.env.SCHEDULERS === 'off') return;
    this.timer = setInterval(() => void this.tick(), 5_000);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.notifications.dispatch();
    } catch (error) {
      this.log.error({ err: error }, 'notification dispatch failed');
    } finally {
      this.running = false;
    }
  }
}
