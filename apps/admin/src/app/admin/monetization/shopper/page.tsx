import { ErrorAlert } from '../../../../components/ErrorAlert';
import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';
import { decide } from './actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * Personal shopper and florist gift partner applications (ADR-0049 section 7). Reviews work
 * while the switches are off, so launch can be prepared; the switches themselves are on the
 * settings page and cannot be turned on in production until the launch is authorized.
 */
export default async function ShopperAdminPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/monetization/shopper');
  if (!admin.capabilities.includes('businesses.view')) {
    return (
      <Shell locale={locale} admin={admin} current="monetization">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const d = await api.adminShopper();
  const canReview = admin.capabilities.includes('businesses.review');
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const actions = (kind: 'profiles' | 'gift-partners', businessId: string, status: string) =>
    canReview ? (
      <form action={decide} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="businessId" value={businessId} />
        <input
          name="reason"
          required
          minLength={3}
          maxLength={500}
          placeholder={tr('admin.shopper.reason')}
          aria-label={tr('admin.shopper.reason')}
        />
        {status !== 'approved' ? (
          <button type="submit" name="decision" value="approve" className="btn">
            {tr('admin.shopper.approve')}
          </button>
        ) : null}
        {status === 'submitted' ? (
          <button type="submit" name="decision" value="reject" className="btn secondary">
            {tr('admin.shopper.reject')}
          </button>
        ) : null}
        {status === 'approved' ? (
          <button type="submit" name="decision" value="suspend" className="btn secondary">
            {tr('admin.shopper.suspend')}
          </button>
        ) : null}
      </form>
    ) : null;

  return (
    <Shell locale={locale} admin={admin} current="monetization">
      <PageHead title={tr('admin.shopper.title')} />
      <div className="alert info">
        {tr('admin.shopper.intro', {
          shopper: tr(d.shopperEnabled ? 'admin.shopper.on' : 'admin.shopper.off'),
          gifting: tr(d.giftingEnabled ? 'admin.shopper.on' : 'admin.shopper.off'),
        })}
      </div>
      <ErrorAlert locale={locale} code={params['error']} />
      <p className="muted">
        {tr('admin.shopper.requests', { open: d.requests.open, accepted: d.requests.accepted })}
      </p>

      <h2>{tr('admin.shopper.shoppers')}</h2>
      {d.shoppers.length === 0 ? (
        <p className="muted">{tr('admin.shopper.none')}</p>
      ) : (
        <div className="table-wrap panel flush" style={{ marginBottom: 16 }}>
          <table>
            <thead>
              <tr>
                <th>{tr('admin.shopper.business')}</th>
                <th>{tr('shopper.emirates')}</th>
                <th>{tr('admin.shopper.status')}</th>
                <th>
                  <span className="sr-only">{tr('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.shoppers.map((s) => (
                <tr key={s.businessId}>
                  <td>
                    <strong>{s.businessName[locale]}</strong>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {s.bio[locale]}
                      {s.specialties.length > 0 ? ` · ${s.specialties.join(', ')}` : ''}
                    </div>
                  </td>
                  <td>{s.emirates.join(', ')}</td>
                  <td>
                    {tr(`shopper.status.${s.status}`)}
                    <div className="muted" style={{ fontSize: 13 }}>
                      {date.format(new Date(s.submittedAt))} ·{' '}
                      {tr(
                        s.subscribed ? 'admin.shopper.subscribed' : 'admin.shopper.notSubscribed',
                      )}
                    </div>
                  </td>
                  <td>
                    {s.status === 'rejected' ? null : actions('profiles', s.businessId, s.status)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>{tr('admin.shopper.florists')}</h2>
      {d.giftPartners.length === 0 ? (
        <p className="muted">{tr('admin.shopper.none')}</p>
      ) : (
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th>{tr('admin.shopper.business')}</th>
                <th>{tr('admin.shopper.status')}</th>
                <th>
                  <span className="sr-only">{tr('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.giftPartners.map((g) => (
                <tr key={g.businessId}>
                  <td>
                    <strong>{g.businessName[locale]}</strong>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {g.note[locale]}
                    </div>
                  </td>
                  <td>
                    {tr(`shopper.status.${g.status}`)}
                    <div className="muted" style={{ fontSize: 13 }}>
                      {date.format(new Date(g.submittedAt))}
                    </div>
                  </td>
                  <td>
                    {g.status === 'rejected'
                      ? null
                      : actions('gift-partners', g.businessId, g.status)}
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
