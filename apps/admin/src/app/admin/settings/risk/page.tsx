import Link from 'next/link';
import { ErrorAlert } from '../../../../components/ErrorAlert';
import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';
import { reviewRiskFlag } from '../../settings-actions';

type Search = Promise<Record<string, string | undefined>>;

/** Risk flags for review and recent app errors (ADR-0045). Nothing is blocked automatically. */
export default async function RiskPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/settings/risk');
  const canFlags = admin.capabilities.includes('customers.manage');
  const canErrors = admin.capabilities.includes('operations.manage');
  if (!canFlags && !canErrors) {
    return (
      <Shell locale={locale} admin={admin} current="settings">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const [flags, errors] = await Promise.all([
    canFlags ? api.adminRiskFlags('open') : Promise.resolve([]),
    canErrors ? api.adminClientErrors() : Promise.resolve([]),
  ]);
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
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('common.saved')}
        </div>
      ) : null}
      <ErrorAlert locale={locale} code={params['error']} />
      {canFlags ? (
        <>
          <PageHead title={tr('admin.risk.title')} />
          <p className="muted">{tr('admin.risk.intro')}</p>
          {flags.length === 0 ? (
            <p className="muted">{tr('admin.risk.none')}</p>
          ) : (
            <div className="table-wrap panel flush">
              <table>
                <tbody>
                  {flags.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <strong>{tr(`admin.risk.kind.${f.kind}`)}</strong>
                        <div className="muted">{when.format(new Date(f.createdAt))}</div>
                      </td>
                      <td>
                        {f.subjectType === 'business' ? (
                          <Link href={`/admin/businesses/${f.subjectId}`}>
                            {tr('admin.risk.subject')}
                          </Link>
                        ) : (
                          <Link href={`/admin/customers/${f.subjectId}`}>
                            {tr('admin.risk.subject')}
                          </Link>
                        )}
                      </td>
                      <td className="ltr-inline">
                        {Object.entries(f.details)
                          .map(([k, v]) => `${k}: ${String(v)}`)
                          .join(', ')}
                      </td>
                      <td>
                        <form action={reviewRiskFlag} className="stack">
                          <input type="hidden" name="flagId" value={f.id} />
                          <label>
                            {tr('admin.risk.note')}
                            <input name="note" required minLength={3} maxLength={500} />
                          </label>
                          <div className="row">
                            <button
                              className="btn ghost"
                              type="submit"
                              name="status"
                              value="dismissed"
                            >
                              {tr('admin.risk.dismiss')}
                            </button>
                            <button
                              className="btn secondary"
                              type="submit"
                              name="status"
                              value="actioned"
                            >
                              {tr('admin.risk.action')}
                            </button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
      {canErrors ? (
        <>
          <h2>{tr('admin.risk.errorsTitle')}</h2>
          {errors.length === 0 ? (
            <p className="muted">{tr('admin.risk.errorsNone')}</p>
          ) : (
            <div className="table-wrap panel flush">
              <table>
                <tbody>
                  {errors.map((e) => (
                    <tr key={e.id}>
                      <td>{when.format(new Date(e.createdAt))}</td>
                      <td className="ltr-inline">
                        {e.app} · {e.platform} · {e.appVersion}
                      </td>
                      <td className="ltr-inline">{e.route ?? ''}</td>
                      <td>{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </Shell>
  );
}
