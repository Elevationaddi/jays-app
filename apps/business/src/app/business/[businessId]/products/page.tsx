import { PRODUCT_STATUSES } from '@jays/domain';
import Link from 'next/link';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;

export default async function ProductsPage({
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
  const path = `/business/${businessId}/products`;
  const frame = { locale, business, tab: 'products' as const, path, title: tr('products.title') };
  if (!business.myCapabilities.includes('catalog.manage')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const status = (PRODUCT_STATUSES as readonly string[]).includes(query['status'] ?? '')
    ? query['status']
    : undefined;
  const q = (query['q'] ?? '').trim().slice(0, 100);
  const api = await serverApi();
  const [page, all] = await Promise.all([
    api.merchantProducts(businessId, {
      ...(status ? { status } : {}),
      ...(q ? { q } : {}),
      ...(query['cursor'] ? { cursor: query['cursor'] } : {}),
      limit: 50,
    }),
    api.merchantProducts(businessId, { limit: 100 }),
  ]);
  const total = all.items.length;
  const inReview = all.items.filter((p) => p.status === 'submitted' || p.changesPending).length;
  const chip = (s: string | undefined) =>
    `${path}${s || q ? `?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(q ? { q } : {}) })}` : ''}`;
  return (
    <Workspace
      {...frame}
      subtitle={tr('joie.products.subtitle', {
        n: `${total}${all.nextCursor ? '+' : ''}`,
        m: inReview,
      })}
      actions={
        <Link className="btn compact" href={`${path}/new`}>
          {tr('products.new')}
        </Link>
      }
      error={query['error']}
      notice={query['saved'] ? tr('common.saved') : undefined}
    >
      <div className="filter-row">
        <nav className="seg-chips" aria-label={tr('products.title')}>
          <Link href={chip(undefined)} aria-current={!status ? 'page' : undefined}>
            {tr('admin.products.filter.all')}
            {!status ? ` · ${page.items.length}${page.nextCursor ? '+' : ''}` : ''}
          </Link>
          {PRODUCT_STATUSES.map((s) => (
            <Link key={s} href={chip(s)} aria-current={status === s ? 'page' : undefined}>
              {tr(`productStatus.${s}`)}
              {status === s ? ` · ${page.items.length}${page.nextCursor ? '+' : ''}` : ''}
            </Link>
          ))}
        </nav>
        <form method="get" action={path} className="search-box" role="search">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <label className="sr-only" htmlFor="q">
            {tr('joie.products.search')}
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder={tr('joie.common.search')}
            maxLength={100}
          />
        </form>
      </div>
      {page.items.length === 0 ? (
        <p className="muted">{tr('products.empty')}</p>
      ) : (
        <ul className="table-list">
          {page.items.map((p) => (
            <li key={p.id}>
              <Link href={`${path}/${p.id}`} className="table-row">
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt="" className="row-thumb" />
                ) : (
                  <span className="row-thumb" aria-hidden="true" />
                )}
                <span className="row-main">
                  <strong>{p.title[locale]}</strong>
                  <span>{tr('joie.products.options', { n: p.variantCount })}</span>
                </span>
                <span className="row-num">
                  {p.priceFromFils !== null ? money(p.priceFromFils, locale) : '—'}
                </span>
                <span
                  className={`row-stock${p.stockAvailable === 0 ? ' out' : p.stockAvailable <= 5 ? ' low' : ''}`}
                >
                  {p.stockAvailable === 0
                    ? tr('joie.products.outOfStock')
                    : tr('joie.products.inStock', { n: p.stockAvailable })}
                </span>
                <span className="row-tags">
                  {p.changesPending ? (
                    <span className="badge submitted">{tr('products.changesPending')}</span>
                  ) : null}
                  <span className={`badge ${p.status}`}>{tr(`productStatus.${p.status}`)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {page.nextCursor ? (
        <p style={{ marginTop: 16 }}>
          <Link
            className="btn secondary"
            href={`${path}?${new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}), cursor: page.nextCursor })}`}
          >
            {tr('common.next')}
          </Link>
        </p>
      ) : null}
    </Workspace>
  );
}
