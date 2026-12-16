import type { MessageKey } from '@jays/i18n';
import { fils, formatAed } from '@jays/domain';
import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ['payments', 'refunds', 'payouts', 'orders', 'bookings'] as const;

/**
 * Platform dashboard (docs/04-admin.md; metric definitions in ADR-0016). Figures need
 * `orders.view`; exports need `exports.run`. Everyone sees their own account card.
 */
/** "finance.reconciliation_started" reads as "Finance reconciliation started" in the activity feed. */
function readable(action: string): string {
  const words = action.replace(/[._:]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export default async function DashboardPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/dashboard');
  const can = (c: (typeof admin.capabilities)[number]) => admin.capabilities.includes(c);
  const range = {
    ...(DATE.test(params['from'] ?? '') ? { from: params['from'] } : {}),
    ...(DATE.test(params['to'] ?? '') ? { to: params['to'] } : {}),
  };
  const [d, usage, audit] = await Promise.all([
    can('orders.view') ? api.adminDashboard(range) : null,
    can('operations.manage') ? api.adminUsage() : null,
    can('audit.view') ? api.auditLogs({ limit: 8 }).catch(() => null) : null,
  ]);
  const day = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const stamp = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const dayOf = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));
  const mb = (n: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', { maximumFractionDigits: 1 }).format(
      n / (1024 * 1024),
    );
  const num = (n: number) => new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE').format(n);
  const m = (n: number) => formatAed(fils(n), locale);
  const max = d ? Math.max(1, ...d.daily.map((x) => x.shop + x.services)) : 1;
  const meters: [
    MessageKey,
    { used: number; limit: number },
    (n: number) => string,
    MessageKey | null,
  ][] = usage
    ? [
        ['admin.usage.database', usage.databaseBytes, mb, 'admin.usage.mb'],
        ['admin.usage.storage', usage.storageBytes, mb, 'admin.usage.mb'],
        ...(usage.emailActive
          ? ([
              ['admin.usage.emailsToday', usage.emailsToday, num, null],
              ['admin.usage.emailsMonth', usage.emailsThisMonth, num, null],
            ] as [MessageKey, { used: number; limit: number }, (n: number) => string, null][])
          : []),
      ]
    : [];
  const usagePanel = usage ? (
    <section className="panel" aria-labelledby="usage-title">
      <h2 id="usage-title" className="panel-title">
        {tr('admin.usage.title')}
      </h2>
      <p className="muted panel-intro">{tr('admin.usage.intro')}</p>
      <ul className="meter-rows">
        {meters.map(([k, meter, fmt, unit]) => {
          const share = meter.limit > 0 ? meter.used / meter.limit : 0;
          return (
            <li key={k} className={share >= usage.warnAt ? 'attention' : undefined}>
              <span>{tr(k)}</span>
              <span className="ltr">
                {fmt(meter.used)} / {fmt(meter.limit)}
                {unit ? ` ${tr(unit)}` : ''}
              </span>
              <meter min={0} max={1} high={usage.warnAt} value={Math.min(1, share)} />
            </li>
          );
        })}
        {usage.emailActive ? null : (
          <>
            <li>
              <span>{tr('admin.usage.inAppToday')}</span>
              <span>{num(usage.inAppToday)}</span>
            </li>
            <li>
              <span>{tr('admin.usage.inAppMonth')}</span>
              <span>{num(usage.inAppThisMonth)}</span>
            </li>
          </>
        )}
      </ul>
      {usage.emailActive ? null : <p className="muted panel-note">{tr('admin.usage.noEmail')}</p>}
    </section>
  ) : null;
  const exportsPanel = can('exports.run') ? (
    <section className="panel" aria-labelledby="exports-title">
      <h2 id="exports-title" className="panel-title">
        {tr('admin.exports.title')}
      </h2>
      <p className="muted panel-intro">{tr('admin.exports.intro')}</p>
      <div className="chip-links">
        {KINDS.map((k) => (
          <a
            key={k}
            className="btn secondary compact"
            href={`/admin/exports/${k}?from=${d?.from ?? params['from'] ?? ''}&to=${d?.to ?? params['to'] ?? ''}`}
          >
            {tr(`admin.exports.${k}`)}
          </a>
        ))}
      </div>
    </section>
  ) : null;
  const attention: [MessageKey, number, string, string | null][] = d
    ? [
        ['admin.dash.pendingVerification', d.pendingVerification, '/admin/businesses', null],
        [
          'admin.dash.openTickets',
          d.openTickets,
          '/admin/support',
          d.overdueTickets > 0 ? tr('joie.adash.overdue', { n: d.overdueTickets }) : null,
        ],
        ['admin.dash.openDisputes', d.openDisputes, '/admin/finance/disputes', null],
        ['admin.dash.payoutExceptions', d.payoutExceptions, '/admin/finance/payouts', null],
        ['admin.dash.reportedReviews', d.reportedReviews, '/admin/reviews', null],
        ['admin.dash.failedNotifications', d.failedNotifications, '/admin/notifications', null],
      ]
    : [];
  return (
    <Shell locale={locale} admin={admin} current="dashboard">
      <PageHead
        title={tr('admin.dashboard.title')}
        subtitle={d ? tr('joie.adash.subtitle', { from: dayOf(d.from), to: dayOf(d.to) }) : null}
        actions={
          d ? (
            <form className="range-form" method="get">
              <label className="sr-only" htmlFor="from">
                {tr('dashboard.from')}
              </label>
              <input id="from" name="from" type="date" defaultValue={d.from} />
              <span aria-hidden="true">–</span>
              <label className="sr-only" htmlFor="to">
                {tr('dashboard.to')}
              </label>
              <input id="to" name="to" type="date" defaultValue={d.to} />
              <button className="btn secondary compact">{tr('joie.adash.apply')}</button>
            </form>
          ) : null
        }
      />
      <ErrorAlert locale={locale} code={params['error']} />
      {d ? (
        <>
          <div className="kpi-grid six" aria-label={tr('admin.dash.openWork')}>
            {attention.map(([k, v, href, sub]) => (
              <Link key={k} href={href} className={`kpi${v > 0 ? ' warm' : ''}`}>
                <div className="kpi-label">{tr(k)}</div>
                <div className="kpi-value">{num(v)}</div>
                {sub ? <div className="kpi-sub warn">{sub}</div> : null}
              </Link>
            ))}
          </div>
          <div className="panel-grid wide-left">
            <div className="panel-stack">
              <section aria-labelledby="period-title">
                <h2 id="period-title" className="section-label">
                  {tr('joie.adash.period')} · {dayOf(d.from)} – {dayOf(d.to)}
                </h2>
                <div className="kpi-grid four">
                  {(
                    [
                      ['admin.dash.gmvShop', m(d.gmvFils.shop)],
                      ['admin.dash.gmvServices', m(d.gmvFils.services)],
                      ['dashboard.refunds', m(d.refundsFils)],
                      ['admin.dash.commission', m(d.commissionFils)],
                      ['admin.dash.orders', num(d.orders)],
                      ['dashboard.bookings', num(d.bookings)],
                      ['admin.dash.activeMerchants', num(d.activeMerchants)],
                      ['admin.dash.newAccounts', num(d.newCustomers)],
                    ] as [MessageKey, string][]
                  ).map(([k, v]) => (
                    <div key={k} className="kpi">
                      <div className="kpi-label">{tr(k)}</div>
                      <div className="kpi-value">{v}</div>
                    </div>
                  ))}
                </div>
              </section>
              <figure className="panel chart-panel">
                <figcaption className="panel-title">{tr('admin.dash.daily')}</figcaption>
                <div className="stack-chart" aria-hidden="true">
                  {d.daily.map((x) => (
                    <span key={x.date} title={`${x.date}: ${m(x.shop)} + ${m(x.services)}`}>
                      <i className="svc" style={{ height: `${(x.services / max) * 100}%` }} />
                      <i className="shop" style={{ height: `${(x.shop / max) * 100}%` }} />
                    </span>
                  ))}
                </div>
                <div className="bar-legend">
                  <span>{d.daily[0] ? dayOf(d.daily[0].date) : ''}</span>
                  <span>
                    <i className="dot shop" /> {tr('joie.adash.shop')} · <i className="dot svc" />{' '}
                    {tr('joie.adash.services')}
                  </span>
                  <span>{d.daily.length ? dayOf(d.daily[d.daily.length - 1]!.date) : ''}</span>
                </div>
                <table className="sr-only">
                  <tbody>
                    {d.daily.map((x) => (
                      <tr key={x.date}>
                        <th scope="row">{x.date}</th>
                        <td>{m(x.shop)}</td>
                        <td>{m(x.services)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </figure>
              {audit ? (
                <section className="panel flush" aria-labelledby="activity-title">
                  <div className="panel-head">
                    <h2 id="activity-title" className="panel-title">
                      {tr('joie.adash.activity')}
                    </h2>
                    <Link href="/admin/security">{tr('joie.adash.auditLog')}</Link>
                  </div>
                  {audit.items.length === 0 ? (
                    <p className="muted panel-body">{tr('joie.adash.noActivity')}</p>
                  ) : (
                    <ul className="table-list bare">
                      {audit.items.map((a) => (
                        <li key={a.id} className="table-row">
                          <span className="muted row-date">
                            {stamp.format(new Date(a.createdAt))}
                          </span>
                          <span className="row-main">
                            <span className={locale === 'en' ? undefined : 'ltr'}>
                              {locale === 'en' ? readable(a.action) : a.action}
                            </span>
                            <span className="muted">
                              {tr(`joie.adash.actor.${a.actorType}`)}
                              {a.reason ? ` · ${a.reason}` : ''}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ) : null}
              <p className="muted panel-note">{tr('dashboard.definitions')}</p>
            </div>
            <div className="panel-stack">
              {usagePanel}
              {exportsPanel}
              <section className="panel" aria-labelledby="account-title">
                <h2 id="account-title" className="panel-title">
                  {tr('joie.adash.account')}
                </h2>
                <strong>{admin.displayName}</strong>
                <div className="muted ltr">{admin.email}</div>
                <div className="muted">
                  {admin.roles.map((r) => tr(`role.${r}`)).join(locale === 'ar' ? '، ' : ', ')}
                </div>
              </section>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="alert info">{tr('admin.dashboard.note')}</div>
          <div className="panel-stack" style={{ maxWidth: 560 }}>
            {usagePanel}
            <section className="panel">
              <h2 className="panel-title">{tr('joie.adash.account')}</h2>
              <strong>{admin.displayName}</strong>
              <div className="muted ltr">{admin.email}</div>
              <div className="muted">
                {admin.roles.map((r) => tr(`role.${r}`)).join(locale === 'ar' ? '، ' : ', ')}
              </div>
            </section>
          </div>
        </>
      )}
    </Shell>
  );
}
