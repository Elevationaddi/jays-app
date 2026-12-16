import { notFound } from 'next/navigation';
import { ErrorAlert } from '../../../../../components/ErrorAlert';
import { PageHead } from '../../../../../components/PageHead';
import { Shell } from '../../../../../components/Shell';
import { requireAdmin } from '../../../../../lib/admin';
import { translator } from '../../../../../lib/i18n';
import { updateIncident } from '../../../settings-actions';

type Params = Promise<{ incidentId: string }>;
type Search = Promise<Record<string, string | undefined>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One incident with its append-only timeline (ADR-0045). */
export default async function IncidentPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const { incidentId } = await params;
  const query = await searchParams;
  if (!UUID.test(incidentId)) notFound();
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin(`/admin/settings/incidents/${incidentId}`);
  if (!admin.capabilities.includes('incidents.manage')) {
    return (
      <Shell locale={locale} admin={admin} current="settings">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const incident = await api.adminIncident(incidentId).catch(() => null);
  if (!incident) notFound();
  const when = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  return (
    <Shell locale={locale} admin={admin} current="settings">
      <PageHead
        back={{ href: '/admin/settings/incidents', label: tr('admin.incidents.title') }}
        title={incident.title}
      />
      {query['saved'] ? (
        <div className="alert info" role="status">
          {tr('common.saved')}
        </div>
      ) : null}
      <ErrorAlert locale={locale} code={query['error']} />
      <dl className="kv">
        <dt>{tr('admin.incidents.field.severity')}</dt>
        <dd>{tr(`admin.incidents.severity.${incident.severity}`)}</dd>
        <dt>{tr('admin.incidents.field.status')}</dt>
        <dd>{tr(`admin.incidents.status.${incident.status}`)}</dd>
        <dt>{tr('admin.incidents.field.detected')}</dt>
        <dd>{when.format(new Date(incident.detectedAt))}</dd>
        <dt>{tr('admin.incidents.field.personalData')}</dt>
        <dd>{incident.personalDataInvolved ? '✓' : '–'}</dd>
      </dl>
      <p>{incident.summary}</p>
      <h2>{tr('admin.incidents.timeline')}</h2>
      <ol>
        {(incident.events ?? []).map((e) => (
          <li key={e.id}>
            <span className="muted">
              {when.format(new Date(e.at))} · {e.by}
            </span>
            <div>{e.note}</div>
          </li>
        ))}
      </ol>
      {incident.status !== 'resolved' ? (
        <form action={updateIncident} className="stack">
          <input type="hidden" name="incidentId" value={incident.id} />
          <label>
            {tr('admin.incidents.field.note')}
            <textarea name="note" required maxLength={2000} rows={3} />
          </label>
          <div className="row">
            <button className="btn secondary" type="submit" name="status" value="">
              {tr('admin.incidents.addNote')}
            </button>
            {incident.status === 'open' ? (
              <button className="btn secondary" type="submit" name="status" value="contained">
                {tr('admin.incidents.contain')}
              </button>
            ) : null}
            <button className="btn" type="submit" name="status" value="resolved">
              {tr('admin.incidents.resolve')}
            </button>
          </div>
        </form>
      ) : null}
    </Shell>
  );
}
