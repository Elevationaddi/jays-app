import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';
import { setSwitch } from '../settings-actions';

type Search = Promise<Record<string, string | undefined>>;

/** Changes that stop the marketplace for everyone need the key typed back (same rule as the API). */
const needsConfirm = (key: string, enabled: boolean) =>
  key === 'maintenance_mode'
    ? !enabled
    : enabled && (key === 'new_orders' || key === 'new_bookings');

const pct = (bps: number | null) =>
  bps === null ? '–' : `${(bps / 100).toFixed(2).replace(/\.00$/, '')}%`;

/**
 * Central platform settings (ADR-0045): configuration overview without secrets, maintenance mode
 * and feature switches (reason required, typed confirmation for the ones that stop the
 * marketplace) and the audited history. Commission rules, emirates, categories, pilot and legal
 * documents keep their own pages, linked from here.
 */
export default async function SettingsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/settings');
  if (!admin.capabilities.includes('operations.manage')) {
    return (
      <Shell locale={locale} admin={admin} current="settings">
        <PageHead title={tr('admin.settings.title')} />
        <ul>
          {admin.capabilities.includes('incidents.manage') ? (
            <li>
              <Link href="/admin/settings/incidents">{tr('admin.settings.incidentsLink')}</Link>
            </li>
          ) : null}
          {admin.capabilities.includes('customers.manage') ? (
            <li>
              <Link href="/admin/settings/risk">{tr('admin.settings.riskLink')}</Link>
            </li>
          ) : null}
        </ul>
      </Shell>
    );
  }
  const [overview, history] = await Promise.all([api.adminSettings(), api.adminSettingsHistory()]);
  const when = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const env = overview.environment;
  return (
    <Shell locale={locale} admin={admin} current="settings">
      <PageHead title={tr('admin.settings.title')} />
      <p className="muted">{tr('admin.settings.intro')}</p>
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('common.saved')}
        </div>
      ) : null}
      <ErrorAlert locale={locale} code={params['error']} />

      <h2>{tr('admin.settings.switches')}</h2>
      <div className="table-wrap panel flush">
        <table>
          <tbody>
            {overview.switches.map((s) => {
              // Maintenance is "on" when enabled; a feature is paused when not enabled.
              const target = !s.enabled;
              const confirm = needsConfirm(s.key, s.enabled);
              return (
                <tr key={s.key}>
                  <td>
                    <strong>{tr(`admin.settings.key.${s.key}`)}</strong>
                    <div className="muted ltr-inline">{s.key}</div>
                    {s.reason ? <div className="muted">{s.reason}</div> : null}
                  </td>
                  <td>
                    <span
                      className={
                        s.enabled === (s.key !== 'maintenance_mode')
                          ? 'badge active'
                          : 'badge pending'
                      }
                    >
                      {s.enabled ? tr('admin.settings.on') : tr('admin.settings.off')}
                    </span>
                    {s.isDefault ? (
                      <span className="muted"> ({tr('admin.settings.isDefault')})</span>
                    ) : null}
                  </td>
                  <td>
                    <form action={setSwitch} className="stack">
                      <input type="hidden" name="key" value={s.key} />
                      <input type="hidden" name="enabled" value={target ? 'on' : 'off'} />
                      <label>
                        {tr('admin.settings.reason')}
                        <input name="reason" required minLength={5} maxLength={500} />
                      </label>
                      {confirm ? (
                        <label>
                          {tr('admin.settings.confirmHint', { key: s.key })}
                          <input
                            name="confirm"
                            required
                            autoComplete="off"
                            className="ltr-inline"
                          />
                        </label>
                      ) : null}
                      {target && s.key === 'maintenance_mode' ? (
                        <>
                          <label>
                            {tr('admin.settings.messageEn')}
                            <input name="messageEn" maxLength={300} />
                          </label>
                          <label>
                            {tr('admin.settings.messageAr')}
                            <input name="messageAr" maxLength={300} dir="rtl" />
                          </label>
                        </>
                      ) : null}
                      <button className={confirm ? 'btn danger' : 'btn secondary'} type="submit">
                        {target ? tr('admin.settings.turnOn') : tr('admin.settings.turnOff')}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>{tr('admin.settings.environment')}</h2>
      <dl className="kv">
        {(
          [
            ['appEnv', env.appEnv],
            ['paymentProvider', env.paymentProvider],
            [
              'mockPaymentOutcomes',
              env.mockPaymentOutcomes ? tr('admin.settings.on') : tr('admin.settings.off'),
            ],
            ['notifications', env.notifications],
            ['push', env.push],
            ['storage', env.storage],
            ['malwareScanner', env.malwareScanner],
            ['documentUploads', env.documentUploads],
            ['signupMode', env.signupMode],
            ['schedules', env.schedules],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt>{tr(`admin.settings.env.${k}`)}</dt>
            <dd className="ltr-inline">{v}</dd>
          </div>
        ))}
      </dl>

      <h2>{tr('admin.settings.commission')}</h2>
      <dl className="kv">
        <div>
          <dt>{tr('admin.settings.defaultShop')}</dt>
          <dd>{pct(overview.commission.defaultBps.shop)}</dd>
        </div>
        <div>
          <dt>{tr('admin.settings.defaultServices')}</dt>
          <dd>{pct(overview.commission.defaultBps.services)}</dd>
        </div>
        <div>
          <dt>{tr('admin.settings.overrides')}</dt>
          <dd>{overview.commission.overrides}</dd>
        </div>
        <div>
          <dt>{tr('admin.settings.pilotActive')}</dt>
          <dd>{overview.commission.pilotPromotionsActive}</dd>
        </div>
      </dl>

      <h2>{tr('admin.settings.marketplace')}</h2>
      <dl className="kv">
        <div>
          <dt>{tr('admin.settings.emirates')}</dt>
          <dd>{overview.marketplace.emiratesEnabled}</dd>
        </div>
        <div>
          <dt>{tr('admin.settings.categories')}</dt>
          <dd>{overview.marketplace.categories}</dd>
        </div>
        <div>
          <dt>{tr('admin.settings.approvedBusinesses')}</dt>
          <dd>{overview.marketplace.approvedBusinesses}</dd>
        </div>
        <div>
          <dt>{tr('admin.settings.taxStatus')}</dt>
          <dd>{overview.tax.status}</dd>
        </div>
      </dl>

      <h2>{tr('admin.settings.links')}</h2>
      <ul>
        <li>
          <Link href="/admin/finance">{tr('admin.settings.manageCommission')}</Link>
        </li>
        <li>
          <Link href="/admin/operations">{tr('admin.nav.operations')}</Link>
        </li>
        <li>
          <Link href="/admin/content">{tr('admin.nav.content')}</Link>
        </li>
        <li>
          <Link href="/admin/pilot">{tr('admin.nav.pilot')}</Link>
        </li>
        <li>
          <Link href="/admin/legal">{tr('admin.nav.legal')}</Link>
        </li>
        <li>
          <Link href="/admin/settings/incidents">{tr('admin.settings.incidentsLink')}</Link>
        </li>
        <li>
          <Link href="/admin/settings/risk">{tr('admin.settings.riskLink')}</Link>
        </li>
      </ul>

      <h2>{tr('admin.settings.history')}</h2>
      <div className="table-wrap panel flush">
        <table>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td>{when.format(new Date(h.at))}</td>
                <td className="ltr-inline">{h.key}</td>
                <td>
                  {h.from ? tr('admin.settings.on') : tr('admin.settings.off')} →{' '}
                  {h.to ? tr('admin.settings.on') : tr('admin.settings.off')}
                </td>
                <td>{h.by}</td>
                <td>{h.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
