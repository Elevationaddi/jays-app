import type { Db } from '@jays/db';
import { sql } from 'kysely';

/**
 * Whether migration 0040 (banner and review columns on ad_bookings) has been applied. On hosted
 * staging, migrations run only when the demo is reset, so a deploy can reach the API before its
 * migration does. Until then the advertising code reads and writes without those columns instead
 * of failing. A positive answer is kept; a negative one is checked again after a minute.
 */
let known = false;
let checkedAt = 0;

export async function hasAdReviewColumns(db: Db): Promise<boolean> {
  if (known) return true;
  const now = Date.now();
  if (checkedAt && now - checkedAt < 60_000) return false;
  const { rows } = await sql<{ ok: number }>`
    SELECT 1 AS ok FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'ad_bookings'
      AND column_name = 'review_status'`.execute(db);
  known = rows.length > 0;
  checkedAt = now;
  return known;
}

/** Tests only: forget the cached answer. */
export function resetAdSchemaCache() {
  known = false;
  checkedAt = 0;
}
