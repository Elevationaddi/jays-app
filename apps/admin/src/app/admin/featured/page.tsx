import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';
import { addFeatured, removeFeatured } from '../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * A-40 Featured products and businesses (ADR-0043): what operations shows in the Featured rows of
 * the Shop and Book homes, in position order. Editorial, never paid placement. An item stops
 * showing by itself when its business or product is no longer on sale. Every change is audited.
 */
export default async function FeaturedPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/featured');
  if (!admin.capabilities.includes('promotions.manage')) {
    return (
      <Shell locale={locale} admin={admin} current="featured">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const [list, products, venues, stores] = await Promise.all([
    api.adminFeatured(),
    api.products({ limit: 50 }).catch(() => ({ items: [] })),
    api.venues({ limit: 50 }).catch(() => ({ items: [] })),
    api.stores({ mode: 'shop', limit: 50 }).catch(() => ({ items: [] })),
  ]);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  return (
    <Shell locale={locale} admin={admin} current="featured">
      <PageHead title={tr('admin.featured.title')} />
      <p className="muted">{tr('admin.featured.intro')}</p>
      <ErrorAlert locale={locale} code={params['error']} />
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('admin.featured.saved')}
        </div>
      ) : null}
      {list.items.length === 0 ? <p className="muted">{tr('admin.featured.empty')}</p> : null}
      {list.items.length > 0 ? (
        <div className="table-wrap panel flush">
          <table>
            <thead>
              <tr>
                <th scope="col">{tr('admin.featured.home')}</th>
                <th scope="col">{tr('admin.featured.item')}</th>
                <th scope="col">{tr('admin.featured.position')}</th>
                <th scope="col">{tr('admin.featured.dates')}</th>
                <th scope="col">{tr('admin.featured.state')}</th>
                <th scope="col">{tr('promotions.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((f) => (
                <tr key={f.id}>
                  <td>{tr(`admin.featured.mode.${f.mode}`)}</td>
                  <td>
                    {f.kind === 'product' && f.productTitle ? (
                      <>
                        {f.productTitle[locale]}
                        <div className="muted">{f.businessName[locale]}</div>
                      </>
                    ) : (
                      <Link href={`/admin/businesses/${f.businessId}`}>
                        {f.businessName[locale]}
                      </Link>
                    )}
                    <div className="muted">{tr(`admin.featured.kind.${f.kind}`)}</div>
                  </td>
                  <td>{f.position}</td>
                  <td>
                    {date.format(new Date(f.startsAt))}
                    {f.endsAt ? ` – ${date.format(new Date(f.endsAt))}` : ''}
                  </td>
                  <td>
                    <span className={`badge ${f.live ? 'active' : 'archived'}`}>
                      {tr(f.live ? 'admin.featured.live' : 'admin.featured.notLive')}
                    </span>
                  </td>
                  <td>
                    <form action={removeFeatured}>
                      <input type="hidden" name="featuredId" value={f.id} />
                      <button className="btn secondary" type="submit">
                        {tr('admin.featured.remove')}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="grid2" style={{ marginTop: 24 }}>
        <section className="card" aria-labelledby="add-product">
          <h2 id="add-product">{tr('admin.featured.addProduct')}</h2>
          <form action={addFeatured}>
            <input type="hidden" name="kind" value="product" />
            <input type="hidden" name="mode" value="shop" />
            <div className="field">
              <label htmlFor="productId">{tr('admin.featured.product')}</label>
              <select id="productId" name="productId" required>
                {products.items.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title[locale]}
                  </option>
                ))}
              </select>
            </div>
            <PositionAndDates tr={tr} prefix="p" />
            <button className="btn" type="submit" disabled={products.items.length === 0}>
              {tr('admin.featured.add')}
            </button>
          </form>
        </section>
        <section className="card" aria-labelledby="add-business">
          <h2 id="add-business">{tr('admin.featured.addBusiness')}</h2>
          <form action={addFeatured}>
            <input type="hidden" name="kind" value="business" />
            <div className="field">
              <label htmlFor="businessChoice">{tr('admin.featured.business')}</label>
              <select id="businessChoice" name="businessChoice" required>
                {stores.items.map((s) => (
                  <option key={`shop:${s.id}`} value={`shop:${s.id}`}>
                    {tr('admin.featured.mode.shop')} · {s.name[locale]}
                  </option>
                ))}
                {venues.items.map((v) => (
                  <option key={`services:${v.businessId}`} value={`services:${v.businessId}`}>
                    {tr('admin.featured.mode.services')} · {v.name[locale]}
                  </option>
                ))}
              </select>
            </div>
            <PositionAndDates tr={tr} prefix="b" />
            <button
              className="btn"
              type="submit"
              disabled={stores.items.length + venues.items.length === 0}
            >
              {tr('admin.featured.add')}
            </button>
          </form>
        </section>
      </div>
    </Shell>
  );
}

function PositionAndDates({
  tr,
  prefix,
}: {
  tr: Awaited<ReturnType<typeof translator>>['tr'];
  prefix: string;
}) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${prefix}-position`}>{tr('admin.featured.position')}</label>
        <input
          id={`${prefix}-position`}
          name="position"
          type="number"
          min={0}
          max={999}
          defaultValue={0}
          dir="ltr"
        />
        <span className="hint">{tr('admin.featured.positionHint')}</span>
      </div>
      <div className="field">
        <label htmlFor={`${prefix}-endsAt`}>{tr('admin.featured.endsAt')}</label>
        <input id={`${prefix}-endsAt`} name="endsAt" type="datetime-local" />
      </div>
    </>
  );
}
