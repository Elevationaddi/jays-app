import Link from 'next/link';
import { Workspace, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { markAlertsRead } from '../marketplace-actions';

/**
 * Alerts (ADR-0042): the in-app notifications for this business (new orders, bookings,
 * cancellations, reviews, returns, pilot reminders). Which ones arrive is set in Settings.
 */
export default async function AlertsPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const path = `/business/${businessId}/notifications`;
  const page = await (await serverApi()).notifications({ limit: 50 });
  // A member's inbox also holds their own customer notifications; show this business's only.
  const prefix = `/business/${businessId}`;
  const items = page.items.filter((n) => n.link?.startsWith(prefix));
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  return (
    <Workspace
      locale={locale}
      business={business}
      tab="notifications"
      path={path}
      title={tr('alerts.title')}
      intro={tr('alerts.intro')}
    >
      {items.some((n) => !n.readAt) ? (
        <form action={markAlertsRead}>
          <input type="hidden" name="businessId" value={businessId} />
          <button className="btn secondary" type="submit">
            {tr('alerts.markRead')}
          </button>
        </form>
      ) : null}
      {items.length === 0 ? <p className="muted">{tr('alerts.empty')}</p> : null}
      <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
        {items.map((n) => (
          <li key={n.id} className="card">
            <p className="meta">
              <strong>{n.title}</strong>
              {!n.readAt ? <span className="badge active">{tr('alerts.new')}</span> : null}
              <span className="muted">{date.format(new Date(n.createdAt))}</span>
            </p>
            <p>{n.body}</p>
            {n.link ? <Link href={n.link}>{tr('alerts.open')}</Link> : null}
          </li>
        ))}
      </ul>
    </Workspace>
  );
}
