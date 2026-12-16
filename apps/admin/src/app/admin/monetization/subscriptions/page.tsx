import { SUBSCRIPTION_STATUSES } from '@jays/domain';
import Link from 'next/link';
import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;

/**
 * Every business subscription (ADR-0049 section 8). Viewing needs `finance.view`; actions on a
 * subscription are on its own page and need `finance.manage`.
 */
export default async function SubscriptionsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/monetization/subscriptions');
  if (!admin.capabilities.includes('finance.view')) {
    return (
      <Shell locale={locale} admin={admin} current="monetization">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const status = (SUBSCRIPTION_STATUSES as readonly string[]).includes(params['status'] ?? '')
    ? params['status']
    : undefined;
  const rows = await api.adminSubscriptions(status ? { status } : {});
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
      <PageHead title={tr('admin.subscriptions.title')} />
      <div className="alert info">{tr('admin.subscriptions.intro')}</div>
      <form method="get" className="inline-form">
        <label htmlFor="sub-status">{tr('admin.subscriptions.status')}</label>
        <select id="sub-status" name="status" defaultValue={status ?? ''}>
          <option value="">{tr('admin.subscriptions.all')}</option>
          {SUBSCRIPTION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {tr(`subscription.status.${s}`)}
            </option>
          ))}
        </select>
        <button className="btn secondary" type="submit">
          {tr('admin.subscriptions.filter')}
        </button>
      </form>
      {rows.length === 0 ? (
        <p className="muted">{tr('admin.subscriptions.none')}</p>
      ) : (
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th>{tr('admin.subscriptions.business')}</th>
                <th>{tr('admin.subscriptions.plan')}</th>
                <th>{tr('admin.subscriptions.status')}</th>
                <th>{tr('admin.subscriptions.periodEnd')}</th>
                <th>{tr('admin.subscriptions.openInvoice')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link href={`/admin/monetization/subscriptions/${s.id}`}>
                      {s.business.name[locale]}
                    </Link>
                    {s.business.isDemo ? (
                      <span className="muted"> · {tr('admin.subscriptions.demo')}</span>
                    ) : null}
                  </td>
                  <td>
                    {s.planName[locale]} · {tr(`subscription.interval.${s.interval}`)}
                  </td>
                  <td>
                    {tr(`subscription.status.${s.status}`)}
                    {s.cancelAtPeriodEnd ? (
                      <div className="muted">{tr('subscription.endsAtPeriodEnd')}</div>
                    ) : null}
                  </td>
                  <td>{s.currentPeriodEnd ? date.format(new Date(s.currentPeriodEnd)) : '—'}</td>
                  <td>
                    {s.openInvoice ? (
                      <span className="ltr">
                        {s.openInvoice.number} · {money(s.openInvoice.totalFils)}
                      </span>
                    ) : (
                      '—'
                    )}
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
