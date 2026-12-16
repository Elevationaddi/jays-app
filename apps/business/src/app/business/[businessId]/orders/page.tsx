import Link from 'next/link';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;

export default async function OrdersPage({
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
  const path = `/business/${businessId}/orders`;
  const frame = { locale, business, tab: 'orders' as const, path, title: tr('orders.title') };
  if (!business.myCapabilities.includes('orders.fulfill')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const STATUSES = ['paid', 'processing', 'shipped', 'delivered', 'canceled'] as const;
  const status = (STATUSES as readonly string[]).includes(query['status'] ?? '')
    ? (query['status'] as (typeof STATUSES)[number])
    : undefined;
  const page = await (
    await serverApi()
  ).merchantOrders(businessId, {
    ...(status ? { status } : {}),
    ...(query['cursor'] ? { cursor: query['cursor'] } : {}),
    limit: 50,
  });
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const count = `${page.items.length}${page.nextCursor ? '+' : ''}`;
  return (
    <Workspace
      {...frame}
      subtitle={tr('joie.orders.subtitle', { n: count })}
      error={query['error']}
    >
      <div className="filter-row">
        <nav className="seg-chips" aria-label={tr('orders.title')}>
          <Link href={path} aria-current={!status ? 'page' : undefined}>
            {tr('admin.products.filter.all')}
            {!status ? ` · ${count}` : ''}
          </Link>
          {STATUSES.map((s) => (
            <Link
              key={s}
              href={`${path}?status=${s}`}
              aria-current={status === s ? 'page' : undefined}
            >
              {tr(`merchantOrderStatus.${s}`)}
              {status === s ? ` · ${count}` : ''}
            </Link>
          ))}
        </nav>
      </div>
      {page.items.length === 0 ? (
        <p className="muted">{tr('orders.empty')}</p>
      ) : (
        <ul className="table-list">
          {page.items.map((o) => (
            <li key={o.id}>
              <Link href={`${path}/${o.id}`} className="table-row">
                <strong className="row-id ltr-inline">
                  #{o.orderId.slice(0, 8).toUpperCase()}
                </strong>
                <span className="row-main">
                  <strong>
                    {o.titles.length > 0
                      ? o.titles.map((t) => t[locale]).join(', ') +
                        (o.itemCount > o.titles.length ? ' …' : '')
                      : o.itemCount === 1
                        ? tr('orders.items.one')
                        : tr('orders.items', { count: o.itemCount })}
                  </strong>
                  <span>
                    {o.customerName ? `${o.customerName} · ` : ''}
                    {tr('orders.placed', { date: date.format(new Date(o.createdAt)) })}
                  </span>
                </span>
                <span className="row-num">{money(o.totalFils, locale)}</span>
                <span className="row-tags">
                  <span className={`badge ${o.status}`}>
                    {tr(`merchantOrderStatus.${o.status}`)}
                  </span>
                </span>
                <span aria-hidden="true" className="chev next" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {page.nextCursor ? (
        <p style={{ marginTop: 16 }}>
          <Link
            className="btn secondary"
            href={`${path}?${new URLSearchParams({ ...(status ? { status } : {}), cursor: page.nextCursor })}`}
          >
            {tr('common.next')}
          </Link>
        </p>
      ) : null}
    </Workspace>
  );
}
