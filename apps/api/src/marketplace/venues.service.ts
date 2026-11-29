import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { VenueListQuery } from '@jays/contracts';
import type { Db } from '@jays/db';
import { sql } from 'kysely';
import { ApiError } from '../common/error.filter.js';
import { DB } from '../common/tokens.js';

type Localized = { en: string; ar: string };
const SAVED_VENUES_MAX = 200;

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');

function encodeOffset(n: number) {
  return Buffer.from(`v:${n}`).toString('base64url');
}
function decodeOffset(cursor: string | undefined): number {
  if (!cursor) return 0;
  const m = /^v:(\d{1,6})$/.exec(Buffer.from(cursor, 'base64url').toString());
  if (!m) throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Invalid cursor.');
  return Number(m[1]);
}
const escapeLike = (q: string) => `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

/**
 * Saved salons and venues, and location-based venue discovery (ADR-0042). Distances are
 * straight-line (haversine) from coordinates stored on branches: no maps account or tile service
 * is used, so discovery is a list sorted by distance rather than a map.
 */
@Injectable()
export class VenuesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private live(businessId: string) {
    return this.db
      .selectFrom('businesses as b')
      .innerJoin('storefronts as s', 's.business_id', 'b.id')
      .select('b.id')
      .where('b.id', '=', businessId)
      .where('b.status', '=', 'approved')
      .where('s.published_at', 'is not', null)
      .executeTakeFirst();
  }

  async saved(userId: string) {
    const rows = await sql<{
      business_id: string;
      created_at: Date;
      name: Localized;
      logo: string | null;
      available: boolean;
      emirate_code: string | null;
      area: string | null;
      rv_sum: string | null;
      rv_n: string;
    }>`
      SELECT v.business_id, v.created_at, coalesce(sf.live_name, b.display_name) AS name,
             sf.live_logo_media_id AS logo,
             (b.status = 'approved' AND sf.published_at IS NOT NULL) AS available,
             br.emirate_code, br.area, rv.sum AS rv_sum, rv.n AS rv_n
        FROM saved_venues v
        JOIN businesses b ON b.id = v.business_id
        LEFT JOIN storefronts sf ON sf.business_id = b.id
        LEFT JOIN LATERAL (
          SELECT emirate_code, area FROM branches
           WHERE business_id = b.id AND status = 'active' ORDER BY created_at LIMIT 1
        ) br ON TRUE
        LEFT JOIN LATERAL (
          SELECT sum(r.rating) AS sum, count(*) AS n FROM reviews r
           WHERE r.business_id = b.id AND r.status = 'published'
        ) rv ON TRUE
       WHERE v.user_id = ${userId}
       ORDER BY v.created_at DESC
    `.execute(this.db);
    return {
      items: rows.rows.map((r) => ({
        businessId: r.business_id,
        name: r.name,
        emirateCode: r.emirate_code,
        area: r.area,
        ratingAverage:
          Number(r.rv_n) > 0 ? Math.round((Number(r.rv_sum) / Number(r.rv_n)) * 10) / 10 : null,
        ratingCount: Number(r.rv_n),
        logoMediaId: r.logo,
        savedAt: r.created_at.toISOString(),
        available: r.available,
      })),
    };
  }

  async save(userId: string, businessId: string) {
    if (!(await this.live(businessId))) throw notFound();
    await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('users').select('id').where('id', '=', userId).forUpdate().execute();
      const { n } = await trx
        .selectFrom('saved_venues')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('user_id', '=', userId)
        .executeTakeFirstOrThrow();
      if (Number(n) >= SAVED_VENUES_MAX) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'SAVED_VENUES_FULL',
          `You can save up to ${SAVED_VENUES_MAX} venues.`,
        );
      }
      await trx
        .insertInto('saved_venues')
        .values({ user_id: userId, business_id: businessId })
        .onConflict((oc) => oc.columns(['user_id', 'business_id']).doNothing())
        .execute();
    });
    return this.saved(userId);
  }

  async unsave(userId: string, businessId: string) {
    await this.db
      .deleteFrom('saved_venues')
      .where('user_id', '=', userId)
      .where('business_id', '=', businessId)
      .execute();
    return this.saved(userId);
  }

  async list(query: VenueListQuery) {
    const hasPoint = query.lat !== undefined && query.lng !== undefined;
    if ((query.lat === undefined) !== (query.lng === undefined)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'lat and lng go together.', {
        lng: ['lat and lng go together'],
      });
    }
    if (!hasPoint && (query.sort === 'distance' || query.radiusKm !== undefined)) {
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        'Sorting or filtering by distance needs your location.',
        { sort: ['distance needs lat and lng'] },
      );
    }
    const offset = decodeOffset(query.cursor);
    const dist = hasPoint
      ? sql`2 * 6371000 * asin(least(1, sqrt(
            power(sin(radians((br.latitude::float8 - ${query.lat}::float8) / 2)), 2)
            + cos(radians(${query.lat}::float8)) * cos(radians(br.latitude::float8))
            * power(sin(radians((br.longitude::float8 - ${query.lng}::float8) / 2)), 2))))`
      : sql`NULL::float8`;
    const branchFilter = sql.join(
      [
        sql`br.business_id = b.id`,
        sql`br.status = 'active'`,
        sql`e.enabled`,
        query.emirate ? sql`br.emirate_code = ${query.emirate}` : sql`TRUE`,
        query.area ? sql`br.area ILIKE ${escapeLike(query.area)}` : sql`TRUE`,
        query.category
          ? sql`EXISTS (SELECT 1 FROM branch_services bs JOIN services sv ON sv.id = bs.service_id
                 WHERE bs.branch_id = br.id AND sv.status = 'active' AND sv.category_id = ${query.category})`
          : sql`TRUE`,
      ],
      sql` AND `,
    );
    const like = query.q ? escapeLike(query.q) : null;
    const order = {
      distance: sql`nb.distance ASC NULLS LAST, b.id`,
      rating: sql`coalesce(rv.sum::numeric / nullif(rv.n, 0), 0) DESC, coalesce(rv.n, 0) DESC, b.id`,
      name: sql`coalesce(sf.live_name, b.display_name)->>'en', b.id`,
    }[query.sort];
    const rows = await sql<{
      business_id: string;
      name: Localized;
      logo: string | null;
      branch_id: string;
      branch_name: Localized;
      emirate_code: string;
      area: string;
      distance: number | null;
      branch_count: string;
      service_count: string;
      home: boolean;
      rv_sum: string | null;
      rv_n: string | null;
    }>`
      SELECT b.id AS business_id, coalesce(sf.live_name, b.display_name) AS name,
             sf.live_logo_media_id AS logo, nb.id AS branch_id, nb.name AS branch_name,
             nb.emirate_code, nb.area, nb.distance,
             (SELECT count(*) FROM branches br JOIN emirates e ON e.code = br.emirate_code
               WHERE ${branchFilter}) AS branch_count,
             (SELECT count(*) FROM services sv WHERE sv.business_id = b.id AND sv.status = 'active')
               AS service_count,
             EXISTS (SELECT 1 FROM home_service_profiles hp WHERE hp.business_id = b.id
                      AND hp.status = 'approved') AS home,
             rv.sum AS rv_sum, rv.n AS rv_n
        FROM businesses b
        JOIN storefronts sf ON sf.business_id = b.id
        JOIN LATERAL (
          SELECT br.id, br.name, br.emirate_code, br.area, ${dist} AS distance
            FROM branches br JOIN emirates e ON e.code = br.emirate_code
           WHERE ${branchFilter}
           ORDER BY ${dist} ASC NULLS LAST, br.created_at
           LIMIT 1
        ) nb ON TRUE
        LEFT JOIN LATERAL (
          SELECT sum(r.rating) AS sum, count(*) AS n FROM reviews r
           WHERE r.business_id = b.id AND r.target_type = 'booking' AND r.status = 'published'
        ) rv ON TRUE
       WHERE b.status = 'approved' AND sf.published_at IS NOT NULL
         AND EXISTS (SELECT 1 FROM business_modes m WHERE m.business_id = b.id
                      AND m.mode = 'services' AND m.status = 'active')
         ${query.radiusKm !== undefined ? sql`AND nb.distance <= ${query.radiusKm * 1000}` : sql``}
         ${like ? sql`AND (coalesce(sf.live_name, b.display_name)->>'en' ILIKE ${like} OR coalesce(sf.live_name, b.display_name)->>'ar' ILIKE ${like})` : sql``}
       ORDER BY ${order}
       LIMIT ${query.limit + 1} OFFSET ${offset}
    `.execute(this.db);
    const page = rows.rows.slice(0, query.limit);
    return {
      items: page.map((r) => ({
        businessId: r.business_id,
        name: r.name,
        logoMediaId: r.logo,
        branch: { id: r.branch_id, name: r.branch_name, emirateCode: r.emirate_code, area: r.area },
        branchCount: Number(r.branch_count),
        serviceCount: Number(r.service_count),
        homeVisits: r.home,
        ratingAverage:
          Number(r.rv_n ?? 0) > 0
            ? Math.round((Number(r.rv_sum) / Number(r.rv_n)) * 10) / 10
            : null,
        ratingCount: Number(r.rv_n ?? 0),
        distanceMetres: r.distance === null ? null : Math.round(Number(r.distance)),
      })),
      nextCursor: rows.rows.length > query.limit ? encodeOffset(offset + query.limit) : null,
    };
  }
}
