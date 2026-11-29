import { Workspace, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { saveSettings } from '../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * Business settings (ADR-0042): which in-app alerts the team receives, the default low-stock
 * level for new product variants, and the support contact shown to customers. Alerts are in-app
 * only (no email provider is used, ADR-0041).
 */
export default async function SettingsPage({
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
  const path = `/business/${businessId}/settings`;
  const frame = { locale, business, tab: 'settings' as const, path, title: tr('settings.title') };
  if (!business.myCapabilities.includes('settings.manage')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const s = await (await serverApi()).businessSettings(businessId);
  const toggle = (name: keyof typeof s, label: Parameters<typeof tr>[0]) => (
    <label className="check" style={{ display: 'block', marginBottom: 8 }}>
      <input type="checkbox" name={name} defaultChecked={Boolean(s[name])} /> {tr(label)}
    </label>
  );
  return (
    <Workspace
      {...frame}
      intro={tr('settings.intro')}
      error={query['error']}
      notice={query['saved'] ? tr('settings.saved') : undefined}
    >
      <form action={saveSettings} className="stack">
        <input type="hidden" name="businessId" value={businessId} />
        <section className="card" aria-labelledby="alerts">
          <h2 id="alerts">{tr('settings.alerts')}</h2>
          <p className="muted">{tr('settings.alertsHint')}</p>
          {toggle('notifyNewOrder', 'settings.notifyNewOrder')}
          {toggle('notifyNewBooking', 'settings.notifyNewBooking')}
          {toggle('notifyCancellation', 'settings.notifyCancellation')}
          {toggle('notifyReview', 'settings.notifyReview')}
        </section>
        <section className="card" aria-labelledby="stock">
          <h2 id="stock">{tr('settings.stock')}</h2>
          <div className="field">
            <label htmlFor="lowStockThreshold">{tr('settings.lowStock')}</label>
            <input
              id="lowStockThreshold"
              name="lowStockThreshold"
              type="number"
              min={0}
              max={1000}
              dir="ltr"
              style={{ width: 100 }}
              defaultValue={s.lowStockThreshold}
              required
            />
            <span className="hint">{tr('settings.lowStockHint')}</span>
          </div>
        </section>
        <section className="card" aria-labelledby="support">
          <h2 id="support">{tr('settings.support')}</h2>
          <div className="field">
            <label htmlFor="supportEmail">{tr('settings.supportEmail')}</label>
            <input
              id="supportEmail"
              name="supportEmail"
              type="email"
              dir="ltr"
              maxLength={254}
              defaultValue={s.supportEmail ?? ''}
            />
          </div>
          <div className="field">
            <label htmlFor="supportPhone">{tr('settings.supportPhone')}</label>
            <input
              id="supportPhone"
              name="supportPhone"
              type="tel"
              dir="ltr"
              maxLength={20}
              defaultValue={s.supportPhone ?? ''}
            />
            <span className="hint">{tr('settings.supportPhoneHint')}</span>
          </div>
        </section>
        <p>
          <button className="btn" type="submit">
            {tr('common.save')}
          </button>
        </p>
      </form>
    </Workspace>
  );
}
