import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Db } from '@jays/db';
import { sql } from 'kysely';
import { maskContact } from '../auth/crypto.js';
import { writeAudit } from '../common/audit.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');

function encodeOffset(n: number) {
  return Buffer.from(`c:${n}`).toString('base64url');
}
function decodeOffset(cursor: string | undefined): number {
  if (!cursor) return 0;
  const m = /^c:(\d{1,6})$/.exec(Buffer.from(cursor, 'base64url').toString());
  if (!m) throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Invalid cursor.');
  return Number(m[1]);
}

type Localized = { en: string; ar: string };

/**
 * Business client management (ADR-0042). A business's clients are the people who booked with it
 * or bought from it; the list is derived from those records and is always scoped to the one
 * business (tenant isolation). Contacts stay masked; the business adds private notes and tags.
 * Deleted accounts are left out.
 */
@Injectable()
export class ClientsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private activity(businessId: string) {
    return sql`
      SELECT user_id, sum(bookings)::int AS bookings, sum(orders)::int AS orders,
             sum(spent)::bigint AS spent, max(last_at) AS last_at
        FROM (
          SELECT bk.user_id, count(*) AS bookings, 0 AS orders,
                 coalesce(sum(bk.price_fils) FILTER (WHERE bk.status IN ('confirmed', 'checked_in', 'completed', 'no_show')), 0) AS spent,
                 max(bk.start_at) AS last_at
            FROM bookings bk
           WHERE bk.business_id = ${businessId} AND bk.user_id IS NOT NULL
             AND bk.status IN ('confirmed', 'checked_in', 'completed', 'no_show', 'canceled')
           GROUP BY bk.user_id
          UNION ALL
          SELECT o.user_id, 0, count(*), coalesce(sum(mo.total_fils), 0), max(mo.created_at)
            FROM merchant_orders mo JOIN orders o ON o.id = mo.order_id
           WHERE mo.business_id = ${businessId}
             AND o.status IN ('paid', 'partially_refunded', 'refunded')
           GROUP BY o.user_id
        ) a
       GROUP BY user_id`;
  }

  async list(
    businessId: string,
    query: {
      q?: string | undefined;
      tag?: string | undefined;
      cursor?: string | undefined;
      limit: number;
    },
  ) {
    const offset = decodeOffset(query.cursor);
    const like = query.q ? `%${query.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
    const rows = await sql<{
      user_id: string;
      display_name: string | null;
      email: string | null;
      phone: string | null;
      bookings: number;
      orders: number;
      spent: string;
      last_at: Date | null;
      tags: string[] | null;
      marketing_email: boolean;
    }>`
      SELECT a.user_id, u.display_name, u.email, u.phone, a.bookings, a.orders, a.spent,
             a.last_at, n.tags, u.marketing_email
        FROM (${this.activity(businessId)}) a
        JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
        LEFT JOIN business_client_notes n ON n.business_id = ${businessId} AND n.user_id = a.user_id
       WHERE TRUE
         ${like ? sql`AND (u.display_name ILIKE ${like} OR n.note ILIKE ${like})` : sql``}
         ${query.tag ? sql`AND ${query.tag} = ANY(n.tags)` : sql``}
       ORDER BY a.last_at DESC NULLS LAST, a.user_id
       LIMIT ${query.limit + 1} OFFSET ${offset}
    `.execute(this.db);
    const page = rows.rows.slice(0, query.limit);
    return {
      items: page.map((r) => this.summary(r)),
      nextCursor: rows.rows.length > query.limit ? encodeOffset(offset + query.limit) : null,
    };
  }

  private summary(r: {
    user_id: string;
    display_name: string | null;
    email: string | null;
    phone: string | null;
    bookings: number;
    orders: number;
    spent: string;
    last_at: Date | null;
    tags: string[] | null;
    marketing_email: boolean;
  }) {
    const contact = r.email ?? r.phone;
    const masked = contact ? maskContact(contact) : null;
    return {
      userId: r.user_id,
      name: r.display_name ?? masked ?? 'Customer',
      maskedContact: masked,
      bookings: Number(r.bookings),
      orders: Number(r.orders),
      spentFils: Number(r.spent),
      lastVisitAt: r.last_at ? new Date(r.last_at).toISOString() : null,
      tags: r.tags ?? [],
      marketingEmail: r.marketing_email,
    };
  }

  async detail(businessId: string, userId: string) {
    const rows = await sql<{
      user_id: string;
      display_name: string | null;
      email: string | null;
      phone: string | null;
      bookings: number;
      orders: number;
      spent: string;
      last_at: Date | null;
      tags: string[] | null;
      note: string | null;
      marketing_email: boolean;
    }>`
      SELECT a.user_id, u.display_name, u.email, u.phone, a.bookings, a.orders, a.spent,
             a.last_at, n.tags, n.note, u.marketing_email
        FROM (${this.activity(businessId)}) a
        JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
        LEFT JOIN business_client_notes n ON n.business_id = ${businessId} AND n.user_id = a.user_id
       WHERE a.user_id = ${userId}
    `.execute(this.db);
    const row = rows.rows[0];
    if (!row) throw notFound();
    const [bookings, orders] = await Promise.all([
      this.db
        .selectFrom('bookings')
        .select(['id', 'start_at', 'status', 'price_fils', 'snapshot'])
        .where('business_id', '=', businessId)
        .where('user_id', '=', userId)
        .where('status', 'not in', ['held', 'expired'])
        .orderBy('start_at', 'desc')
        .limit(50)
        .execute(),
      this.db
        .selectFrom('merchant_orders as mo')
        .innerJoin('orders as o', 'o.id', 'mo.order_id')
        .select(['mo.id', 'mo.created_at', 'mo.status', 'mo.total_fils'])
        .where('mo.business_id', '=', businessId)
        .where('o.user_id', '=', userId)
        .where('o.status', 'in', ['paid', 'partially_refunded', 'refunded'])
        .orderBy('mo.created_at', 'desc')
        .limit(50)
        .execute(),
    ]);
    const history = [
      ...bookings.map((b) => ({
        kind: 'booking' as const,
        id: b.id,
        at: b.start_at.toISOString(),
        title:
          ((b.snapshot as { service?: { title?: Localized } }).service?.title?.en as string) ??
          'Appointment',
        status: b.status,
        amountFils: b.price_fils,
      })),
      ...orders.map((o) => ({
        kind: 'order' as const,
        id: o.id,
        at: o.created_at.toISOString(),
        title: 'Order',
        status: o.status,
        amountFils: o.total_fils,
      })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    return { ...this.summary(row), note: row.note ?? '', history };
  }

  async saveNote(
    businessId: string,
    actorId: string,
    userId: string,
    body: { note: string; tags: string[] },
    meta: RequestMeta,
  ) {
    await this.detail(businessId, userId); // 404 unless this person is the business's client
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('business_client_notes')
        .values({
          business_id: businessId,
          user_id: userId,
          note: body.note,
          tags: body.tags,
          updated_by: actorId,
        })
        .onConflict((oc) =>
          oc.columns(['business_id', 'user_id']).doUpdateSet({
            note: body.note,
            tags: body.tags,
            updated_by: actorId,
          }),
        )
        .execute();
      await writeAudit(trx, {
        actorType: 'user',
        actorId,
        action: 'client_note.saved',
        targetType: 'user',
        targetId: userId,
        businessId,
        requestId: meta.requestId,
      });
    });
    return this.detail(businessId, userId);
  }
}
