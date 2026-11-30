import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { FeaturedInput } from '@jays/contracts';
import type { Db } from '@jays/db';
import { sql } from 'kysely';
import { maskContact } from '../auth/crypto.js';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';

type Localized = { en: string; ar: string };
const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');

/**
 * ADR-0043: operations' featured products and businesses for the customer homes, and the
 * business's view of its own waitlist. Featuring is editorial, never paid placement, and an item
 * stops showing by itself when its business or product is no longer on sale.
 */
@Injectable()
export class CurationService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private featuredQuery() {
    const now = this.clock.now();
    return this.db
      .selectFrom('featured_items as f')
      .innerJoin('businesses as b', 'b.id', 'f.business_id')
      .leftJoin('storefronts as sf', 'sf.business_id', 'b.id')
      .leftJoin('products as p', 'p.id', 'f.product_id')
      .leftJoin('business_modes as m', (j) =>
        j.onRef('m.business_id', '=', 'f.business_id').onRef('m.mode', '=', 'f.mode'),
      )
      .select([
        'f.id',
        'f.kind',
        'f.mode',
        'f.business_id',
        'f.product_id',
        'f.position',
        'f.starts_at',
        'f.ends_at',
        'b.display_name',
        'sf.live_name',
        'sf.live_logo_media_id',
        'p.live_title',
        'p.live_media_ids',
        sql<boolean>`(
          b.status = 'approved' AND sf.published_at IS NOT NULL AND m.status = 'active'
          AND (f.product_id IS NULL OR p.status = 'active')
          AND f.starts_at <= ${now} AND (f.ends_at IS NULL OR f.ends_at > ${now})
        )`.as('live'),
      ]);
  }

  private view(r: Awaited<ReturnType<ReturnType<CurationService['featuredQuery']>['execute']>>[0]) {
    return {
      id: r.id,
      kind: r.kind,
      mode: r.mode,
      businessId: r.business_id,
      businessName: (r.live_name ?? r.display_name) as Localized,
      productId: r.product_id,
      productTitle: (r.live_title as Localized | null) ?? null,
      imageMediaId:
        r.kind === 'product'
          ? ((r.live_media_ids as string[] | null)?.[0] ?? null)
          : (r.live_logo_media_id ?? null),
      position: r.position,
      startsAt: r.starts_at.toISOString(),
      endsAt: r.ends_at?.toISOString() ?? null,
      live: Boolean(r.live),
    };
  }

  /** Customer homes: what is featured and still on sale, in the order operations chose. */
  async publicFeatured(mode: 'shop' | 'services') {
    const rows = await this.featuredQuery()
      .where('f.mode', '=', mode)
      .orderBy('f.position')
      .orderBy('f.created_at', 'desc')
      .limit(50)
      .execute();
    return { items: rows.filter((r) => r.live).map((r) => this.view(r)) };
  }

  async adminFeatured() {
    const rows = await this.featuredQuery()
      .orderBy('f.mode')
      .orderBy('f.kind')
      .orderBy('f.position')
      .execute();
    return { items: rows.map((r) => this.view(r)) };
  }

  async feature(adminId: string, input: FeaturedInput, meta: RequestMeta) {
    const now = this.clock.now();
    let businessId = input.businessId ?? null;
    if (input.kind === 'product') {
      const p = await this.db
        .selectFrom('products')
        .select(['business_id', 'status'])
        .where('id', '=', input.productId ?? '')
        .executeTakeFirst();
      if (!p) throw notFound();
      if (p.status !== 'active') {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'NOT_ON_SALE',
          'Only a product on sale can be featured.',
        );
      }
      businessId = p.business_id;
    }
    const b = await this.db
      .selectFrom('businesses as b')
      .leftJoin('business_modes as m', (j) =>
        j.onRef('m.business_id', '=', 'b.id').on('m.mode', '=', input.mode),
      )
      .select(['b.id', 'b.status', 'm.status as mode_status'])
      .where('b.id', '=', businessId ?? '')
      .executeTakeFirst();
    if (!b) throw notFound();
    if (b.status !== 'approved' || b.mode_status !== 'active') {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'NOT_ON_SALE',
        'Only an approved business that is live in this mode can be featured.',
      );
    }
    const id = await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .insertInto('featured_items')
        .values({
          kind: input.kind,
          mode: input.mode,
          business_id: b.id,
          product_id: input.kind === 'product' ? (input.productId ?? null) : null,
          position: input.position,
          starts_at: input.startsAt ?? now,
          ends_at: input.endsAt,
          created_by: adminId,
        })
        .onConflict((oc) => oc.doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!row) {
        throw new ApiError(HttpStatus.CONFLICT, 'ALREADY_FEATURED', 'That is already featured.');
      }
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'featured.added',
        targetType: input.kind,
        targetId: input.kind === 'product' ? (input.productId as string) : b.id,
        businessId: b.id,
        diff: { mode: input.mode, position: input.position },
        requestId: meta.requestId,
      });
      return row.id;
    });
    const row = await this.featuredQuery().where('f.id', '=', id).executeTakeFirstOrThrow();
    return this.view(row);
  }

  async unfeature(adminId: string, id: string, meta: RequestMeta) {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .deleteFrom('featured_items')
        .where('id', '=', id)
        .returning(['kind', 'business_id', 'product_id', 'mode'])
        .executeTakeFirst();
      if (!row) throw notFound();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'featured.removed',
        targetType: row.kind,
        targetId: row.product_id ?? row.business_id,
        businessId: row.business_id,
        diff: { mode: row.mode },
        requestId: meta.requestId,
      });
    });
  }

  // Business waitlist ---------------------------------------------------------------------------

  /** Who is waiting for a time at this business (only its own entries; contacts masked). */
  async businessWaitlist(
    businessId: string,
    query: { status: 'active' | 'notified' | 'all'; branchId?: string | undefined },
  ) {
    let q = this.db
      .selectFrom('booking_waitlist as w')
      .innerJoin('users as u', 'u.id', 'w.user_id')
      .innerJoin('services as s', 's.id', 'w.service_id')
      .innerJoin('branches as br', 'br.id', 'w.branch_id')
      .leftJoin('staff as st', 'st.id', 'w.staff_id')
      .select([
        'w.id',
        'w.service_id',
        'w.branch_id',
        sql<string>`to_char(w.date, 'YYYY-MM-DD')`.as('day'),
        'w.window_start',
        'w.window_end',
        'w.status',
        'w.notified_at',
        'w.created_at',
        'u.display_name',
        'u.email',
        'u.phone',
        's.title',
        'br.name as branch_name',
        'st.display_name as staff_name',
      ])
      .where('w.business_id', '=', businessId)
      .where(
        'w.date',
        '>=',
        sql<Date>`(${this.clock.now()}::timestamptz AT TIME ZONE 'Asia/Dubai')::date`,
      );
    if (query.status !== 'all') q = q.where('w.status', '=', query.status);
    if (query.branchId) q = q.where('w.branch_id', '=', query.branchId);
    const rows = await q.orderBy('w.date').orderBy('w.window_start').limit(200).execute();
    return {
      items: rows.map((r) => {
        const contact = r.email ?? r.phone;
        return {
          id: r.id,
          customer: r.display_name ?? (contact ? maskContact(contact) : 'Customer'),
          serviceId: r.service_id,
          serviceTitle: r.title as Localized,
          branchId: r.branch_id,
          branchName: r.branch_name as Localized,
          staffName: r.staff_name,
          date: r.day,
          windowStart: String(r.window_start).slice(0, 5),
          windowEnd: String(r.window_end).slice(0, 5),
          status: r.status,
          notifiedAt: r.notified_at?.toISOString() ?? null,
          createdAt: r.created_at.toISOString(),
        };
      }),
    };
  }
}
