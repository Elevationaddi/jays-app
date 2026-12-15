import { ApiClientError } from '@jays/api-client';
import type { BookingStatus, MerchantOrderStatus } from '@jays/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Workspace, loadBusiness, money } from '../../../../../components/Workspace';
import { serverApi } from '../../../../../lib/api';
import { translator } from '../../../../../lib/i18n';
import { saveClientNote } from '../../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;

/** One client: visits and orders with this business, and the team's private note and tags. */
export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; userId: string }>;
  searchParams: Search;
}) {
  const { businessId, userId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const list = `/business/${businessId}/clients`;
  const path = `${list}/${userId}`;
  const frame = { locale, business, tab: 'clients' as const, path, title: tr('clients.title') };
  if (!business.myCapabilities.includes('clients.view')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  let client;
  try {
    client = await (await serverApi()).businessClient(businessId, userId);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) notFound();
    throw error;
  }
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const canEdit = business.myCapabilities.includes('clients.view');
  return (
    <Workspace
      {...frame}
      title={client.name}
      error={query['error']}
      notice={query['saved'] ? tr('clients.saved') : undefined}
    >
      <p>
        <Link href={list}>← {tr('clients.title')}</Link>
      </p>
      <section className="card">
        <p className="meta">
          <span dir="ltr">{client.maskedContact ?? '—'}</span>
          <span>{tr('clients.counts', { bookings: client.bookings, orders: client.orders })}</span>
          <span>{money(client.spentFils, locale)}</span>
          <span className="muted">
            {client.marketingEmail ? tr('clients.marketingYes') : tr('clients.marketingNo')}
          </span>
        </p>
      </section>
      <section className="card" aria-labelledby="history">
        <h2 id="history">{tr('clients.history')}</h2>
        {client.history.length === 0 ? (
          <p className="muted">{tr('clients.noHistory')}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{tr('clients.when')}</th>
                  <th scope="col">{tr('clients.what')}</th>
                  <th scope="col">{tr('promotions.status')}</th>
                  <th scope="col">{tr('clients.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {client.history.map((h) => (
                  <tr key={`${h.kind}-${h.id}`}>
                    <td>{date.format(new Date(h.at))}</td>
                    <td>
                      <Link
                        href={
                          h.kind === 'booking'
                            ? `/business/${businessId}/calendar/${h.id}`
                            : `/business/${businessId}/orders/${h.id}`
                        }
                      >
                        {h.title}
                      </Link>
                    </td>
                    <td>
                      <span className={`badge ${h.status}`}>
                        {h.kind === 'booking'
                          ? tr(`bookingStatus.${h.status as BookingStatus}`)
                          : tr(`merchantOrderStatus.${h.status as MerchantOrderStatus}`)}
                      </span>
                    </td>
                    <td>{money(h.amountFils, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {canEdit ? (
        <section className="card" aria-labelledby="note">
          <h2 id="note">{tr('clients.note')}</h2>
          <p className="muted">{tr('clients.noteHint')}</p>
          <form action={saveClientNote}>
            <input type="hidden" name="businessId" value={businessId} />
            <input type="hidden" name="userId" value={userId} />
            <div className="field">
              <label htmlFor="note">{tr('clients.note')}</label>
              <textarea
                id="note"
                name="note"
                rows={4}
                maxLength={2000}
                defaultValue={client.note}
              />
            </div>
            <div className="field">
              <label htmlFor="tags">{tr('clients.tags')}</label>
              <input id="tags" name="tags" maxLength={330} defaultValue={client.tags.join(', ')} />
              <span className="hint">{tr('clients.tagsHint')}</span>
            </div>
            <button className="btn" type="submit">
              {tr('common.save')}
            </button>
          </form>
        </section>
      ) : null}
    </Workspace>
  );
}
