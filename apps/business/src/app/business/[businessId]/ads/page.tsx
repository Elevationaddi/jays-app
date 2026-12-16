import { uaeToday } from '@jays/domain';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { bookAd, cancelAd, payAd } from '../ads-actions';

type Search = Promise<Record<string, string | undefined>>;
const DONE = ['booked', 'bannerSent', 'paid', 'paymentFailed', 'canceled'] as const;

/**
 * Paid placements (ADR-0049 C5b): what can be booked, the price per week or month, and the
 * business's bookings with their results. Everyone with `finance.view` can read it; only owners
 * book and pay. Money is simulated on staging; production refuses until the cutover.
 */
export default async function AdsPage({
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
  const path = `/business/${businessId}/ads`;
  const frame = { locale, business, tab: 'ads' as const, path, title: tr('ads.title') };
  if (!business.myCapabilities.includes('finance.view')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const manage = business.myCapabilities.includes('billing.manage');
  const api = await serverApi();
  const [ads, billing] = await Promise.all([
    api.businessAds(businessId),
    api.businessBilling(businessId),
  ]);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  // The end instant is 00:00 on the day after the last day shown.
  const lastDay = (iso: string) => date.format(new Date(new Date(iso).getTime() - 1));
  const done = (DONE as readonly string[]).includes(query['done'] ?? '')
    ? tr(`ads.done.${query['done'] as (typeof DONE)[number]}`)
    : undefined;
  const today = uaeToday(new Date());
  const canBook = manage && ads.available;
  const phaseBadge = (phase: string) =>
    ({ running: 'active', scheduled: 'onboarding', awaiting_payment: 'onboarding' })[phase] ??
    'not_activated';

  return (
    <Workspace {...frame} intro={tr('ads.intro')} error={query['error']} notice={done}>
      <div className="alert info" role="status" style={{ marginBottom: 16 }}>
        {!billing.checkoutAvailable
          ? tr('ads.checkoutOff')
          : ads.available
            ? tr('ads.simulated')
            : tr('ads.unavailable')}
      </div>

      <section className="card" aria-labelledby="ads-offer" style={{ marginBottom: 16 }}>
        <h2 id="ads-offer">{tr('ads.placements')}</h2>
        <div className="table-wrap">
          <table className="cards">
            <thead>
              <tr>
                <th>{tr('ads.placement')}</th>
                <th>{tr('ads.price')}</th>
                <th>{tr('admin.ads.capacity')}</th>
                <th>
                  <span className="sr-only">{tr('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ads.placements.map((p) => (
                <tr key={p.key}>
                  <td data-label={tr('ads.placement')}>
                    <strong>{p.name[locale]}</strong>
                    {p.blockers.length > 0 ? (
                      <ul className="muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
                        {p.blockers.map((b) => (
                          <li key={b}>{tr(`ads.blocker.${b}`)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </td>
                  <td data-label={tr('ads.price')}>
                    {tr(p.unit === 'week' ? 'ads.perWeek' : 'ads.perMonth', {
                      price: money(p.unitFils, locale),
                    })}
                  </td>
                  <td data-label={tr('admin.ads.capacity')}>
                    {tr('ads.slots', { n: p.capacity })}
                  </td>
                  <td>
                    {canBook && p.blockers.length === 0 ? (
                      <details>
                        <summary>{tr('ads.book')}</summary>
                        <form action={bookAd} className="stack" style={{ marginTop: 8 }}>
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="placement" value={p.key} />
                          {p.target === 'product' ? (
                            <label className="field">
                              <span>{tr('ads.product')}</span>
                              <select name="productId" required>
                                {ads.products.map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {x.title[locale]}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          {p.target === 'service' ? (
                            <label className="field">
                              <span>{tr('ads.service')}</span>
                              <select name="serviceId" required>
                                {ads.services.map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {x.title[locale]}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          {p.target === 'listing' ? (
                            <label className="field">
                              <span>{tr('ads.listing')}</span>
                              <select name="listing" required>
                                {ads.products.map((x) => (
                                  <option key={x.id} value={`product:${x.id}`}>
                                    {x.title[locale]}
                                  </option>
                                ))}
                                {ads.services.map((x) => (
                                  <option key={x.id} value={`service:${x.id}`}>
                                    {x.title[locale]}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          {p.key === 'home_banner' ? (
                            <>
                              <p className="muted" style={{ fontSize: 13 }}>
                                {tr('ads.bannerNote')}
                              </p>
                              <label className="field">
                                <span>{tr('ads.bannerHeadlineEn')}</span>
                                <input name="headlineEn" required minLength={3} maxLength={60} />
                              </label>
                              <label className="field">
                                <span>{tr('ads.bannerHeadlineAr')}</span>
                                <input
                                  name="headlineAr"
                                  dir="rtl"
                                  required
                                  minLength={3}
                                  maxLength={60}
                                />
                              </label>
                              <label className="field">
                                <span>{tr('ads.bannerBodyEn')}</span>
                                <input name="bodyEn" required minLength={3} maxLength={140} />
                              </label>
                              <label className="field">
                                <span>{tr('ads.bannerBodyAr')}</span>
                                <input
                                  name="bodyAr"
                                  dir="rtl"
                                  required
                                  minLength={3}
                                  maxLength={140}
                                />
                              </label>
                            </>
                          ) : null}
                          {p.scope === 'category' ? (
                            <label className="field">
                              <span>{tr('ads.category')}</span>
                              <select name="categoryId" required>
                                {ads.categories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name[locale]}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          {p.scope === 'emirate' ? (
                            <label className="field">
                              <span>{tr('ads.emirate')}</span>
                              <select name="emirateCode" required>
                                {ads.emirates.map((e) => (
                                  <option key={e.code} value={e.code}>
                                    {e.name[locale]}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          <label className="field">
                            <span>{tr('ads.startDate')}</span>
                            <input
                              type="date"
                              name="startDate"
                              min={today}
                              defaultValue={today}
                              required
                            />
                          </label>
                          <label className="field">
                            <span>
                              {tr(p.unit === 'week' ? 'ads.units.week' : 'ads.units.month')}
                            </span>
                            <input
                              type="number"
                              name="units"
                              min={1}
                              max={p.maxUnits}
                              defaultValue={1}
                              required
                            />
                          </label>
                          <button type="submit" className="btn">
                            {tr('ads.book')}
                          </button>
                        </form>
                      </details>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          {tr('ads.unpaidNote')}
        </p>
      </section>

      <section className="card" aria-labelledby="ads-bookings">
        <h2 id="ads-bookings">{tr('ads.bookings')}</h2>
        {ads.bookings.length === 0 ? (
          <p className="muted">{tr('ads.none')}</p>
        ) : (
          <div className="table-wrap">
            <table className="cards">
              <thead>
                <tr>
                  <th>{tr('ads.placement')}</th>
                  <th>{tr('ads.dates')}</th>
                  <th>{tr('ads.invoice')}</th>
                  <th>{tr('ads.results')}</th>
                  <th>
                    <span className="sr-only">{tr('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ads.bookings.map((b) => (
                  <tr key={b.id}>
                    <td data-label={tr('ads.placement')}>
                      <strong>{b.placementName[locale]}</strong>
                      <div className="muted" style={{ fontSize: 13 }}>
                        {b.targetTitle[locale]}
                        {b.categoryName ? ` · ${b.categoryName[locale]}` : ''}
                        {b.emirateCode
                          ? ` · ${ads.emirates.find((e) => e.code === b.emirateCode)?.name[locale] ?? b.emirateCode}`
                          : ''}
                      </div>
                      <span className={`badge ${phaseBadge(b.phase)}`}>
                        {tr(`ads.phase.${b.phase}`)}
                      </span>
                      {b.reviewStatus !== 'not_required' ? (
                        <>
                          {' '}
                          <span
                            className={`badge ${b.reviewStatus === 'approved' ? 'active' : b.reviewStatus === 'awaiting' ? 'onboarding' : 'not_activated'}`}
                          >
                            {tr(`ads.review.${b.reviewStatus}`)}
                          </span>
                        </>
                      ) : null}
                      {b.banner ? (
                        <div className="muted" style={{ fontSize: 13 }} dir="auto">
                          “{b.banner.headline[locale]}” · {b.banner.body[locale]}
                        </div>
                      ) : null}
                      {b.reviewStatus === 'rejected' && b.reviewReason ? (
                        <div className="muted" style={{ fontSize: 13 }}>
                          {tr('ads.reviewReason', { reason: b.reviewReason })}
                        </div>
                      ) : null}
                    </td>
                    <td data-label={tr('ads.dates')}>
                      {date.format(new Date(b.startsAt))} – {lastDay(b.endsAt)}
                    </td>
                    <td data-label={tr('ads.invoice')}>
                      {b.invoiceNumber} · {money(b.totalFils, locale)}
                    </td>
                    <td data-label={tr('ads.results')}>
                      {b.impressions} / {b.clicks}
                    </td>
                    <td>
                      {b.status === 'pending' && canBook && b.reviewStatus === 'awaiting' ? (
                        <div className="row" style={{ gap: 8 }}>
                          <span className="muted" style={{ fontSize: 13 }}>
                            {tr('ads.awaitingReview')}
                          </span>
                          <form action={cancelAd}>
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="bookingId" value={b.id} />
                            <button type="submit" className="btn secondary">
                              {tr('ads.cancel')}
                            </button>
                          </form>
                        </div>
                      ) : b.status === 'pending' && canBook ? (
                        <div className="row" style={{ gap: 8 }}>
                          <form action={payAd}>
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="invoiceId" value={b.invoiceId} />
                            <button type="submit" className="btn">
                              {tr('ads.pay')}
                            </button>
                          </form>
                          <form action={payAd}>
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="invoiceId" value={b.invoiceId} />
                            <input type="hidden" name="outcome" value="fail" />
                            <button type="submit" className="btn secondary">
                              {tr('billing.payFail')}
                            </button>
                          </form>
                          <form action={cancelAd}>
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="bookingId" value={b.id} />
                            <button type="submit" className="btn secondary">
                              {tr('ads.cancel')}
                            </button>
                          </form>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Workspace>
  );
}
