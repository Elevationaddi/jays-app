import { fils, formatAed } from '@jays/domain';
import type { MessageKey } from '@jays/i18n';
import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Platform analytics (audit of 15 Dec 2026): customers, shop, services, top businesses and
 * emirates, computed from the marketplace's own records. No analytics service or tracker.
 */
export default async function AnalyticsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/analytics');
  if (!admin.capabilities.includes('orders.view')) {
    return (
      <Shell locale={locale} admin={admin} current="analytics">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const range = {
    ...(DATE.test(params['from'] ?? '') ? { from: params['from'] } : {}),
    ...(DATE.test(params['to'] ?? '') ? { to: params['to'] } : {}),
  };
  let a: Awaited<ReturnType<typeof api.adminAnalytics>> | null = null;
  let error: string | undefined = params['error'];
  try {
    a = await api.adminAnalytics(range);
  } catch (e) {
    error = (e as { code?: string }).code ?? 'INTERNAL';
  }
  const nf = new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE');
  const pct = (v: number | null) =>
    v === null
      ? '—'
      : new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
          style: 'percent',
          maximumFractionDigits: 1,
        }).format(v);
  const m = (n: number) => formatAed(fils(n), locale);
  const max = a ? Math.max(1, ...a.signupsDaily.map((d) => d.value)) : 1;
  return (
    <Shell locale={locale} admin={admin} current="analytics">
      <PageHead title={tr('admin.analytics.title')} />
      <p className="muted">{tr('admin.analytics.intro')}</p>
      <ErrorAlert locale={locale} code={error} />
      {a ? (
        <>
          <form className="inline-form" method="get">
            <label htmlFor="from">{tr('dashboard.from')}</label>
            <input id="from" name="from" type="date" defaultValue={a.from} />
            <label htmlFor="to">{tr('dashboard.to')}</label>
            <input id="to" name="to" type="date" defaultValue={a.to} />
            <button className="btn secondary">{tr('dashboard.apply')}</button>
          </form>
          {(
            [
              [
                'admin.analytics.customers',
                [
                  ['admin.analytics.signups', nf.format(a.customers.signups)],
                  ['admin.analytics.buyers', nf.format(a.customers.buyers)],
                  ['admin.analytics.repeatBuyers', nf.format(a.customers.repeatBuyers)],
                ],
              ],
              [
                'admin.analytics.shop',
                [
                  ['admin.analytics.paidOrders', nf.format(a.shop.paidOrders)],
                  ['admin.analytics.averageOrder', m(a.shop.averageOrderFils)],
                  ['admin.analytics.deliveredShare', pct(a.shop.deliveredShare)],
                ],
              ],
              [
                'admin.analytics.services',
                [
                  ['admin.analytics.appointments', nf.format(a.services.appointments)],
                  ['admin.analytics.completed', nf.format(a.services.completed)],
                  ['admin.analytics.cancellationRate', pct(a.services.cancellationRate)],
                  ['admin.analytics.noShowRate', pct(a.services.noShowRate)],
                  ['admin.analytics.averageBooking', m(a.services.averageBookingFils)],
                ],
              ],
            ] as [MessageKey, [MessageKey, string][]][]
          ).map(([title, stats]) => (
            <section key={title} aria-labelledby={title} style={{ marginTop: 24 }}>
              <h2 id={title}>{tr(title)}</h2>
              <div className="stats">
                {stats.map(([k, v]) => (
                  <div key={k} className="card stat">
                    <span className="muted">{tr(k)}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
            </section>
          ))}
          <section className="card" style={{ marginTop: 24 }} aria-labelledby="signups-title">
            <h2 id="signups-title">{tr('admin.analytics.signupsDaily')}</h2>
            {a.signupsDaily.every((d) => d.value === 0) ? (
              <p className="muted">{tr('admin.analytics.empty')}</p>
            ) : (
              <div className="table-wrap panel flush">
                <table>
                  <caption className="sr-only">{tr('admin.analytics.signupsDaily')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{tr('admin.analytics.date')}</th>
                      <th scope="col">{tr('admin.analytics.signups')}</th>
                      <th scope="col" aria-hidden="true" />
                    </tr>
                  </thead>
                  <tbody>
                    {a.signupsDaily
                      .filter((d) => d.value > 0)
                      .map((d) => (
                        <tr key={d.date}>
                          <td>{d.date}</td>
                          <td>{nf.format(d.value)}</td>
                          <td aria-hidden="true" style={{ width: '50%' }}>
                            <meter min={0} max={max} value={d.value} style={{ width: '100%' }} />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="card" style={{ marginTop: 24 }} aria-labelledby="top-title">
            <h2 id="top-title">{tr('admin.analytics.topBusinesses')}</h2>
            {a.topBusinesses.length === 0 ? (
              <p className="muted">{tr('admin.analytics.empty')}</p>
            ) : (
              <div className="table-wrap panel flush">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{tr('admin.analytics.business')}</th>
                      <th scope="col">{tr('admin.analytics.sales')}</th>
                      <th scope="col">{tr('admin.analytics.gross')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.topBusinesses.map((b) => (
                      <tr key={b.businessId}>
                        <td>
                          <Link href={`/admin/businesses/${b.businessId}`}>{b.name[locale]}</Link>
                        </td>
                        <td>{nf.format(b.sales)}</td>
                        <td>{m(b.grossFils)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="card" style={{ marginTop: 24 }} aria-labelledby="emirate-title">
            <h2 id="emirate-title">{tr('admin.analytics.byEmirate')}</h2>
            {a.byEmirate.length === 0 ? (
              <p className="muted">{tr('admin.analytics.empty')}</p>
            ) : (
              <div className="table-wrap panel flush">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{tr('admin.analytics.emirate')}</th>
                      <th scope="col">{tr('admin.analytics.paidOrders')}</th>
                      <th scope="col">{tr('admin.analytics.appointments')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.byEmirate.map((e) => (
                      <tr key={e.emirate}>
                        <td>
                          {e.name?.[locale] ?? e.emirate}{' '}
                          <span className="muted ltr-inline">{e.emirate}</span>
                        </td>
                        <td>{nf.format(e.orders)}</td>
                        <td>{nf.format(e.appointments)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="muted" style={{ marginTop: 16 }}>
            {tr('admin.analytics.definitions')}
          </p>
        </>
      ) : null}
    </Shell>
  );
}
