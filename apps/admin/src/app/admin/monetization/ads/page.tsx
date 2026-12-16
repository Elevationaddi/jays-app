import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';
import { ErrorAlert } from '../../../../components/ErrorAlert';
import { reviewAdBanner } from '../actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * Paid placements booked by businesses (ADR-0049 C5b), with the placements on offer. Viewing
 * needs `finance.view`. Prices are changed in the billing catalogue like any other product.
 */
export default async function AdsPage({ searchParams }: { searchParams: Search }) {
  const query = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/monetization/ads');
  if (!admin.capabilities.includes('finance.view')) {
    return (
      <Shell locale={locale} admin={admin} current="monetization">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const { bookings, placements } = await api.adminAds();
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const money = (fils: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
      style: 'currency',
      currency: 'AED',
    }).format(fils / 100);
  return (
    <Shell locale={locale} admin={admin} current="monetization">
      <PageHead title={tr('admin.ads.title')} />
      <ErrorAlert locale={locale} code={query['error']} />
      {query['done'] === 'approved' || query['done'] === 'rejected' ? (
        <div className="alert success" role="status">
          {tr(`admin.ads.done.${query['done']}`)}
        </div>
      ) : null}
      <div className="alert info">{tr('admin.ads.intro')}</div>
      <div className="table-wrap panel flush" style={{ marginBottom: 16 }}>
        <table>
          <thead>
            <tr>
              <th>{tr('ads.placement')}</th>
              <th>{tr('ads.price')}</th>
              <th>{tr('admin.ads.capacity')}</th>
            </tr>
          </thead>
          <tbody>
            {placements.map((p) => (
              <tr key={p.key}>
                <td>{p.name[locale]}</td>
                <td>
                  {tr(p.unit === 'week' ? 'ads.perWeek' : 'ads.perMonth', {
                    price: money(p.unitFils),
                  })}
                </td>
                <td>{p.capacity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {bookings.length === 0 ? (
        <p className="muted">{tr('admin.ads.none')}</p>
      ) : (
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th>{tr('admin.ads.business')}</th>
                <th>{tr('ads.placement')}</th>
                <th>{tr('ads.dates')}</th>
                <th>{tr('ads.invoice')}</th>
                <th>{tr('ads.results')}</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    {b.business.name[locale]}
                    {b.business.isDemo ? (
                      <span className="muted"> · {tr('admin.subscriptions.demo')}</span>
                    ) : null}
                  </td>
                  <td>
                    {b.placementName[locale]}
                    <div className="muted">{b.targetTitle[locale]}</div>
                    <span className="badge">{tr(`ads.phase.${b.phase}`)}</span>
                    {b.banner ? (
                      <div style={{ marginTop: 6 }}>
                        <div dir="auto">
                          <strong>{b.banner.headline.en}</strong> · {b.banner.body.en}
                        </div>
                        <div dir="rtl">
                          <strong>{b.banner.headline.ar}</strong> · {b.banner.body.ar}
                        </div>
                        <span className="badge">{tr(`ads.review.${b.reviewStatus}`)}</span>
                        {b.reviewReason ? (
                          <div className="muted">
                            {tr('ads.reviewReason', { reason: b.reviewReason })}
                          </div>
                        ) : null}
                        {b.reviewStatus === 'awaiting' &&
                        admin.capabilities.includes('promotions.manage') ? (
                          <form action={reviewAdBanner} className="stack" style={{ marginTop: 6 }}>
                            <input type="hidden" name="bookingId" value={b.id} />
                            <label className="field">
                              <span>{tr('admin.ads.reviewReason')}</span>
                              <input name="reason" required minLength={3} maxLength={500} />
                            </label>
                            <div className="row" style={{ gap: 8 }}>
                              <button type="submit" name="decision" value="approve" className="btn">
                                {tr('admin.ads.approve')}
                              </button>
                              <button
                                type="submit"
                                name="decision"
                                value="reject"
                                className="btn secondary"
                              >
                                {tr('admin.ads.reject')}
                              </button>
                            </div>
                          </form>
                        ) : null}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {date.format(new Date(b.startsAt))} –{' '}
                    {date.format(new Date(new Date(b.endsAt).getTime() - 1))}
                  </td>
                  <td>
                    {b.invoiceNumber} · {money(b.totalFils)}
                  </td>
                  <td>
                    {b.impressions} / {b.clicks}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}
