import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { choosePlan } from '../billing-actions';
import {
  applyGiftPartner,
  quoteRequest,
  saveShopperProfile,
  withdrawQuote,
} from '../shopper-actions';

type Search = Promise<Record<string, string | undefined>>;
const DONE = ['applied', 'giftApplied', 'quoted', 'withdrawn'] as const;

/**
 * Personal shopper and florist gift partner (ADR-0049 section 7). Both switches are off until
 * the founder authorizes the launch, so this page normally shows "Coming soon". With the
 * switches on (staging only), an owner applies, an admin approves, and an approved shopper with
 * the Personal Shopper plan quotes for open requests. Customers cannot pay yet (M-13).
 */
export default async function ShopperPage({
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
  const path = `/business/${businessId}/shopper`;
  const frame = { locale, business, tab: 'shopper' as const, path, title: tr('shopper.title') };
  if (!business.myCapabilities.includes('business.view')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const api = await serverApi();
  const view = await api.businessShopper(businessId);
  const owner = business.myCapabilities.includes('onboarding.manage');
  const done = (DONE as readonly string[]).includes(query['done'] ?? '')
    ? tr(`shopper.done.${query['done'] as (typeof DONE)[number]}`)
    : undefined;

  if (!view.shopperEnabled) {
    return (
      <Workspace {...frame} intro={tr('shopper.intro')}>
        <section className="card" aria-labelledby="shopper-soon">
          <span className="badge onboarding">{tr('shopper.comingSoon')}</span>
          <h2 id="shopper-soon" style={{ marginTop: 8 }}>
            {tr('shopper.soonTitle')}
          </h2>
          <p className="muted">{tr('shopper.soonBody')}</p>
        </section>
      </Workspace>
    );
  }

  const shopperApproved = view.profile?.status === 'approved';
  const canQuote =
    shopperApproved && view.subscribed && business.myCapabilities.includes('business.edit');
  const [emirates, requests] = await Promise.all([
    owner ? api.emirates() : Promise.resolve({ items: [] }),
    canQuote ? api.shopperRequests(businessId) : Promise.resolve([]),
  ]);
  const statusBadge = (s: string) =>
    ({ approved: 'active', submitted: 'onboarding' })[s] ?? 'not_activated';
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });

  return (
    <Workspace {...frame} intro={tr('shopper.intro')} error={query['error']} notice={done}>
      <div className="alert info" role="status" style={{ marginBottom: 16 }}>
        {tr('shopper.stagingNote')}
      </div>

      <section className="card" aria-labelledby="shopper-profile" style={{ marginBottom: 16 }}>
        <h2 id="shopper-profile">{tr('shopper.profile')}</h2>
        {view.profile ? (
          <p>
            <span className={`badge ${statusBadge(view.profile.status)}`}>
              {tr(`shopper.status.${view.profile.status}`)}
            </span>{' '}
            {view.profile.reviewReason ? (
              <span className="muted">{view.profile.reviewReason}</span>
            ) : null}
          </p>
        ) : (
          <p className="muted">{tr('shopper.notApplied')}</p>
        )}
        {shopperApproved && !view.subscribed ? (
          <div className="alert warning">
            <p style={{ margin: 0 }}>{tr('shopper.needsPlan')}</p>
            {business.myCapabilities.includes('billing.manage') ? (
              <form action={choosePlan} style={{ marginTop: 8 }}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="planKey" value="plan.personal_shopper" />
                <input type="hidden" name="interval" value="month" />
                <button type="submit" className="btn">
                  {tr('shopper.subscribe')}
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
        {owner && view.profile?.status !== 'suspended' ? (
          <details open={!view.profile}>
            <summary>{tr(view.profile ? 'shopper.update' : 'shopper.apply')}</summary>
            <form action={saveShopperProfile} className="stack" style={{ marginTop: 8 }}>
              <input type="hidden" name="businessId" value={businessId} />
              <fieldset className="field">
                <legend>{tr('shopper.emirates')}</legend>
                {emirates.items.map((e) => (
                  <label key={e.code} style={{ marginInlineEnd: 12 }}>
                    <input
                      type="checkbox"
                      name="emirates"
                      value={e.code}
                      defaultChecked={view.profile?.emirates.includes(e.code) ?? false}
                    />{' '}
                    {e.name[locale]}
                  </label>
                ))}
              </fieldset>
              <label className="field">
                <span>{tr('shopper.specialties')}</span>
                <input
                  name="specialties"
                  maxLength={400}
                  defaultValue={view.profile?.specialties.join(', ') ?? ''}
                />
              </label>
              <label className="field">
                <span>{tr('shopper.bioEn')}</span>
                <textarea
                  name="bioEn"
                  minLength={10}
                  maxLength={600}
                  required
                  defaultValue={view.profile?.bio.en ?? ''}
                />
              </label>
              <label className="field">
                <span>{tr('shopper.bioAr')}</span>
                <textarea
                  name="bioAr"
                  dir="rtl"
                  minLength={10}
                  maxLength={600}
                  required
                  defaultValue={view.profile?.bio.ar ?? ''}
                />
              </label>
              <button type="submit" className="btn">
                {tr('shopper.submit')}
              </button>
            </form>
          </details>
        ) : null}
      </section>

      <section className="card" aria-labelledby="shopper-gift" style={{ marginBottom: 16 }}>
        <h2 id="shopper-gift">{tr('shopper.gift')}</h2>
        {!view.giftingEnabled ? (
          <p className="muted">
            <span className="badge onboarding">{tr('shopper.comingSoon')}</span>{' '}
            {tr('shopper.giftSoon')}
          </p>
        ) : (
          <>
            <p className="muted">{tr('shopper.giftIntro')}</p>
            {view.giftPartner ? (
              <p>
                <span className={`badge ${statusBadge(view.giftPartner.status)}`}>
                  {tr(`shopper.status.${view.giftPartner.status}`)}
                </span>
              </p>
            ) : null}
            {owner && view.giftPartner?.status !== 'suspended' ? (
              <form action={applyGiftPartner} className="stack">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="field">
                  <span>{tr('shopper.noteEn')}</span>
                  <textarea
                    name="noteEn"
                    minLength={10}
                    maxLength={600}
                    required
                    defaultValue={view.giftPartner?.note.en ?? ''}
                  />
                </label>
                <label className="field">
                  <span>{tr('shopper.noteAr')}</span>
                  <textarea
                    name="noteAr"
                    dir="rtl"
                    minLength={10}
                    maxLength={600}
                    required
                    defaultValue={view.giftPartner?.note.ar ?? ''}
                  />
                </label>
                <button type="submit" className="btn secondary">
                  {tr('shopper.submit')}
                </button>
              </form>
            ) : null}
          </>
        )}
      </section>

      {view.giftPartner?.status === 'approved' || view.arrangements.length > 0 ? (
        <section
          className="card"
          aria-labelledby="shopper-arrangements"
          style={{ marginBottom: 16 }}
        >
          <h2 id="shopper-arrangements">{tr('shopper.arrangements')}</h2>
          <p className="muted" style={{ fontSize: 13 }}>
            {tr('shopper.arrangementsIntro')}
          </p>
          {view.arrangements.length === 0 ? (
            <p className="muted">{tr('shopper.noArrangements')}</p>
          ) : (
            <div className="table-wrap">
              <table className="cards">
                <thead>
                  <tr>
                    <th>{tr('shopper.arr.request')}</th>
                    <th>{tr('shopper.arr.shopper')}</th>
                    <th>{tr('shopper.arr.neededBy')}</th>
                    <th>{tr('shopper.arrangement')}</th>
                    <th>{tr('shopper.arr.commission')}</th>
                    <th>{tr('shopper.arr.payout')}</th>
                    <th>{tr('shopper.arr.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {view.arrangements.map((a) => (
                    <tr key={a.quoteId}>
                      <td data-label={tr('shopper.arr.request')}>
                        <strong>{a.title}</strong> · {a.emirateCode}
                        <div className="muted" dir="auto" style={{ fontSize: 13 }}>
                          {a.details}
                        </div>
                        {a.giftMessage ? (
                          <div className="muted" dir="auto" style={{ fontSize: 13 }}>
                            “{a.giftMessage}”
                          </div>
                        ) : null}
                      </td>
                      <td data-label={tr('shopper.arr.shopper')}>{a.shopper[locale]}</td>
                      <td data-label={tr('shopper.arr.neededBy')}>
                        {a.neededBy ? date.format(new Date(`${a.neededBy}T12:00:00Z`)) : '—'}
                      </td>
                      <td data-label={tr('shopper.arrangement')}>
                        {money(a.arrangementFils, locale)}
                      </td>
                      <td data-label={tr('shopper.arr.commission')}>
                        {money(a.commissionFils, locale)} ({a.commissionBps / 100}%)
                      </td>
                      <td data-label={tr('shopper.arr.payout')}>{money(a.payoutFils, locale)}</td>
                      <td data-label={tr('shopper.arr.status')}>
                        <span className="badge">{tr(`shopper.quote.${a.status}`)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {canQuote ? (
        <section className="card" aria-labelledby="shopper-requests">
          <h2 id="shopper-requests">{tr('shopper.requests')}</h2>
          <p className="muted" style={{ fontSize: 13 }}>
            {tr('shopper.feeNote')}
          </p>
          {requests.length === 0 ? (
            <p className="muted">{tr('shopper.noRequests')}</p>
          ) : (
            <div className="stack">
              {requests.map((r) => (
                <article key={r.id} className="card" style={{ padding: 12 }}>
                  <h3 style={{ margin: 0 }}>
                    {r.title} <span className="badge">{tr(`shopper.kind.${r.kind}`)}</span>
                  </h3>
                  <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>
                    {r.details}
                  </p>
                  <p className="muted" style={{ fontSize: 13 }}>
                    {tr('shopper.budget', { amount: money(r.budgetFils, locale) })} ·{' '}
                    {r.emirateCode}
                    {r.neededBy
                      ? ` · ${tr('shopper.neededBy', { date: date.format(new Date(r.neededBy)) })}`
                      : ''}
                  </p>
                  {r.giftMessage ? (
                    <p dir="auto" className="muted">
                      “{r.giftMessage}”
                    </p>
                  ) : null}
                  {r.myQuote ? (
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <span>
                        {tr('shopper.myQuote', {
                          total: money(r.myQuote.totalFils, locale),
                          fee: money(r.myQuote.feeFils, locale),
                        })}{' '}
                        <span className="badge">{tr(`shopper.quote.${r.myQuote.status}`)}</span>
                      </span>
                      {r.myQuote.status === 'submitted' ? (
                        <form action={withdrawQuote}>
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="quoteId" value={r.myQuote.id} />
                          <button type="submit" className="btn secondary">
                            {tr('shopper.withdraw')}
                          </button>
                        </form>
                      ) : null}
                    </div>
                  ) : null}
                  {!r.myQuote ||
                  r.myQuote.status === 'withdrawn' ||
                  r.myQuote.status === 'declined' ? (
                    <details>
                      <summary>{tr('shopper.quoteAction')}</summary>
                      <form action={quoteRequest} className="stack" style={{ marginTop: 8 }}>
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="requestId" value={r.id} />
                        <label className="field">
                          <span>{tr('shopper.goods')}</span>
                          <input
                            name="goods"
                            inputMode="decimal"
                            required
                            pattern="\d+(\.\d{1,2})?"
                          />
                        </label>
                        <label className="field">
                          <span>{tr('shopper.labour')}</span>
                          <input
                            name="labour"
                            inputMode="decimal"
                            defaultValue="0"
                            pattern="\d+(\.\d{1,2})?"
                          />
                        </label>
                        <label className="field">
                          <span>{tr('shopper.delivery')}</span>
                          <input
                            name="delivery"
                            inputMode="decimal"
                            defaultValue="0"
                            pattern="\d+(\.\d{1,2})?"
                          />
                        </label>
                        {r.kind === 'gift' ? (
                          <>
                            <label className="field">
                              <span>{tr('shopper.florist')}</span>
                              <select name="floristBusinessId" required>
                                {view.florists.map((f) => (
                                  <option key={f.businessId} value={f.businessId}>
                                    {f.name[locale]}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="field">
                              <span>{tr('shopper.arrangement')}</span>
                              <input
                                name="arrangement"
                                inputMode="decimal"
                                defaultValue="0"
                                pattern="\d+(\.\d{1,2})?"
                              />
                            </label>
                          </>
                        ) : null}
                        <label className="field">
                          <span>{tr('shopper.note')}</span>
                          <textarea name="note" maxLength={1000} />
                        </label>
                        <button type="submit" className="btn">
                          {tr('shopper.sendQuote')}
                        </button>
                      </form>
                    </details>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </Workspace>
  );
}
