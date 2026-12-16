import { Inject, Injectable } from '@nestjs/common';
import type { PlatformRevenue, RevenueQuery } from '@jays/contracts';
import type { Db } from '@jays/db';
import { sql } from 'kysely';
import { resolveRange } from '../aftercare/dashboards.service.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { DB } from '../common/tokens.js';
import { addonPrice, planPrice } from './subscription-lifecycle.js';

const STREAMS = {
  platform_commission: 'commissionFils',
  platform_service_fee: 'serviceFeeFils',
  subscription_revenue: 'subscriptionFils',
  advertising_revenue: 'advertisingFils',
} as const;
type Stream = (typeof STREAMS)[keyof typeof STREAMS];
const num = (v: unknown) => Number(v ?? 0);

/**
 * Platform revenue analytics (ADR-0049 section 8, C6). Earned revenue comes from the ledger, so
 * it matches finance exactly; collections come from paid JOIE invoices; subscription counts and
 * recurring value come from the subscriptions themselves. Nothing is cached.
 */
@Injectable()
export class RevenueService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async revenue(query: RevenueQuery): Promise<PlatformRevenue> {
    const now = this.clock.now();
    const r = resolveRange(query, now);
    const accounts = Object.keys(STREAMS) as (keyof typeof STREAMS)[];

    const [earned, lines, invoices, refunds, deferred, subs, started, ended, items, ads, models] =
      await Promise.all([
        this.db
          .selectFrom('ledger_entries as e')
          .innerJoin('ledger_transactions as t', 't.id', 'e.transaction_id')
          .select([
            'e.account',
            sql<string>`to_char(t.occurred_at AT TIME ZONE 'Asia/Dubai', 'YYYY-MM-DD')`.as('day'),
            sql<string>`sum(e.credit_fils - e.debit_fils)`.as('fils'),
          ])
          .where('e.account', 'in', accounts)
          .where('t.occurred_at', '>=', r.start)
          .where('t.occurred_at', '<', r.end)
          .groupBy(['e.account', 'day'])
          .execute(),
        this.db
          .selectFrom('billing_invoice_lines as l')
          .innerJoin('billing_invoices as i', 'i.id', 'l.invoice_id')
          .select(['l.kind', sql<string>`sum(l.amount_fils)`.as('fils')])
          .where('i.status', '=', 'paid')
          .where('i.paid_at', '>=', r.start)
          .where('i.paid_at', '<', r.end)
          .groupBy('l.kind')
          .execute(),
        this.db
          .selectFrom('billing_invoices')
          .select([
            sql<string>`coalesce(sum(net_fils), 0)`.as('net'),
            sql<string>`coalesce(sum(vat_fils), 0)`.as('vat'),
          ])
          .where('status', '=', 'paid')
          .where('paid_at', '>=', r.start)
          .where('paid_at', '<', r.end)
          .executeTakeFirstOrThrow(),
        this.db
          .selectFrom('billing_refunds')
          .select(sql<string>`coalesce(sum(net_fils), 0)`.as('fils'))
          .where('status', '!=', 'failed')
          .where('created_at', '>=', r.start)
          .where('created_at', '<', r.end)
          .executeTakeFirstOrThrow(),
        this.db
          .selectFrom('ledger_entries as e')
          .innerJoin('ledger_transactions as t', 't.id', 'e.transaction_id')
          .select(sql<string>`coalesce(sum(e.credit_fils - e.debit_fils), 0)`.as('fils'))
          .where('e.account', '=', 'deferred_revenue')
          .where('t.occurred_at', '<', r.end)
          .executeTakeFirstOrThrow(),
        this.db
          .selectFrom('business_subscriptions')
          .select(['id', 'plan_key', 'billing_interval', 'status', 'founding_offer'])
          .where('status', 'in', ['pending', 'active', 'past_due', 'suspended'])
          .execute(),
        this.db
          .selectFrom('business_subscriptions')
          .select(sql<string>`count(*)`.as('n'))
          .where('started_at', '>=', r.start)
          .where('started_at', '<', r.end)
          .executeTakeFirstOrThrow(),
        this.db
          .selectFrom('business_subscriptions')
          .select(sql<string>`count(*)`.as('n'))
          .where('status', '=', 'canceled')
          .where('ended_at', '>=', r.start)
          .where('ended_at', '<', r.end)
          .executeTakeFirstOrThrow(),
        this.db
          .selectFrom('subscription_items as si')
          .innerJoin('business_subscriptions as s', 's.id', 'si.subscription_id')
          .innerJoin('billing_products as p', 'p.key', 'si.product_key')
          .select([
            'si.product_key',
            'p.name_en',
            'p.name_ar',
            sql<string>`sum(si.quantity)`.as('units'),
          ])
          .where('si.status', '=', 'active')
          .where('s.status', 'in', ['active', 'past_due'])
          .groupBy(['si.product_key', 'p.name_en', 'p.name_ar'])
          .execute(),
        this.db
          .selectFrom('ad_bookings as ab')
          .select([
            sql<string>`count(*) FILTER (WHERE ab.starts_at <= ${now} AND ab.ends_at > ${now})`.as(
              'running',
            ),
            sql<string>`count(*) FILTER (WHERE ab.starts_at > ${now})`.as('scheduled'),
            sql<string>`coalesce((SELECT sum(impressions) FROM ad_daily_stats WHERE day BETWEEN ${r.from}::date AND ${r.to}::date), 0)`.as(
              'impressions',
            ),
            sql<string>`coalesce((SELECT sum(clicks) FROM ad_daily_stats WHERE day BETWEEN ${r.from}::date AND ${r.to}::date), 0)`.as(
              'clicks',
            ),
          ])
          .where('ab.status', '=', 'booked')
          .executeTakeFirstOrThrow(),
        sql<{ model: string; n: string }>`
          SELECT coalesce(m.model, 'legacy_commission') AS model, count(*) AS n
          FROM businesses b
          LEFT JOIN LATERAL (
            SELECT model FROM business_pricing_models
            WHERE business_id = b.id AND effective_at <= ${now}
            ORDER BY effective_at DESC, created_at DESC LIMIT 1
          ) m ON true
          WHERE b.status = 'approved'
          GROUP BY 1`.execute(this.db),
      ]);

    const byStream = (stream: Stream, day?: string) =>
      earned
        .filter((e) => STREAMS[e.account as keyof typeof STREAMS] === stream)
        .filter((e) => day === undefined || e.day === day)
        .reduce((sum, e) => sum + num(e.fils), 0);
    const line = (...kinds: string[]) =>
      lines.filter((l) => kinds.includes(l.kind)).reduce((sum, l) => sum + num(l.fils), 0);

    // Recurring value at today's list prices: plans (annual / 12) plus running add-ons.
    const byPlan = new Map<
      string,
      { planKey: string; name: { en: string; ar: string }; running: number; mrrFils: number }
    >();
    const running = subs.filter((s) => s.status === 'active' || s.status === 'past_due');
    for (const s of running) {
      const price = await planPrice(this.db, s.plan_key, s.billing_interval, now);
      const monthly = price
        ? Math.round(s.billing_interval === 'year' ? price.amountFils / 12 : price.amountFils)
        : 0;
      const row = byPlan.get(s.plan_key) ?? {
        planKey: s.plan_key,
        name: price?.name ?? { en: s.plan_key, ar: s.plan_key },
        running: 0,
        mrrFils: 0,
      };
      row.running += 1;
      row.mrrFils += monthly;
      byPlan.set(s.plan_key, row);
    }
    let addonMrr = 0;
    for (const it of items) {
      const price = await addonPrice(this.db, it.product_key, now);
      if (price) addonMrr += price.unitFils * num(it.units);
    }
    const plans = [...byPlan.values()].sort((a, b) => b.mrrFils - a.mrrFils);
    const count = (status: string) => subs.filter((s) => s.status === status).length;
    const model = (m: string) => num(models.rows.find((x) => x.model === m)?.n);

    const e = {
      commissionFils: byStream('commissionFils'),
      serviceFeeFils: byStream('serviceFeeFils'),
      subscriptionFils: byStream('subscriptionFils'),
      advertisingFils: byStream('advertisingFils'),
    };
    return {
      from: r.from,
      to: r.to,
      earned: { ...e, totalFils: Object.values(e).reduce((a, b) => a + b, 0) },
      collected: {
        plansFils: line('plan'),
        addonsFils: line('addon'),
        placementsFils: line('ad'),
        creditsFils: line('upgrade_credit', 'founding_offer'),
        netFils: num(invoices.net),
        vatFils: num(invoices.vat),
        refundedFils: num(refunds.fils),
      },
      deferredFils: num(deferred.fils),
      subscriptions: {
        active: count('active'),
        pastDue: count('past_due'),
        suspended: count('suspended'),
        pending: count('pending'),
        foundingOffer: running.filter((s) => s.founding_offer).length,
        started: num(started.n),
        ended: num(ended.n),
        mrrFils: plans.reduce((a, p) => a + p.mrrFils, 0) + addonMrr,
        byPlan: plans,
      },
      addons: items.map((it) => ({
        productKey: it.product_key,
        name: { en: it.name_en, ar: it.name_ar },
        units: num(it.units),
      })),
      placements: {
        running: num(ads.running),
        scheduled: num(ads.scheduled),
        impressions: num(ads.impressions),
        clicks: num(ads.clicks),
      },
      pricingModels: {
        legacyCommission: model('legacy_commission'),
        subscription: model('subscription'),
      },
      daily: r.dates.map((date) => ({
        date,
        commissionFils: byStream('commissionFils', date),
        serviceFeeFils: byStream('serviceFeeFils', date),
        subscriptionFils: byStream('subscriptionFils', date),
        advertisingFils: byStream('advertisingFils', date),
      })),
    };
  }
}
