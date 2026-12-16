import Link from 'next/link';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { returnAction } from '../aftercare-actions';

type Search = Promise<Record<string, string | undefined>>;
const STATUSES = ['requested', 'approved', 'received', 'refund_pending', 'refunded', 'rejected'];

/**
 * Returns (docs/03-business.md; ADR-0016): approve or reject a request, then mark the goods
 * received, which refunds what those units paid. Restocking is a separate inventory adjustment.
 */
export default async function ReturnsPage({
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
  const path = `/business/${businessId}/returns`;
  const frame = { locale, business, tab: 'returns' as const, path, title: tr('returns.title') };
  if (!business.myCapabilities.includes('returns.manage')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const status = STATUSES.includes(query['status'] ?? '') ? query['status'] : undefined;
  const page = await (
    await serverApi()
  ).businessReturns(businessId, {
    limit: 50,
    ...(status ? { status } : {}),
    ...(query['cursor'] ? { cursor: query['cursor'] } : {}),
  });
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const open = page.items.filter((r) => r.status === 'requested' || r.status === 'approved');
  const closed = page.items.filter((r) => r.status !== 'requested' && r.status !== 'approved');
  const ref = (r: (typeof page.items)[number]) => `#${r.orderId.slice(0, 8).toUpperCase()}`;
  const summary = (r: (typeof page.items)[number]) =>
    r.items.map((i) => `${i.title[locale]} · ${i.variantName[locale]} × ${i.qty}`).join(', ');
  return (
    <Workspace
      {...frame}
      subtitle={tr('joie.returns.subtitle')}
      error={query['error']}
      notice={query['saved'] ? tr('returns.saved') : undefined}
    >
      <div className="filter-row">
        <nav className="seg-chips" aria-label={tr('returns.filter')}>
          <Link href={path} aria-current={!status ? 'page' : undefined}>
            {tr('returns.all')}
          </Link>
          {STATUSES.map((s) => (
            <Link
              key={s}
              href={`${path}?status=${s}`}
              aria-current={status === s ? 'page' : undefined}
            >
              {tr(`returnStatus.${s as 'requested'}`)}
            </Link>
          ))}
        </nav>
      </div>
      {page.items.length === 0 ? <p className="muted">{tr('returns.empty')}</p> : null}
      <div className="panel-stack">
        {open.map((r) => (
          <section key={r.id} className="panel" aria-labelledby={`ret-${r.id}`}>
            <div className="panel-head">
              <div>
                <h2 id={`ret-${r.id}`} className="panel-title">
                  <span className="ltr-inline">{ref(r)}</span> · {summary(r)}
                </h2>
                <p className="panel-note">
                  <Link href={`/business/${businessId}/orders/${r.merchantOrderId}`}>
                    {tr('orders.title')} <span className="ltr-inline">{ref(r)}</span>
                  </Link>{' '}
                  · {tr('joie.returns.requested', { date: date.format(new Date(r.createdAt)) })}
                </p>
              </div>
              <span className={`badge ${r.status}`}>{tr(`returnStatus.${r.status}`)}</span>
            </div>
            <dl className="fact-cols">
              <div>
                <dt>{tr('returns.customerReason')}</dt>
                <dd>{r.reason}</dd>
              </div>
              <div>
                <dt>{tr('joie.returns.refund')}</dt>
                <dd className="ltr-inline">
                  <strong>{money(r.amountFils, locale)}</strong>
                </dd>
              </div>
            </dl>
            {r.status === 'requested' ? (
              <div className="action-row">
                <form action={returnAction}>
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="returnId" value={r.id} />
                  <input type="hidden" name="action" value="approve" />
                  <button className="btn">{tr('returns.approve')}</button>
                </form>
                <form action={returnAction} className="action-row grow">
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="returnId" value={r.id} />
                  <input type="hidden" name="action" value="reject" />
                  <label className="sr-only" htmlFor={`reason-${r.id}`}>
                    {tr('returns.rejectReason')}
                  </label>
                  <input
                    id={`reason-${r.id}`}
                    name="reason"
                    type="text"
                    required
                    minLength={3}
                    maxLength={1000}
                    placeholder={tr('returns.rejectReason')}
                  />
                  <button className="btn secondary danger">{tr('returns.reject')}</button>
                </form>
              </div>
            ) : (
              <form action={returnAction} className="action-row">
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="returnId" value={r.id} />
                <input type="hidden" name="action" value="receive" />
                <button className="btn">{tr('returns.receive')}</button>
                <span className="panel-note">{tr('returns.receiveHint')}</span>
              </form>
            )}
          </section>
        ))}
        {closed.length ? (
          <ul className="table-list">
            {closed.map((r) => (
              <li key={r.id}>
                <Link
                  className="table-row"
                  href={`/business/${businessId}/orders/${r.merchantOrderId}`}
                >
                  <strong className="row-id ltr-inline">{ref(r)}</strong>
                  <span className="row-main">
                    <strong>{summary(r)}</strong>
                    <span>
                      {date.format(new Date(r.createdAt))}
                      {r.decisionReason ? ` · ${r.decisionReason}` : ''}
                    </span>
                  </span>
                  <span className="row-num">{money(r.amountFils, locale)}</span>
                  <span className="row-tags">
                    <span className={`badge ${r.status}`}>{tr(`returnStatus.${r.status}`)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {page.nextCursor ? (
        <p>
          <Link
            href={`${path}?${new URLSearchParams({ ...(status ? { status } : {}), cursor: page.nextCursor })}`}
          >
            {tr('common.more')}
          </Link>
        </p>
      ) : null}
    </Workspace>
  );
}
