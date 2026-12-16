import { randomUUID } from 'node:crypto';
import { STOCK_ADJUST_REASONS } from '@jays/domain';
import Link from 'next/link';
import { Workspace, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { adjustStock } from '../catalog-actions';

type Search = Promise<Record<string, string | undefined>>;

export default async function InventoryPage({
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
  const path = `/business/${businessId}/inventory`;
  const frame = { locale, business, tab: 'inventory' as const, path, title: tr('inventory.title') };
  if (!business.myCapabilities.includes('inventory.adjust')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const lowOnly = query['low'] === '1';
  const page = await (
    await serverApi()
  ).inventory(businessId, { ...(lowOnly ? { lowStock: 'true' as const } : {}), limit: 100 });
  const all = lowOnly
    ? (await (await serverApi()).inventory(businessId, { limit: 100 })).items
    : page.items;
  const live = all.filter((i) => i.status === 'active');
  const kpis: { label: string; value: number; warm?: boolean }[] = [
    { label: tr('joie.inv.units'), value: live.reduce((n, i) => n + i.stockOnHand, 0) },
    { label: tr('inventory.low'), value: live.filter((i) => i.lowStock).length, warm: true },
    { label: tr('joie.inv.out'), value: live.filter((i) => i.stockAvailable <= 0).length },
    { label: tr('joie.inv.reserved'), value: live.reduce((n, i) => n + i.stockReserved, 0) },
  ];
  const hidden = (variantId: string) => (
    <>
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="variantId" value={variantId} />
      <input type="hidden" name="idempotencyKey" value={`stock-${randomUUID()}`} />
    </>
  );
  return (
    <Workspace
      {...frame}
      subtitle={tr('joie.inv.subtitle', { n: kpis[1]?.value ?? 0 })}
      actions={
        <a className="btn secondary" href={`${path}/export`} download>
          {tr('joie.inv.export')}
        </a>
      }
      error={query['error']}
      notice={query['saved'] ? tr('inventory.saved') : undefined}
    >
      <div className="kpi-grid">
        {kpis.map((k) => (
          <div key={k.label} className={`kpi${k.warm && k.value ? ' warm' : ''}`}>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value">{k.value}</div>
          </div>
        ))}
      </div>
      <div className="filter-row">
        <nav className="seg-chips" aria-label={tr('inventory.title')}>
          <Link href={path} aria-current={!lowOnly ? 'page' : undefined}>
            {tr('inventory.all')}
          </Link>
          <Link href={`${path}?low=1`} aria-current={lowOnly ? 'page' : undefined}>
            {tr('inventory.lowOnly')}
          </Link>
        </nav>
      </div>
      {page.items.length === 0 ? (
        <p className="muted">{tr('inventory.empty')}</p>
      ) : (
        <ul className="table-list">
          {page.items.map((i) => {
            const name = `${i.productTitle[locale]} · ${i.variantName[locale]}`;
            const state =
              i.stockAvailable <= 0 ? 'out' : i.lowStock ? 'low' : ('ok' as 'out' | 'low' | 'ok');
            return (
              <li key={i.variantId} className="table-row">
                <span className="row-main">
                  <strong>{i.productTitle[locale]}</strong>
                  <span>
                    {i.variantName[locale]} · SKU <span className="ltr-inline">{i.sku}</span>
                    {i.stockReserved ? ` · ${tr('inventory.reserved')} ${i.stockReserved}` : ''}
                  </span>
                </span>
                <span className="stepper">
                  <form action={adjustStock}>
                    {hidden(i.variantId)}
                    <input type="hidden" name="delta" value="-1" />
                    <input type="hidden" name="reason" value="correction" />
                    <button
                      type="submit"
                      aria-label={tr('joie.inv.minus', { name })}
                      disabled={i.stockOnHand <= 0}
                    >
                      −
                    </button>
                  </form>
                  <strong className={state === 'out' ? 'out' : undefined}>
                    {i.stockAvailable}
                  </strong>
                  <form action={adjustStock}>
                    {hidden(i.variantId)}
                    <input type="hidden" name="delta" value="1" />
                    <input type="hidden" name="reason" value="restock" />
                    <button type="submit" aria-label={tr('joie.inv.plus', { name })}>
                      +
                    </button>
                  </form>
                </span>
                <span className="row-stock">
                  {tr('joie.inv.alertAt', { n: i.lowStockThreshold })}
                </span>
                <span className="row-tags">
                  <span
                    className={`badge ${state === 'out' ? 'rejected' : state === 'low' ? 'pending' : 'completed'}`}
                  >
                    {state === 'out'
                      ? tr('joie.inv.out')
                      : state === 'low'
                        ? tr('inventory.low')
                        : tr('joie.inv.ok')}
                  </span>
                </span>
                <details className="row-more">
                  <summary>{tr('joie.inv.more')}</summary>
                  <form action={adjustStock} className="action-row">
                    {hidden(i.variantId)}
                    <label className="sr-only" htmlFor={`d-${i.variantId}`}>
                      {tr('inventory.delta')}
                    </label>
                    <input
                      id={`d-${i.variantId}`}
                      name="delta"
                      type="number"
                      required
                      min={-100000}
                      max={100000}
                      dir="ltr"
                      style={{ width: 90 }}
                      title={tr('inventory.delta')}
                      placeholder="±"
                    />
                    <label className="sr-only" htmlFor={`r-${i.variantId}`}>
                      {tr('inventory.reason')}
                    </label>
                    <select id={`r-${i.variantId}`} name="reason" defaultValue="restock">
                      {STOCK_ADJUST_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {tr(`stockReason.${r}`)}
                        </option>
                      ))}
                    </select>
                    <button className="btn secondary compact" type="submit">
                      {tr('inventory.adjust')}
                    </button>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </Workspace>
  );
}
