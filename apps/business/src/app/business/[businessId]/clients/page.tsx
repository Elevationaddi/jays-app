import Link from 'next/link';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;

/**
 * Clients (ADR-0042): people who booked with or bought from this business. Contacts are masked;
 * notes and tags are private to the business's team. A person appears only after a paid order or
 * a confirmed booking, and never once they delete their account.
 */
export default async function ClientsPage({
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
  const path = `/business/${businessId}/clients`;
  const frame = { locale, business, tab: 'clients' as const, path, title: tr('clients.title') };
  if (!business.myCapabilities.includes('clients.view')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const q = query['q']?.trim() || undefined;
  const tag = query['tag']?.trim() || undefined;
  const page = await (
    await serverApi()
  ).businessClients(businessId, {
    limit: 30,
    ...(q ? { q } : {}),
    ...(tag ? { tag } : {}),
    ...(query['cursor'] ? { cursor: query['cursor'] } : {}),
  });
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const filter = new URLSearchParams({ ...(q ? { q } : {}), ...(tag ? { tag } : {}) });
  return (
    <Workspace {...frame} intro={tr('clients.intro')} error={query['error']}>
      <form className="inline-form" method="get" action={path} role="search">
        <label className="sr-only" htmlFor="q">
          {tr('clients.search')}
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q ?? ''}
          maxLength={80}
          placeholder={tr('clients.search')}
        />
        <label className="sr-only" htmlFor="tag">
          {tr('clients.tag')}
        </label>
        <input
          id="tag"
          name="tag"
          defaultValue={tag ?? ''}
          maxLength={30}
          placeholder={tr('clients.tag')}
        />
        <button className="btn secondary">{tr('clients.find')}</button>
      </form>
      {page.items.length === 0 ? (
        <p className="muted">{q || tag ? tr('clients.noMatch') : tr('clients.empty')}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{tr('clients.name')}</th>
                <th scope="col">{tr('clients.contact')}</th>
                <th scope="col">{tr('clients.visits')}</th>
                <th scope="col">{tr('clients.spent')}</th>
                <th scope="col">{tr('clients.last')}</th>
                <th scope="col">{tr('clients.tags')}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((c) => (
                <tr key={c.userId}>
                  <td>
                    <Link href={`${path}/${c.userId}`}>{c.name}</Link>
                  </td>
                  <td dir="ltr">{c.maskedContact ?? '—'}</td>
                  <td>{tr('clients.counts', { bookings: c.bookings, orders: c.orders })}</td>
                  <td>{money(c.spentFils, locale)}</td>
                  <td>{c.lastVisitAt ? date.format(new Date(c.lastVisitAt)) : '—'}</td>
                  <td>
                    {c.tags.map((t) => (
                      <span key={t} className="badge draft" style={{ marginInlineEnd: 4 }}>
                        {t}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {page.nextCursor ? (
        <p>
          <Link
            href={`${path}?${filter.toString()}${filter.size ? '&' : ''}cursor=${encodeURIComponent(page.nextCursor)}`}
          >
            {tr('common.more')}
          </Link>
        </p>
      ) : null}
    </Workspace>
  );
}
