import Link from 'next/link';
import { ErrorAlert } from '../../../../components/ErrorAlert';
import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';
import { createIncident } from '../../settings-actions';

type Search = Promise<Record<string, string | undefined>>;

/** Security incident register (ADR-0045): compliance and operations. */
export default async function IncidentsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/settings/incidents');
  if (!admin.capabilities.includes('incidents.manage')) {
    return (
      <Shell locale={locale} admin={admin} current="settings">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const incidents = await api.adminIncidents();
  const when = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  return (
    <Shell locale={locale} admin={admin} current="settings">
      <p>
        <Link href="/admin/settings">{tr('admin.settings.title')}</Link>
      </p>
      <PageHead title={tr('admin.incidents.title')} />
      <p className="muted">{tr('admin.incidents.intro')}</p>
      <ErrorAlert locale={locale} code={params['error']} />
      {incidents.length === 0 ? (
        <p className="muted">{tr('admin.incidents.none')}</p>
      ) : (
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th>{tr('admin.incidents.field.title')}</th>
                <th>{tr('admin.incidents.field.severity')}</th>
                <th>{tr('admin.incidents.field.status')}</th>
                <th>{tr('admin.incidents.field.detected')}</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((i) => (
                <tr key={i.id}>
                  <td>
                    <Link href={`/admin/settings/incidents/${i.id}`}>{i.title}</Link>
                  </td>
                  <td>{tr(`admin.incidents.severity.${i.severity}`)}</td>
                  <td>{tr(`admin.incidents.status.${i.status}`)}</td>
                  <td>{when.format(new Date(i.detectedAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>{tr('admin.incidents.new')}</h2>
      <form action={createIncident} className="stack">
        <label>
          {tr('admin.incidents.field.title')}
          <input name="title" required minLength={3} maxLength={200} />
        </label>
        <label>
          {tr('admin.incidents.field.severity')}
          <select name="severity" defaultValue="medium">
            {(['low', 'medium', 'high', 'critical'] as const).map((s) => (
              <option key={s} value={s}>
                {tr(`admin.incidents.severity.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr('admin.incidents.field.summary')}
          <textarea name="summary" required minLength={3} maxLength={4000} rows={4} />
        </label>
        <label className="checkbox">
          <input type="checkbox" name="personalData" /> {tr('admin.incidents.field.personalData')}
        </label>
        <button className="btn" type="submit">
          {tr('admin.incidents.new')}
        </button>
      </form>
    </Shell>
  );
}
