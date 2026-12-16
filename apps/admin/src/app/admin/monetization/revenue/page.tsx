import { fils, formatAed } from '@jays/domain';
import type { MessageKey } from '@jays/i18n';
import { ErrorAlert } from '../../../../components/ErrorAlert';
import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Platform revenue analytics (ADR-0049 section 8, C6): earned revenue by stream from the ledger,
 * collections from JOIE invoices, subscriptions and recurring value, add-ons and placements.
 * Needs `finance.view`. Money is simulated on staging.
 */
export default async function RevenuePage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/monetization/revenue');
  if (!admin.capabilities.includes('finance.view')) {
    return (
      <Shell locale={locale} admin={admin} current="monetization">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const range = {
    ...(DATE.test(params['from'] ?? '') ? { from: params['from'] } : {}),
    ...(DATE.test(params['to'] ?? '') ? { to: params['to'] } : {}),
  };
  let r: Awaited<ReturnType<typeof api.adminRevenue>> | null = null;
  let error: string | undefined = params['error'];
  try {
    r = await api.adminRevenue(range);
  } catch (e) {
    error = (e as { code?: string }).code ?? 'INTERNAL';
  }
  const nf = new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE');
  // Credits (upgrade proration, founding offer) are negative invoice lines; Money only holds
  // non-negative fils, so show them with a minus sign (P-BUG-011).
  const m = (n: number) => (n < 0 ? '\u2212' : '') + formatAed(fils(Math.abs(n)), locale);
  const stats = (title: MessageKey, items: [MessageKey, string][]) => (
    <section aria-labelledby={title} style={{ marginTop: 24 }}>
      <h2 id={title}>{tr(title)}</h2>
      <div className="stats">
        {items.map(([k, v]) => (
          <div key={k} className="card stat">
            <span className="muted">{tr(k)}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
    </section>
  );
  return (
    <Shell locale={locale} admin={admin} current="monetization">
      <PageHead title={tr('admin.revenue.title')} />
      <p className="muted">{tr('admin.revenue.intro')}</p>
      <ErrorAlert locale={locale} code={error} />
      {r ? (
        <>
          <form className="inline-form" method="get">
            <label htmlFor="from">{tr('dashboard.from')}</label>
            <input id="from" name="from" type="date" defaultValue={r.from} />
            <label htmlFor="to">{tr('dashboard.to')}</label>
            <input id="to" name="to" type="date" defaultValue={r.to} />
            <button className="btn secondary">{tr('dashboard.apply')}</button>
          </form>
          {stats('admin.revenue.earned', [
            ['admin.revenue.total', m(r.earned.totalFils)],
            ['admin.revenue.commission', m(r.earned.commissionFils)],
            ['admin.revenue.serviceFee', m(r.earned.serviceFeeFils)],
            ['admin.revenue.subscriptions', m(r.earned.subscriptionFils)],
            ['admin.revenue.advertising', m(r.earned.advertisingFils)],
          ])}
          {stats('admin.revenue.collected', [
            ['admin.revenue.net', m(r.collected.netFils)],
            ['admin.revenue.plans', m(r.collected.plansFils)],
            ['admin.revenue.addons', m(r.collected.addonsFils)],
            ['admin.revenue.advertising', m(r.collected.placementsFils)],
            ['admin.revenue.credits', m(r.collected.creditsFils)],
            ['admin.revenue.vat', m(r.collected.vatFils)],
            ['admin.revenue.refunded', m(r.collected.refundedFils)],
            ['admin.revenue.deferred', m(r.deferredFils)],
          ])}
          {stats('admin.revenue.subs', [
            ['admin.revenue.mrr', m(r.subscriptions.mrrFils)],
            ['admin.revenue.active', nf.format(r.subscriptions.active)],
            ['admin.revenue.pastDue', nf.format(r.subscriptions.pastDue)],
            ['admin.revenue.suspended', nf.format(r.subscriptions.suspended)],
            ['admin.revenue.pending', nf.format(r.subscriptions.pending)],
            ['admin.revenue.foundingOffer', nf.format(r.subscriptions.foundingOffer)],
            ['admin.revenue.started', nf.format(r.subscriptions.started)],
            ['admin.revenue.ended', nf.format(r.subscriptions.ended)],
          ])}
          {r.subscriptions.byPlan.length > 0 ? (
            <div className="table-wrap panel flush" style={{ marginTop: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>{tr('admin.revenue.plan')}</th>
                    <th>{tr('admin.revenue.running')}</th>
                    <th>{tr('admin.revenue.mrr')}</th>
                  </tr>
                </thead>
                <tbody>
                  {r.subscriptions.byPlan.map((p) => (
                    <tr key={p.planKey}>
                      <td>{p.name[locale]}</td>
                      <td>{nf.format(p.running)}</td>
                      <td>{m(p.mrrFils)}</td>
                    </tr>
                  ))}
                  {r.addons.map((a) => (
                    <tr key={a.productKey}>
                      <td>{a.name[locale]}</td>
                      <td>
                        {nf.format(a.units)} {tr('admin.revenue.units')}
                      </td>
                      <td />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {stats('admin.revenue.placements', [
            ['admin.revenue.placementsRunning', nf.format(r.placements.running)],
            ['admin.revenue.placementsScheduled', nf.format(r.placements.scheduled)],
            ['admin.revenue.impressions', nf.format(r.placements.impressions)],
            ['admin.revenue.clicks', nf.format(r.placements.clicks)],
          ])}
          {stats('admin.revenue.models', [
            ['admin.revenue.legacy', nf.format(r.pricingModels.legacyCommission)],
            ['admin.revenue.subscription', nf.format(r.pricingModels.subscription)],
          ])}
          <section aria-labelledby="rev-daily" style={{ marginTop: 24 }}>
            <h2 id="rev-daily">{tr('admin.revenue.daily')}</h2>
            <div className="table-wrap panel flush">
              <table>
                <thead>
                  <tr>
                    <th>{tr('admin.revenue.date')}</th>
                    <th>{tr('admin.revenue.commission')}</th>
                    <th>{tr('admin.revenue.serviceFee')}</th>
                    <th>{tr('admin.revenue.subscriptions')}</th>
                    <th>{tr('admin.revenue.advertising')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...r.daily].reverse().map((d) => (
                    <tr key={d.date}>
                      <td>{d.date}</td>
                      <td>{m(d.commissionFils)}</td>
                      <td>{m(d.serviceFeeFils)}</td>
                      <td>{m(d.subscriptionFils)}</td>
                      <td>{m(d.advertisingFils)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </Shell>
  );
}
