import type { BusinessDashboard, MerchantBooking } from '@jays/contracts';
import { DEFAULT_TIMEZONE, addDays, localDateOf } from '@jays/domain';
import type { MessageKey } from '@jays/i18n';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { WORKSPACE_MODE_COOKIE, resolveMode } from '../../../../lib/workspace';

type Search = Promise<Record<string, string | undefined>>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BAR_DAYS = 14;

/** Runs an optional panel query; a panel the member may not see is left out, not an error. */
async function optional<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

/** The last two weeks as bars, today in rosewood; the figures are also a table for screen readers. */
function Bars({
  points,
  label,
  format,
  first,
  last,
}: {
  points: BusinessDashboard['services' | 'shop'] extends infer S
    ? S extends { daily: infer D }
      ? D
      : never
    : never;
  label: string;
  format: (n: number) => string;
  first: string;
  last: string;
}) {
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <>
      <div className="bar-chart" aria-hidden="true">
        {points.map((p) => (
          <span
            key={p.date}
            title={`${p.date}: ${format(p.value)}`}
            style={{ height: `${Math.max(2, (p.value / max) * 100)}%` }}
          />
        ))}
      </div>
      <div className="bar-legend" aria-hidden="true">
        <span>{first}</span>
        <span>{label}</span>
        <span>{last}</span>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{p.date}</th>
              <td>{format(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/**
 * Business dashboard, rebuilt to the approved JOIE prototype B-08 (docs/design-rebuild): four
 * KPI tiles, today's appointments (Manage Services) or recent orders (Manage Products), a "Needs
 * attention" panel and the next payout with completed revenue per day. Every figure comes from
 * the API (metric definitions in ADR-0016); a panel the member's role cannot see is left out.
 */
export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Search;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const path = `/business/${businessId}/dashboard`;
  const frame = { locale, business, tab: 'dashboard' as const, path, title: tr('dashboard.title') };
  const caps = business.myCapabilities;
  if (!caps.includes('dashboard.view')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const mode = resolveMode(
    'dashboard',
    business.modes,
    (await cookies()).get(WORKSPACE_MODE_COOKIE)?.value,
  );
  const range = {
    ...(DATE.test(query['from'] ?? '') ? { from: query['from'] } : {}),
    ...(DATE.test(query['to'] ?? '') ? { to: query['to'] } : {}),
  };
  const api = await serverApi();
  const today = localDateOf(new Date(), DEFAULT_TIMEZONE);
  const seesAppointments =
    caps.includes('appointments.view_all') || caps.includes('appointments.view_own');
  const services = mode === 'services';
  const [d, finance, todays, upcoming, orders, reviews, staff] = await Promise.all([
    api.businessDashboard(businessId, range),
    caps.includes('finance.view') ? optional(() => api.financeSummary(businessId)) : null,
    services && seesAppointments
      ? optional(() => api.calendar(businessId, { from: today, to: today, limit: 200 }))
      : null,
    services && seesAppointments
      ? optional(() =>
          api.calendar(businessId, { from: today, to: addDays(today, 30), limit: 200 }),
        )
      : null,
    !services ? optional(() => api.merchantOrders(businessId, { limit: 5 })) : null,
    optional(() => api.businessReviews(businessId, { limit: 100 })),
    services ? optional(() => api.staff(businessId)) : null,
  ]);
  const m = (n: number) => money(n, locale);
  const lang = locale === 'ar' ? 'ar-AE' : 'en-AE';
  const timeFmt = new Intl.DateTimeFormat(lang, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: DEFAULT_TIMEZONE,
  });
  const dayFmt = new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeZone: DEFAULT_TIMEZONE });
  const shortFmt = new Intl.DateTimeFormat(lang, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const dateFmt = new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeZone: DEFAULT_TIMEZONE,
  });

  const active = (b: MerchantBooking) => b.status !== 'canceled' && b.status !== 'expired';
  const live = (b: MerchantBooking) => ['held', 'confirmed', 'checked_in'].includes(b.status);
  const todayRows = (todays?.items ?? []).filter(active).slice(0, 8);
  const upcomingLive = (upcoming?.items ?? []).filter(live);
  const unanswered = (reviews?.items ?? []).filter(
    (r) => r.status === 'published' && r.replies.length === 0,
  ).length;

  type Kpi = { label: string; value: string; sub: string; tone?: 'good' | 'warn' | undefined };
  const kpis: Kpi[] = [];
  if (services && d.services) {
    kpis.push(
      {
        label: tr('joie.dash.svcRevenue'),
        value: m(d.services.revenueFils),
        sub: tr('joie.dash.completedN', { n: d.services.completed }),
        tone: 'good',
      },
      ...(upcoming
        ? [
            {
              label: tr('joie.dash.upcoming'),
              value: String(upcomingLive.length),
              sub: tr('joie.dash.upcomingSub', {
                today: todayRows.filter(live).length,
                home: upcomingLive.filter((b) => b.location === 'home').length,
              }),
            },
          ]
        : []),
      {
        label: tr('dashboard.occupancy'),
        value: d.services.occupancy === null ? '—' : `${Math.round(d.services.occupancy * 100)}%`,
        sub: tr('joie.dash.occupancySub'),
      },
    );
  }
  if (!services && d.shop) {
    const open = d.shop.orders.paid + d.shop.orders.processing;
    const orderCount = Object.values(d.shop.orders).reduce((a, b) => a + b, 0);
    kpis.push(
      {
        label: tr('joie.dash.productSales'),
        value: m(d.shop.grossSalesFils),
        sub: tr('joie.dash.ordersN', { n: orderCount }),
        tone: 'good',
      },
      {
        label: tr('joie.dash.openOrders'),
        value: String(open),
        sub: tr('joie.dash.openOrdersSub'),
      },
      {
        label: tr('joie.dash.lowStock'),
        value: String(d.shop.lowStock.length),
        sub:
          d.shop.lowStock
            .slice(0, 2)
            .map((v) => v.title[locale])
            .join(', ') || tr('dashboard.noLowStock'),
        tone: d.shop.lowStock.length ? 'warn' : undefined,
      },
    );
  }
  if (finance) {
    kpis.push({
      label: tr('joie.dash.nextPayout'),
      value: m(finance.eligibleFils),
      sub: tr('joie.dash.payoutSub'),
    });
  }

  type Attention = { label: MessageKey; value: string; href: string };
  const attention: Attention[] = [];
  if (unanswered) {
    attention.push({
      label: 'joie.dash.attnReviews',
      value: String(unanswered),
      href: `/business/${businessId}/reviews`,
    });
  }
  if (services) {
    const awaiting = upcomingLive.filter((b) => b.status === 'held').length;
    const noShifts = (staff ?? []).filter(
      (s) => s.status === 'active' && s.shifts.length === 0,
    ).length;
    if (noShifts) {
      attention.push({
        label: 'joie.dash.attnNoShifts',
        value: String(noShifts),
        href: `/business/${businessId}/staff`,
      });
    }
    if (awaiting) {
      attention.push({
        label: 'joie.dash.attnAwaiting',
        value: String(awaiting),
        href: `/business/${businessId}/calendar`,
      });
    }
  } else if (d.shop) {
    const toShip = d.shop.orders.paid + d.shop.orders.processing;
    if (toShip) {
      attention.push({
        label: 'joie.dash.attnToShip',
        value: String(toShip),
        href: `/business/${businessId}/orders`,
      });
    }
    if (d.shop.openReturns) {
      attention.push({
        label: 'joie.dash.attnReturns',
        value: String(d.shop.openReturns),
        href: `/business/${businessId}/returns`,
      });
    }
  }
  if (finance?.onHold) {
    attention.push({
      label: 'joie.dash.attnHold',
      value: finance.holdReason ?? '',
      href: `/business/${businessId}/finance`,
    });
  }
  if (finance?.openDisputes) {
    attention.push({
      label: 'joie.dash.attnDisputes',
      value: String(finance.openDisputes),
      href: `/business/${businessId}/finance`,
    });
  }

  const daily = (services ? d.services?.daily : d.shop?.daily) ?? [];
  const bars = daily.slice(-BAR_DAYS);
  const modeLabel = tr(`business.mode.${mode}`);
  const canStatement = caps.includes('finance.view');

  const actions = (
    <form method="get">
      <span className="range-pill">
        <label className="sr-only" htmlFor="from">
          {tr('dashboard.from')}
        </label>
        <input id="from" name="from" type="date" defaultValue={d.from} />
        <span aria-hidden="true">–</span>
        <label className="sr-only" htmlFor="to">
          {tr('dashboard.to')}
        </label>
        <input id="to" name="to" type="date" defaultValue={d.to} />
      </span>
      <button className="btn secondary compact">{tr('dashboard.apply')}</button>
      {canStatement ? (
        <a
          className="btn secondary compact"
          href={`/business/${businessId}/finance/statement?from=${d.from}&to=${d.to}`}
        >
          {tr('dashboard.statement')}
        </a>
      ) : null}
    </form>
  );

  return (
    <Workspace
      {...frame}
      subtitle={`${dayFmt.format(new Date())} · ${modeLabel}`}
      actions={actions}
      error={query['error']}
    >
      {!d.shop && !d.services ? <p className="muted">{tr('dashboard.noModes')}</p> : null}
      {kpis.length ? (
        <div className="kpi-grid">
          {kpis.map((k) => (
            <div key={k.label} className="kpi">
              <div className="kpi-label">{k.label}</div>
              <div className="kpi-value">{k.value}</div>
              <div className={`kpi-sub${k.tone ? ` ${k.tone}` : ''}`}>{k.sub}</div>
            </div>
          ))}
        </div>
      ) : null}
      <div className="panel-grid">
        {services && todays ? (
          <section className="panel" aria-labelledby="list-title">
            <div className="panel-head">
              <h2 id="list-title">{tr('joie.dash.todayAppts')}</h2>
              <Link href={`/business/${businessId}/calendar`}>{tr('joie.dash.openCalendar')}</Link>
            </div>
            {todayRows.length === 0 ? (
              <p className="muted">{tr('joie.dash.noAppts')}</p>
            ) : (
              todayRows.map((b) => (
                <Link key={b.id} className="lrow" href={`/business/${businessId}/calendar/${b.id}`}>
                  <span className="lrow-a ltr-inline">{timeFmt.format(new Date(b.startAt))}</span>
                  <span className="lrow-main">
                    <span style={{ display: 'block' }}>
                      {b.service.title[locale]}
                      {b.location === 'home' ? ` · ${tr('joie.dash.homeVisit')}` : ''}
                    </span>
                    <span style={{ display: 'block' }}>
                      {b.customer.name ?? tr('joie.dash.walkIn')} · {b.staff.displayName}
                    </span>
                  </span>
                  <span className={`badge ${b.status}`}>{tr(`bookingStatus.${b.status}`)}</span>
                  <span className="lrow-amount">{m(b.priceFils)}</span>
                </Link>
              ))
            )}
          </section>
        ) : null}
        {!services && orders ? (
          <section className="panel" aria-labelledby="list-title">
            <div className="panel-head">
              <h2 id="list-title">{tr('joie.dash.recentOrders')}</h2>
              <Link href={`/business/${businessId}/orders`}>{tr('joie.dash.allOrders')}</Link>
            </div>
            {orders.items.length === 0 ? (
              <p className="muted">{tr('joie.dash.noOrders')}</p>
            ) : (
              orders.items.map((o) => (
                <Link key={o.id} className="lrow" href={`/business/${businessId}/orders/${o.id}`}>
                  <span className="lrow-a wide ltr-inline">
                    #{o.orderId.slice(0, 6).toUpperCase()}
                  </span>
                  <span className="lrow-main">
                    <span style={{ display: 'block' }}>
                      {tr('joie.dash.itemsN', { n: o.itemCount })}
                    </span>
                    <span style={{ display: 'block' }}>
                      {dateFmt.format(new Date(o.createdAt))}
                    </span>
                  </span>
                  <span className={`badge ${o.status}`}>
                    {tr(`merchantOrderStatus.${o.status}`)}
                  </span>
                  <span className="lrow-amount">{m(o.totalFils)}</span>
                </Link>
              ))
            )}
          </section>
        ) : null}
        <div className="panel-stack">
          <section className="attention-panel" aria-labelledby="attention-title">
            <h2 id="attention-title">{tr('joie.dash.attention')}</h2>
            {attention.length === 0 ? (
              <p>{tr('joie.dash.attnNone')}</p>
            ) : (
              attention.map((a) => (
                <Link key={a.label} href={a.href}>
                  <span>{tr(a.label)}</span>
                  <strong>{a.value}</strong>
                </Link>
              ))
            )}
          </section>
          {finance || bars.length ? (
            <section className="panel" aria-labelledby="payout-title">
              <div className="panel-head">
                <h2 id="payout-title">
                  {finance ? tr('joie.dash.nextPayout') : tr('dashboard.dailyRevenue')}
                </h2>
                {finance ? (
                  <Link href={`/business/${businessId}/finance`}>{tr('business.nav.finance')}</Link>
                ) : null}
              </div>
              {finance ? (
                <>
                  <div className="panel-big">{m(finance.eligibleFils)}</div>
                  <div className="panel-note">
                    {tr('joie.dash.payoutNote', {
                      pending: m(finance.pendingFils),
                      days: finance.disputeWindowDays,
                    })}
                  </div>
                </>
              ) : null}
              {bars.length ? (
                <Bars
                  points={bars}
                  label={tr(services ? 'joie.dash.perDayServices' : 'joie.dash.perDaySales')}
                  format={m}
                  first={shortFmt.format(new Date(`${bars[0]?.date}T00:00:00Z`))}
                  last={shortFmt.format(new Date(`${bars[bars.length - 1]?.date}T00:00:00Z`))}
                />
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
      <p className="muted" style={{ marginTop: 24, fontSize: 13 }}>
        {tr('dashboard.definitions')}
      </p>
    </Workspace>
  );
}
