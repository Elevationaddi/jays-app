import { ApiClientError } from '@jays/api-client';
import { ErrorAlert } from '../../../../components/ErrorAlert';
import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';
import { createRule, setPricingModel } from './actions';

type Search = Promise<Record<string, string | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLANS = ['plan.retail', 'plan.services', 'plan.complete'] as const;
const EMIRATES = ['AUH', 'DXB', 'SHJ', 'AJM', 'UAQ', 'RAK', 'FUJ'] as const;

/**
 * Customer service fee rules and each business's pricing model (ADR-0049 section 3). Viewing
 * needs `finance.view`; changes need `monetization.manage`. Production refuses switching a
 * business to the subscription model until the founder approves the cutover.
 */
export default async function ServiceFeesPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/monetization/service-fees');
  if (!admin.capabilities.includes('finance.view')) {
    return (
      <Shell locale={locale} admin={admin} current="monetization">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const canManage = admin.capabilities.includes('monetization.manage');
  const { rules } = await api.adminServiceFeeRules();
  const businessId = params['business'] && UUID.test(params['business']) ? params['business'] : '';
  let model: Awaited<ReturnType<typeof api.adminBusinessPricingModel>> | null = null;
  let notFound = false;
  if (businessId) {
    try {
      model = await api.adminBusinessPricingModel(businessId);
    } catch (error) {
      if (!(error instanceof ApiClientError) || error.status !== 404) throw error;
      notFound = true;
    }
  }
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const pct = (bps: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
      style: 'percent',
      maximumFractionDigits: 2,
    }).format(bps / 10_000);
  const scope = (r: (typeof rules)[number]) =>
    [
      r.businessId ? tr('admin.serviceFee.scope.business', { id: r.businessId.slice(0, 8) }) : null,
      r.planKey ? r.planKey : null,
      r.categoryId ? tr('admin.serviceFee.scope.category', { id: r.categoryId.slice(0, 8) }) : null,
      r.emirate ? r.emirate : null,
    ]
      .filter(Boolean)
      .join(' · ') || tr('admin.serviceFee.scope.platform');

  return (
    <Shell locale={locale} admin={admin} current="monetization">
      <PageHead title={tr('admin.serviceFee.title')} />
      <div className="alert info">{tr('admin.serviceFee.intro')}</div>
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('common.saved')}
        </div>
      ) : null}
      <ErrorAlert locale={locale} code={params['error']} />

      <section style={{ marginTop: 24 }}>
        <h2>{tr('admin.serviceFee.pricingModel')}</h2>
        <form method="get" className="inline-form">
          <label htmlFor="pm-business">{tr('admin.serviceFee.businessId')}</label>
          <input
            id="pm-business"
            name="business"
            className="ltr"
            defaultValue={businessId}
            pattern="[0-9a-fA-F-]{36}"
            required
          />
          <button className="btn secondary" type="submit">
            {tr('admin.serviceFee.lookUp')}
          </button>
        </form>
        {notFound ? <div className="alert error">{tr('admin.serviceFee.noBusiness')}</div> : null}
        {model ? (
          <>
            <p>
              {tr(`admin.serviceFee.model.${model.model}`)}
              {model.planKey ? <span className="muted ltr"> · {model.planKey}</span> : null}
            </p>
            {model.cutoverApproved ? null : (
              <p className="muted">{tr('admin.serviceFee.cutoverPending')}</p>
            )}
            {model.history.length > 0 ? (
              <div className="table-wrap panel flush">
                <table>
                  <thead>
                    <tr>
                      <th>{tr('admin.serviceFee.model')}</th>
                      <th>{tr('admin.monetization.effective')}</th>
                      <th>{tr('admin.monetization.reason')}</th>
                      <th>{tr('admin.monetization.by')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.history.map((h) => (
                      <tr key={h.id}>
                        <td>
                          {tr(`admin.serviceFee.model.${h.model}`)}
                          {h.planKey ? <div className="muted ltr">{h.planKey}</div> : null}
                        </td>
                        <td>{date.format(new Date(h.effectiveAt))}</td>
                        <td className="muted">{h.reason}</td>
                        <td className="muted">{h.createdBy?.name ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {canManage ? (
              <form action={setPricingModel} className="stack" style={{ maxWidth: 520 }}>
                <input type="hidden" name="businessId" value={model.businessId} />
                <label htmlFor="pm-model">{tr('admin.serviceFee.model')}</label>
                <select id="pm-model" name="model" defaultValue={model.model}>
                  <option value="legacy_commission">
                    {tr('admin.serviceFee.model.legacy_commission')}
                  </option>
                  <option value="subscription">{tr('admin.serviceFee.model.subscription')}</option>
                </select>
                <label htmlFor="pm-plan">{tr('admin.serviceFee.plan')}</label>
                <select id="pm-plan" name="planKey" defaultValue={model.planKey ?? ''}>
                  <option value="">—</option>
                  {PLANS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <label htmlFor="pm-reason">{tr('admin.monetization.reason')}</label>
                <input id="pm-reason" name="reason" required minLength={3} maxLength={500} />
                <button className="btn" type="submit">
                  {tr('admin.serviceFee.switch')}
                </button>
              </form>
            ) : null}
          </>
        ) : null}
      </section>

      <section style={{ marginTop: 24 }}>
        <h2>{tr('admin.serviceFee.rules')}</h2>
        <p className="muted">{tr('admin.serviceFee.precedence')}</p>
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th>{tr('admin.serviceFee.scope')}</th>
                <th>{tr('admin.serviceFee.mode')}</th>
                <th>{tr('admin.serviceFee.rate')}</th>
                <th>{tr('admin.monetization.effective')}</th>
                <th>{tr('admin.monetization.reason')}</th>
              </tr>
            </thead>
            <tbody>
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    {tr('admin.serviceFee.none')}
                  </td>
                </tr>
              ) : (
                rules.map((r) => (
                  <tr key={r.id}>
                    <td className="ltr">{scope(r)}</td>
                    <td>{tr(`mode.${r.mode}`)}</td>
                    <td>
                      {pct(r.feeBps)}
                      {r.inForce ? (
                        <div className="muted">{tr('admin.monetization.inForce')}</div>
                      ) : null}
                    </td>
                    <td>{date.format(new Date(r.effectiveAt))}</td>
                    <td className="muted">{r.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {canManage ? (
        <section style={{ marginTop: 24 }}>
          <h2>{tr('admin.serviceFee.addRule')}</h2>
          <form action={createRule} className="stack" style={{ maxWidth: 520 }}>
            <label htmlFor="r-mode">{tr('admin.serviceFee.mode')}</label>
            <select id="r-mode" name="mode" defaultValue="shop">
              <option value="shop">{tr('mode.shop')}</option>
              <option value="services">{tr('mode.services')}</option>
            </select>
            <label htmlFor="r-plan">{tr('admin.serviceFee.plan')}</label>
            <select id="r-plan" name="planKey" defaultValue="">
              <option value="">—</option>
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <label htmlFor="r-business">{tr('admin.serviceFee.businessId')}</label>
            <input id="r-business" name="businessId" className="ltr" />
            <label htmlFor="r-category">{tr('admin.serviceFee.categoryId')}</label>
            <input id="r-category" name="categoryId" className="ltr" />
            <label htmlFor="r-emirate">{tr('admin.serviceFee.emirate')}</label>
            <select id="r-emirate" name="emirate" defaultValue="">
              <option value="">—</option>
              {EMIRATES.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
            <label htmlFor="r-rate">{tr('admin.serviceFee.ratePercent')}</label>
            <input id="r-rate" name="rate" inputMode="decimal" required className="ltr" />
            <label htmlFor="r-effective">{tr('admin.monetization.effective')}</label>
            <input id="r-effective" name="effectiveAt" type="datetime-local" />
            <label htmlFor="r-reason">{tr('admin.monetization.reason')}</label>
            <input id="r-reason" name="reason" required minLength={3} maxLength={500} />
            <button className="btn" type="submit">
              {tr('admin.serviceFee.addRule')}
            </button>
          </form>
        </section>
      ) : null}
    </Shell>
  );
}
