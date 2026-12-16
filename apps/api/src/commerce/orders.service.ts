import { Inject, Injectable } from '@nestjs/common';
import type { MerchantOrderListQuery, MerchantOrderView, OrderView } from '@jays/contracts';
import type { Db } from '@jays/db';
import {
  customerCanCancel,
  type DeliveryMethod,
  type EmirateCode,
  MERCHANT_ORDER_STATUSES,
  RETURN_WINDOW_DAYS,
  withinReturnWindow,
} from '@jays/domain';
import { type Expression, sql, type SqlBool } from 'kysely';
import { afterCursor, cursorTs, decodeCursor, toPage } from '../common/pagination.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { DB } from '../common/tokens.js';
import { notFound } from '../catalog/product-views.js';
import { DELIVERY_PARTNER, type DeliveryPartner } from './delivery-partner.js';
import { API_ENV, type ApiEnv } from '../config.js';

type Localized = { en: string; ar: string };
interface Snapshot {
  title: Localized;
  variantName: Localized;
  sku: string;
}
interface DeliverySnapshot {
  emirate: EmirateCode;
  /** Absent on orders placed before ADR-0029: standard. */
  method?: DeliveryMethod;
  minDays: number;
  maxDays: number;
}
interface AddressSnapshot {
  emirate: EmirateCode;
  area: string;
  street: string;
  building: string;
  unit: string | null;
}

const itemColumns = [
  'oi.id',
  'oi.merchant_order_id',
  'oi.product_id',
  'oi.variant_id',
  'oi.qty',
  'oi.unit_price_fils',
  'oi.line_total_fils',
  'oi.tax_fils',
  'oi.returnable',
  'oi.snapshot',
  'oi.service_fee_base_fils',
] as const;

/** The store's service fee as the customer saw it at checkout (ADR-0049), or null. */
export function serviceFeeView(
  m: { pricing_model: string; service_fee_fils: number; service_fee_vat_fils: number },
  items: readonly { service_fee_base_fils: number }[],
) {
  if (m.pricing_model !== 'subscription') return null;
  const base = items.reduce((t, i) => t + i.service_fee_base_fils, 0);
  return {
    rateBps: base > 0 ? Math.round((m.service_fee_fils * 10_000) / base) : 0,
    feeFils: m.service_fee_fils,
    vatFils: m.service_fee_vat_fils,
  };
}

function toItem(i: {
  id: string;
  product_id: string;
  variant_id: string;
  qty: number;
  unit_price_fils: number;
  line_total_fils: number;
  tax_fils: number;
  returnable: boolean;
  snapshot: unknown;
}) {
  const s = i.snapshot as Snapshot;
  return {
    id: i.id,
    productId: i.product_id,
    variantId: i.variant_id,
    title: s.title,
    variantName: s.variantName,
    sku: s.sku,
    qty: i.qty,
    unitPriceFils: i.unit_price_fils,
    lineTotalFils: i.line_total_fils,
    taxFils: i.tax_fils,
    returnable: i.returnable,
  };
}

const addressOf = (a: unknown) => {
  const s = a as AddressSnapshot;
  return { emirate: s.emirate, area: s.area, street: s.street, building: s.building, unit: s.unit };
};

interface FulfillmentRow {
  id: string;
  status: string;
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  delivery_partner: 'mock' | null;
  processing_at: Date | null;
  shipped_at: Date | null;
  delivered_at: Date | null;
  canceled_at: Date | null;
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** Shipment details and the suborder's timeline, starting with the payment. */
function fulfillmentOf(
  m: FulfillmentRow,
  paidAt: Date | null,
  events: { merchant_order_id: string; status: string; note: string | null; created_at: Date }[],
) {
  const own = events.filter((e) => e.merchant_order_id === m.id);
  return {
    carrier: m.carrier,
    trackingNumber: m.tracking_number,
    trackingUrl: m.tracking_url,
    partner: m.delivery_partner,
    processingAt: iso(m.processing_at),
    shippedAt: iso(m.shipped_at),
    deliveredAt: iso(m.delivered_at),
    canceledAt: iso(m.canceled_at),
    timeline: [
      ...(paidAt ? [{ status: 'paid', at: paidAt.toISOString(), note: null }] : []),
      ...own.map((e) => ({ status: e.status, at: e.created_at.toISOString(), note: e.note })),
    ],
  };
}

/**
 * Order reads. Customers see only their own orders (T03); merchants see only their own suborders
 * and the minimum customer data needed to deliver. Everything comes from the order snapshot, so
 * later price or title changes never alter history (T13).
 */
@Injectable()
export class OrdersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(DELIVERY_PARTNER) private readonly partner: DeliveryPartner | null,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private events(merchantOrderIds: string[]) {
    if (merchantOrderIds.length === 0) return Promise.resolve([]);
    return this.db
      .selectFrom('merchant_order_events')
      .select(['merchant_order_id', 'status', 'note', 'created_at'])
      .where('merchant_order_id', 'in', merchantOrderIds)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
  }

  async listForUser(userId: string, query: { cursor?: string | undefined; limit: number }) {
    const cursor = decodeCursor(query.cursor);
    let q = this.db
      .selectFrom('orders as o')
      .select(['o.id', 'o.status', 'o.total_fils', 'o.created_at'])
      .select(cursorTs('o.created_at').as('cursor_ts'))
      .select((eb) => [
        eb
          .selectFrom('order_items')
          .select((e) => e.fn.sum<string>('qty').as('n'))
          .whereRef('order_id', '=', 'o.id')
          .as('item_count'),
        eb
          .selectFrom('merchant_orders')
          .select((e) => e.fn.countAll<string>().as('n'))
          .whereRef('order_id', '=', 'o.id')
          .as('merchant_count'),
        sql<
          string[] | null
        >`(SELECT array_agg(DISTINCT mo.status::text) FROM merchant_orders mo WHERE mo.order_id = o.id)`.as(
          'fulfilment_statuses',
        ),
        // C-17 row preview: two item titles, the first store and the first item's photo.
        sql<
          { en: string; ar: string }[] | null
        >`(SELECT json_agg(t.title) FROM (SELECT oi.snapshot->'title' AS title FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.created_at, oi.id LIMIT 2) t)`.as(
          'preview_titles',
        ),
        sql<{
          en: string;
          ar: string;
        } | null>`(SELECT COALESCE(s.live_name, b.display_name) FROM merchant_orders mo JOIN businesses b ON b.id = mo.business_id LEFT JOIN storefronts s ON s.business_id = mo.business_id WHERE mo.order_id = o.id ORDER BY mo.business_id LIMIT 1)`.as(
          'preview_store',
        ),
        sql<
          string | null
        >`(SELECT p.live_media_ids[1]::text FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = o.id ORDER BY oi.created_at, oi.id LIMIT 1)`.as(
          'preview_media',
        ),
      ])
      .where('o.user_id', '=', userId);
    if (cursor)
      q = q.where(afterCursor('o.created_at', 'o.id', cursor, 'desc') as Expression<SqlBool>);
    const rows = await q
      .orderBy('o.created_at', 'desc')
      .orderBy('o.id', 'desc')
      .limit(query.limit + 1)
      .execute();
    return toPage(rows, query.limit, (r) => ({
      id: r.id,
      status: r.status,
      totalFils: r.total_fils,
      currency: 'AED' as const,
      itemCount: Number(r.item_count ?? 0),
      merchantCount: Number(r.merchant_count ?? 0),
      fulfilmentStatuses: MERCHANT_ORDER_STATUSES.filter((st) =>
        (r.fulfilment_statuses ?? []).includes(st),
      ),
      createdAt: r.created_at.toISOString(),
      preview: {
        titles: r.preview_titles ?? [],
        storeName: r.preview_store ?? null,
        imageUrl: r.preview_media
          ? `${this.env.API_PUBLIC_URL.replace(/\/$/, '')}/media/${r.preview_media}`
          : null,
      },
    }));
  }

  async getForUser(userId: string, orderId: string): Promise<OrderView> {
    const o = await this.db
      .selectFrom('orders as o')
      .leftJoin('payments as pay', 'pay.order_id', 'o.id')
      .selectAll('o')
      .select(['pay.status as payment_status', 'pay.client_secret', 'pay.provider_intent_id'])
      .where('o.id', '=', orderId)
      .where('o.user_id', '=', userId)
      .executeTakeFirst();
    if (!o) throw notFound();
    const [merchants, items] = await Promise.all([
      this.db
        .selectFrom('merchant_orders as mo')
        .leftJoin('storefronts as s', 's.business_id', 'mo.business_id')
        .innerJoin('businesses as b', 'b.id', 'mo.business_id')
        .selectAll('mo')
        .select(['s.live_name', 'b.display_name'])
        .where('mo.order_id', '=', orderId)
        .orderBy('mo.business_id')
        .execute(),
      this.db
        .selectFrom('order_items as oi')
        .select(itemColumns)
        .where('oi.order_id', '=', orderId)
        .orderBy('oi.variant_id')
        .execute(),
    ]);
    const ids = merchants.map((m) => m.id);
    const [events, returns, reviewed, returnedQty] = await Promise.all([
      this.events(ids),
      ids.length === 0
        ? []
        : this.db
            .selectFrom('return_requests')
            .select(['id', 'merchant_order_id', 'status', 'amount_fils', 'created_at'])
            .where('merchant_order_id', 'in', ids)
            .orderBy('created_at')
            .execute(),
      this.db
        .selectFrom('reviews')
        .select('order_item_id')
        .where('order_item_id', 'in', items.length ? items.map((i) => i.id) : [o.id])
        .execute(),
      this.db
        .selectFrom('return_items as ri')
        .innerJoin('return_requests as rr', 'rr.id', 'ri.return_request_id')
        .select(['ri.order_item_id', (eb) => eb.fn.sum<string>('ri.qty').as('qty')])
        .where('rr.order_id', '=', orderId)
        .where('rr.status', '<>', 'rejected')
        .groupBy('ri.order_item_id')
        .execute(),
    ]);
    const now = this.clock.now();
    const reviewedIds = new Set(reviewed.map((r) => r.order_item_id));
    const returned = new Map(returnedQty.map((r) => [r.order_item_id, Number(r.qty)]));
    const open = o.status === 'pending_payment';
    return {
      id: o.id,
      status: o.status,
      paymentStatus: o.payment_status ?? null,
      paymentExpiresAt: o.payment_expires_at.toISOString(),
      paymentClientSecret: open ? (o.client_secret ?? null) : null,
      paymentIntentId: open ? (o.provider_intent_id ?? null) : null,
      subtotalFils: o.subtotal_fils,
      deliveryFils: o.delivery_fils,
      discountFils: o.discount_fils,
      taxFils: o.tax_fils,
      serviceFeeFils: o.service_fee_fils,
      serviceFeeVatFils: o.service_fee_vat_fils,
      totalFils: o.total_fils,
      currency: 'AED',
      address: addressOf(o.address_snapshot),
      merchants: merchants.map((m) => {
        const d = m.delivery_snapshot as DeliverySnapshot;
        const own = items.filter((i) => i.merchant_order_id === m.id);
        const mine = returns.filter((r) => r.merchant_order_id === m.id);
        const returnOpen = mine.some((r) =>
          ['requested', 'approved', 'received', 'refund_pending'].includes(r.status),
        );
        return {
          id: m.id,
          fulfillment: fulfillmentOf(m, o.paid_at, events),
          canCancel: customerCanCancel(m.status),
          canReturn:
            m.status === 'delivered' &&
            !!m.delivered_at &&
            withinReturnWindow(m.delivered_at, now, m.return_window_days ?? RETURN_WINDOW_DAYS) &&
            !returnOpen &&
            own.some((i) => (returned.get(i.id) ?? 0) < i.qty),
          returnPolicy: {
            windowDays: m.return_window_days ?? RETURN_WINDOW_DAYS,
            returnUntil: m.delivered_at
              ? new Date(
                  m.delivered_at.getTime() +
                    (m.return_window_days ?? RETURN_WINDOW_DAYS) * 86_400_000,
                ).toISOString()
              : null,
          },
          returns: mine.map((r) => ({
            id: r.id,
            status: r.status,
            amountFils: r.amount_fils,
            createdAt: r.created_at.toISOString(),
          })),
          reviewableItemIds:
            m.status === 'delivered'
              ? own.filter((i) => !reviewedIds.has(i.id)).map((i) => i.id)
              : [],
          store: { id: m.business_id, name: (m.live_name ?? m.display_name) as Localized },
          status: m.status,
          cancelReason: m.cancel_reason,
          items: own.map(toItem),
          delivery: {
            emirate: d.emirate,
            method: d.method ?? 'standard',
            feeFils: m.delivery_fils,
            minDays: d.minDays,
            maxDays: d.maxDays,
          },
          subtotalFils: m.subtotal_fils,
          deliveryFils: m.delivery_fils,
          discountFils: m.discount_fils,
          taxFils: m.tax_fils,
          totalFils: m.total_fils,
          serviceFee: serviceFeeView(m, own),
        };
      }),
      createdAt: o.created_at.toISOString(),
      paidAt: o.paid_at?.toISOString() ?? null,
    };
  }

  async listForBusiness(businessId: string, query: MerchantOrderListQuery) {
    const cursor = decodeCursor(query.cursor);
    let q = this.db
      .selectFrom('merchant_orders as mo')
      .select(['mo.id', 'mo.order_id', 'mo.status', 'mo.total_fils', 'mo.created_at'])
      .select(cursorTs('mo.created_at').as('cursor_ts'))
      .select((eb) =>
        eb
          .selectFrom('order_items')
          .select((e) => e.fn.sum<string>('qty').as('n'))
          .whereRef('merchant_order_id', '=', 'mo.id')
          .as('item_count'),
      )
      .select([
        // B-15 row: two item titles of this suborder and the customer's display name.
        sql<
          { en: string; ar: string }[] | null
        >`(SELECT json_agg(t.title) FROM (SELECT oi.snapshot->'title' AS title FROM order_items oi WHERE oi.merchant_order_id = mo.id ORDER BY oi.created_at, oi.id LIMIT 2) t)`.as(
          'titles',
        ),
        sql<
          string | null
        >`(SELECT u.display_name FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = mo.order_id)`.as(
          'customer_name',
        ),
      ])
      .where('mo.business_id', '=', businessId);
    if (query.status) q = q.where('mo.status', '=', query.status);
    if (cursor)
      q = q.where(afterCursor('mo.created_at', 'mo.id', cursor, 'desc') as Expression<SqlBool>);
    const rows = await q
      .orderBy('mo.created_at', 'desc')
      .orderBy('mo.id', 'desc')
      .limit(query.limit + 1)
      .execute();
    return toPage(rows, query.limit, (r) => ({
      id: r.id,
      orderId: r.order_id,
      status: r.status,
      itemCount: Number(r.item_count ?? 0),
      titles: r.titles ?? [],
      customerName: r.customer_name ?? null,
      totalFils: r.total_fils,
      currency: 'AED' as const,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async getForBusiness(businessId: string, merchantOrderId: string): Promise<MerchantOrderView> {
    const m = await this.db
      .selectFrom('merchant_orders as mo')
      .innerJoin('orders as o', 'o.id', 'mo.order_id')
      .innerJoin('users as u', 'u.id', 'o.user_id')
      .selectAll('mo')
      .select(['o.address_snapshot', 'u.display_name', 'o.paid_at'])
      .where('mo.id', '=', merchantOrderId)
      .where('mo.business_id', '=', businessId)
      .executeTakeFirst();
    if (!m) throw notFound();
    const items = await this.db
      .selectFrom('order_items as oi')
      .select(itemColumns)
      .where('oi.merchant_order_id', '=', m.id)
      .orderBy('oi.variant_id')
      .execute();
    const d = m.delivery_snapshot as DeliverySnapshot;
    const events = await this.events([m.id]);
    return {
      id: m.id,
      orderId: m.order_id,
      status: m.status,
      cancelReason: m.cancel_reason,
      fulfillment: fulfillmentOf(m, m.paid_at, events),
      partnerAvailable: this.partner !== null,
      items: items.map(toItem),
      delivery: {
        emirate: d.emirate,
        method: d.method ?? 'standard',
        feeFils: m.delivery_fils,
        minDays: d.minDays,
        maxDays: d.maxDays,
      },
      address: addressOf(m.address_snapshot),
      customerName: m.display_name,
      subtotalFils: m.subtotal_fils,
      deliveryFils: m.delivery_fils,
      discountFils: m.discount_fils,
      taxFils: m.tax_fils,
      totalFils: m.total_fils,
      currency: 'AED',
      createdAt: m.created_at.toISOString(),
    };
  }
}
