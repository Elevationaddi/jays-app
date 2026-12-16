import { ADMIN_ALERT_CAPABILITY, ADMIN_ALERT_TYPES } from '@jays/domain';
import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';
import { markAdminAlertsRead, saveAlertPreferences } from '../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * A-39 Notification centre (ADR-0043): alerts this admin's role can act on (businesses waiting
 * for review, escalated tickets, disputes, reconciliation differences), newest first, with
 * read state per admin and the alert types they have muted. In-app only.
 */
export default async function AlertsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/alerts');
  const unreadOnly = params['unread'] === '1';
  const [page, prefs] = await Promise.all([
    api.adminAlerts({ limit: 50, ...(unreadOnly ? { unread: 'true' as const } : {}) }),
    api.adminAlertPreferences(),
  ]);
  const visibleTypes = ADMIN_ALERT_TYPES.filter((t) =>
    admin.capabilities.includes(ADMIN_ALERT_CAPABILITY[t]),
  );
  const when = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  return (
    <Shell locale={locale} admin={admin} current="alerts">
      <PageHead title={tr('admin.alerts.title')} />
      <p className="muted">{tr('admin.alerts.intro')}</p>
      <ErrorAlert locale={locale} code={params['error']} />
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('admin.alerts.saved')}
        </div>
      ) : null}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <strong>{tr('admin.alerts.unread', { n: page.unread })}</strong>
        <Link className={unreadOnly ? 'btn secondary' : 'btn'} href="/admin/alerts">
          {tr('admin.alerts.all')}
        </Link>
        <Link className={unreadOnly ? 'btn' : 'btn secondary'} href="/admin/alerts?unread=1">
          {tr('admin.alerts.unreadOnly')}
        </Link>
        {page.unread > 0 ? (
          <form action={markAdminAlertsRead}>
            <button className="btn secondary" type="submit">
              {tr('admin.alerts.markAll')}
            </button>
          </form>
        ) : null}
      </div>
      {page.items.length === 0 ? <p className="muted">{tr('admin.alerts.empty')}</p> : null}
      <ul className="list" style={{ marginTop: 16 }}>
        {page.items.map((a) => (
          <li key={a.id} className="card">
            <p className="meta">
              <strong>{a.title[locale]}</strong>
              {!a.readAt ? <span className="badge active">{tr('admin.alerts.new')}</span> : null}
              <span className="muted">{when.format(new Date(a.createdAt))}</span>
            </p>
            <p>{a.body[locale]}</p>
            <div className="row" style={{ gap: 8 }}>
              {a.link ? (
                <Link className="btn secondary" href={a.link}>
                  {tr('admin.alerts.open')}
                </Link>
              ) : null}
              {!a.readAt ? (
                <form action={markAdminAlertsRead}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn ghost" type="submit">
                    {tr('admin.alerts.markRead')}
                  </button>
                </form>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <section className="card" aria-labelledby="prefs" style={{ marginTop: 24 }}>
        <h2 id="prefs">{tr('admin.alerts.preferences')}</h2>
        <p className="muted">{tr('admin.alerts.preferencesHint')}</p>
        <form action={saveAlertPreferences}>
          {visibleTypes.map((t) => (
            <input key={`v-${t}`} type="hidden" name="visible" value={t} />
          ))}
          {visibleTypes.map((t) => (
            <label key={t} className="check" style={{ display: 'block', marginBottom: 8 }}>
              <input
                type="checkbox"
                name="show"
                value={t}
                defaultChecked={!prefs.muted.includes(t)}
              />{' '}
              {tr(`admin.alerts.type.${t}`)}
            </label>
          ))}
          {visibleTypes.length === 0 ? <p className="muted">{tr('admin.alerts.noTypes')}</p> : null}
          {ADMIN_ALERT_TYPES.filter((t) => !visibleTypes.includes(t)).map((t) =>
            prefs.muted.includes(t) ? (
              <input key={t} type="hidden" name="keepMuted" value={t} />
            ) : null,
          )}
          <button className="btn" type="submit">
            {tr('common.save')}
          </button>
        </form>
      </section>
    </Shell>
  );
}
