import type { Database } from '@jays/db';
import { type FeeRule, feeRuleFor } from '@jays/domain';
import { sql, type Transaction } from 'kysely';

/**
 * Commission change notices for every rule scope (ADR-0045). Called in the same transaction that
 * creates a fee rule. For each business the rule can reach, the rate in force just before the
 * rule takes effect is compared with the rate afterwards; only businesses whose rate actually
 * changes get a notice. Earnings keep the rate in force when they were captured, so a notice never
 * alters a past or existing transaction.
 *
 * - Business rule: that business, for its own rate in the mode.
 * - Category rule: businesses with listings in the category or its subcategories, unless the
 *   business has its own rule for that category.
 * - Platform rule: every approved business with that mode, unless its own default rule decides
 *   its rate.
 */
export async function createCommissionNotices(
  trx: Transaction<Database>,
  rule: {
    id: string;
    mode: 'shop' | 'services';
    businessId: string | null;
    categoryId: string | null;
    commissionBps: number;
    effectiveAt: Date;
    reason: string;
  },
  now: Date,
): Promise<number> {
  const scope = rule.businessId ? 'business' : rule.categoryId ? 'category' : 'platform';
  let businessIds: string[];
  if (rule.businessId) {
    businessIds = [rule.businessId];
  } else if (rule.categoryId) {
    const listings =
      rule.mode === 'shop'
        ? sql`SELECT business_id, coalesce(live_category_id, category_id) AS category_id FROM products`
        : sql`SELECT business_id, category_id FROM services`;
    const { rows } = await sql<{ business_id: string }>`
      WITH RECURSIVE tree AS (
        SELECT id FROM categories WHERE id = ${rule.categoryId}
        UNION ALL
        SELECT c.id FROM categories c JOIN tree t ON c.parent_id = t.id
      )
      SELECT DISTINCT l.business_id FROM (${listings}) l
      JOIN businesses b ON b.id = l.business_id
      WHERE l.category_id IN (SELECT id FROM tree) AND b.status = 'approved'`.execute(trx);
    businessIds = rows.map((r) => r.business_id);
  } else {
    const rows = await trx
      .selectFrom('business_modes as m')
      .innerJoin('businesses as b', 'b.id', 'm.business_id')
      .select('m.business_id')
      .where('m.mode', '=', rule.mode)
      .where('b.status', '=', 'approved')
      .execute();
    businessIds = rows.map((r) => r.business_id);
  }
  if (businessIds.length === 0) return 0;

  // The category path (the category and its parents) that the notice describes.
  let categoryPath: string[] = [];
  if (rule.categoryId) {
    const { rows } = await sql<{ id: string }>`
      WITH RECURSIVE up AS (
        SELECT id, parent_id, 0 AS depth FROM categories WHERE id = ${rule.categoryId}
        UNION ALL
        SELECT c.id, c.parent_id, up.depth + 1 FROM categories c JOIN up ON c.id = up.parent_id
      )
      SELECT id FROM up ORDER BY depth`.execute(trx);
    categoryPath = rows.map((r) => r.id);
  }

  const rows = await trx
    .selectFrom('fee_rules')
    .select(['id', 'mode', 'business_id', 'category_id', 'commission_bps', 'effective_at'])
    .where('mode', '=', rule.mode)
    .where((eb) => eb.or([eb('business_id', 'is', null), eb('business_id', 'in', businessIds)]))
    .execute();
  const all: FeeRule[] = rows.map((r) => ({
    id: r.id,
    mode: r.mode,
    businessId: r.business_id,
    categoryId: r.category_id,
    commissionBps: r.commission_bps,
    effectiveAt: r.effective_at,
  }));
  const before = all.filter((r) => r.id !== rule.id);
  const justBefore = new Date(rule.effectiveAt.getTime() - 1);

  const notices: {
    business_id: string;
    previous_bps: number | null;
    new_bps: number;
  }[] = [];
  for (const businessId of businessIds) {
    const prev = feeRuleFor(before, rule.mode, businessId, justBefore, categoryPath);
    const next = feeRuleFor(all, rule.mode, businessId, rule.effectiveAt, categoryPath);
    // Only the new rule changes anything; a business decided by another rule gets no notice.
    if (!next || next.id !== rule.id) continue;
    if (prev && prev.commissionBps === next.commissionBps) continue;
    notices.push({
      business_id: businessId,
      previous_bps: prev?.commissionBps ?? null,
      new_bps: next.commissionBps,
    });
  }
  if (notices.length === 0) return 0;

  const inserted = await trx
    .insertInto('commission_notices')
    .values(
      notices.map((n) => ({
        fee_rule_id: rule.id,
        business_id: n.business_id,
        mode: rule.mode,
        scope,
        category_id: rule.categoryId,
        previous_bps: n.previous_bps,
        new_bps: n.new_bps,
        effective_at: rule.effectiveAt,
        reason: rule.reason,
      })),
    )
    .returning(['id', 'business_id'])
    .execute();
  await trx
    .insertInto('outbox')
    .values(
      inserted.map((n) => ({
        event_type: 'commission.notice',
        payload: JSON.stringify({ noticeId: n.id, businessId: n.business_id }),
        available_at: now,
      })),
    )
    .execute();
  return inserted.length;
}
