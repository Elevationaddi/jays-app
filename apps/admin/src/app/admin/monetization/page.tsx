import { FEATURE_GROUPS, fils, formatAed } from '@jays/domain';
import type { MessageKey } from '@jays/i18n';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';
import { schedulePrice, setStatus } from './actions';

type Search = Promise<Record<string, string | undefined>>;
const STATUS_BADGE = { live: 'active', coming_soon: 'pending', disabled: 'disabled' } as const;

/**
 * Plans, add-ons, bundles and their prices (ADR-0049). Everyone with `finance.view` sees the
 * catalogue and price history; `monetization.manage` schedules prices and changes statuses. A
 * feature can go live only once it is built, and generative AI only once live AI is approved; the
 * API enforces both.
 */
export default async function MonetizationPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/monetization');
  if (!admin.capabilities.includes('finance.view')) {
    return (
      <Shell locale={locale} admin={admin} current="monetization">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const d = await api.adminBillingCatalog();
  const canManage = admin.capabilities.includes('monetization.manage');
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const m = (n: number) => formatAed(fils(n), locale);
  const priceText = (p: {
    interval: string;
    amountFils: number;
    fromPrice: boolean;
    unit: string;
  }) => {
    const amount = p.fromPrice
      ? tr('admin.monetization.from', { price: m(p.amountFils) })
      : m(p.amountFils);
    const base = tr(`admin.monetization.interval.${p.interval}` as MessageKey, { price: amount });
    return p.unit === 'business'
      ? base
      : `${base} ${tr(`admin.monetization.unit.${p.unit}` as MessageKey)}`;
  };
  const statusForm = (target: 'product' | 'feature', key: string, current: string) =>
    canManage ? (
      <form action={setStatus} className="inline-form">
        <input type="hidden" name="target" value={target} />
        <input type="hidden" name="key" value={key} />
        <label className="sr-only" htmlFor={`${target}-${key}-status`}>
          {tr('admin.monetization.status')}
        </label>
        <select id={`${target}-${key}-status`} name="status" defaultValue={current}>
          {(['live', 'coming_soon', 'disabled'] as const).map((s) => (
            <option key={s} value={s}>
              {tr(`admin.monetization.status.${s}`)}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor={`${target}-${key}-reason`}>
          {tr('admin.monetization.reason')}
        </label>
        <input
          id={`${target}-${key}-reason`}
          name="reason"
          required
          minLength={3}
          maxLength={500}
          placeholder={tr('admin.monetization.reason')}
        />
        <button className="btn secondary" type="submit">
          {tr('admin.monetization.setStatus')}
        </button>
      </form>
    ) : null;

  return (
    <Shell locale={locale} admin={admin} current="monetization">
      <PageHead title={tr('admin.monetization.title')} />
      <div className="alert info">{tr('admin.monetization.intro')}</div>
      <p>
        <a href="/admin/monetization/service-fees">{tr('admin.serviceFee.title')}</a>
        {' · '}
        <a href="/admin/monetization/subscriptions">{tr('admin.subscriptions.title')}</a>
        {' · '}
        <a href="/admin/monetization/ads">{tr('admin.ads.title')}</a>
        {' · '}
        <a href="/admin/monetization/revenue">{tr('admin.revenue.title')}</a>
        {' · '}
        <a href="/admin/monetization/shopper">{tr('admin.shopper.title')}</a>
      </p>
      {d.liveAiApproved ? null : (
        <div className="alert info">{tr('admin.monetization.liveAiOff')}</div>
      )}
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('common.saved')}
        </div>
      ) : null}
      <ErrorAlert locale={locale} code={params['error']} />

      {FEATURE_GROUPS.filter((g) => d.products.some((p) => p.group === g)).map((group) => (
        <section key={group} style={{ marginTop: 24 }}>
          <h2>{tr(`admin.monetization.group.${group}`)}</h2>
          <div className="table-wrap panel flush">
            <table>
              <thead>
                <tr>
                  <th>{tr('admin.monetization.product')}</th>
                  <th>{tr('admin.monetization.price')}</th>
                  <th>{tr('admin.monetization.includes')}</th>
                  <th>{tr('admin.monetization.status')}</th>
                </tr>
              </thead>
              <tbody>
                {d.products
                  .filter((p) => p.group === group)
                  .map((p) => (
                    <tr key={p.key}>
                      <td>
                        {p.name[locale]}
                        <div className="muted ltr">{p.key}</div>
                        <div className="muted">{tr(`admin.monetization.kind.${p.kind}`)}</div>
                      </td>
                      <td>
                        {p.prices.map((x) => (
                          <div key={x.interval}>
                            {priceText(x)}
                            {x.next ? (
                              <div className="muted">
                                {tr('admin.monetization.next', {
                                  date: date.format(new Date(x.next.effectiveAt)),
                                  price: m(x.next.amountFils),
                                })}
                              </div>
                            ) : null}
                          </div>
                        ))}
                      </td>
                      <td className="muted">
                        {p.grants
                          .map((g) =>
                            g.limit === null ? g.name[locale] : `${g.name[locale]} (${g.limit})`,
                          )
                          .join(' · ')}
                      </td>
                      <td>
                        <span className={`badge ${STATUS_BADGE[p.status]}`}>
                          {tr(`admin.monetization.status.${p.status}`)}
                        </span>
                        <div className="muted">
                          {tr(
                            p.purchasable
                              ? 'admin.monetization.forSale'
                              : 'admin.monetization.notForSale',
                          )}
                        </div>
                        {statusForm('product', p.key, p.status)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {canManage ? (
        <section className="card" style={{ marginTop: 24, maxWidth: 640 }}>
          <h2>{tr('admin.monetization.schedule')}</h2>
          <p className="muted">{tr('admin.monetization.scheduleIntro')}</p>
          <form action={schedulePrice}>
            <div className="field">
              <label htmlFor="productKey">{tr('admin.monetization.productKey')}</label>
              <select id="productKey" name="productKey" required>
                {d.products.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name[locale]} ({p.key})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="interval">{tr('admin.monetization.interval')}</label>
              <select id="interval" name="interval" required>
                {(['month', 'year', 'week', 'campaign', 'one_time'] as const).map((i) => (
                  <option key={i} value={i}>
                    {tr(`admin.monetization.interval.${i}`, { price: '…' })}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="unit">{tr('admin.monetization.unitLabel')}</label>
              <select id="unit" name="unit" defaultValue="business">
                <option value="business">—</option>
                {(['seat', 'branch', 'area', 'city'] as const).map((u) => (
                  <option key={u} value={u}>
                    {tr(`admin.monetization.unit.${u}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="amount">{tr('admin.monetization.amount')}</label>
              <input
                id="amount"
                name="amount"
                required
                inputMode="decimal"
                pattern="\d{1,7}(\.\d{1,2})?"
                className="ltr"
              />
            </div>
            <div className="field">
              <label className="check">
                <input type="checkbox" name="fromPrice" /> {tr('admin.monetization.fromPriceLabel')}
              </label>
            </div>
            <div className="field">
              <label htmlFor="effectiveAt">{tr('admin.monetization.effectiveAt')}</label>
              <input id="effectiveAt" name="effectiveAt" type="datetime-local" />
            </div>
            <div className="field">
              <label htmlFor="reason">{tr('admin.monetization.reason')}</label>
              <input id="reason" name="reason" required minLength={3} maxLength={500} />
            </div>
            <button className="btn" type="submit">
              {tr('admin.monetization.scheduleButton')}
            </button>
          </form>
        </section>
      ) : null}

      <section style={{ marginTop: 24 }}>
        <h2>{tr('admin.monetization.features')}</h2>
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th>{tr('admin.monetization.features')}</th>
                <th>{tr('admin.monetization.status')}</th>
              </tr>
            </thead>
            <tbody>
              {d.features.map((f) => (
                <tr key={f.key}>
                  <td>
                    {f.name[locale]}
                    <div className="muted ltr">{f.key}</div>
                    {f.generativeAi ? (
                      <div className="muted">{tr('admin.monetization.generative')}</div>
                    ) : null}
                  </td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[f.status]}`}>
                      {tr(`admin.monetization.status.${f.status}`)}
                    </span>
                    {statusForm('feature', f.key, f.status)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ marginTop: 24 }}>
        <h2>{tr('admin.monetization.history')}</h2>
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th>{tr('admin.monetization.product')}</th>
                <th>{tr('admin.monetization.price')}</th>
                <th>{tr('admin.monetization.effective')}</th>
                <th>{tr('admin.monetization.reason')}</th>
                <th>{tr('admin.monetization.by')}</th>
              </tr>
            </thead>
            <tbody>
              {d.priceHistory.slice(0, 200).map((v) => (
                <tr key={v.id}>
                  <td className="ltr">{v.productKey}</td>
                  <td>
                    {priceText(v)}
                    {v.inForce ? (
                      <div className="muted">{tr('admin.monetization.inForce')}</div>
                    ) : null}
                  </td>
                  <td>{date.format(new Date(v.effectiveAt))}</td>
                  <td className="muted">{v.reason}</td>
                  <td className="muted">{v.createdBy?.name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Shell>
  );
}
