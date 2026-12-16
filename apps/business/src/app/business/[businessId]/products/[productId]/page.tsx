import { ApiClientError } from '@jays/api-client';
import { PRODUCT_IMAGES_MAX, canEditProduct, canSubmitProduct } from '@jays/domain';
import { notFound } from 'next/navigation';
import { ProductFields, VariantFields } from '../../../../../components/ProductFields';
import { Workspace, loadBusiness, money } from '../../../../../components/Workspace';
import { serverApi } from '../../../../../lib/api';
import { translator } from '../../../../../lib/i18n';
import {
  addVariant,
  archiveProduct,
  removeProductImage,
  submitProduct,
  updateProduct,
  updateVariant,
  uploadProductImage,
} from '../../catalog-actions';

type Search = Promise<Record<string, string | undefined>>;

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; productId: string }>;
  searchParams: Search;
}) {
  const { businessId, productId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const api = await serverApi();
  let product;
  try {
    product = await api.merchantProduct(businessId, productId);
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 404 || error.status === 400))
      notFound();
    throw error;
  }
  const [categories, brands] = await Promise.all([api.categories('shop'), api.brands()]);
  const editable = canEditProduct(product.status);
  const hidden = (
    <>
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="productId" value={productId} />
    </>
  );
  const banner =
    product.status === 'submitted'
      ? { kind: 'info', text: tr('product.inReview') }
      : product.status === 'suspended'
        ? {
            kind: 'error',
            text: tr('product.suspended', { reason: product.suspensionReason ?? '' }),
          }
        : product.changesPending
          ? { kind: 'info', text: tr('product.editsPending') }
          : product.reviewReason
            ? { kind: 'error', text: tr('product.rejected', { reason: product.reviewReason }) }
            : null;

  return (
    <Workspace
      locale={locale}
      business={business}
      tab="products"
      path={`/business/${businessId}/products/${productId}`}
      title={product.draft.title[locale]}
      error={query['error']}
      notice={
        query['submitted']
          ? tr('product.submitted')
          : query['saved']
            ? tr('common.saved')
            : undefined
      }
      subtitle={tr('joie.products.options', { n: product.variants.length })}
      back={{ href: `/business/${businessId}/products`, label: tr('business.nav.products') }}
      actions={
        <>
          <span className={`badge ${product.status}`}>{tr(`productStatus.${product.status}`)}</span>
          {product.status !== 'archived' ? (
            <button className="btn secondary compact" type="submit" form="archive-form">
              {tr('product.archive')}
            </button>
          ) : null}
          {editable ? (
            <button className="btn secondary compact" type="submit" form="product-form">
              {tr('product.save')}
            </button>
          ) : null}
          {canSubmitProduct(product.status) ? (
            <button className="btn compact" type="submit" form="submit-form">
              {tr('product.submit')}
            </button>
          ) : null}
        </>
      }
    >
      {banner ? (
        <div className={`status-banner ${banner.kind === 'error' ? 'error' : 'warm'}`}>
          {banner.text}
        </div>
      ) : null}
      <form id="archive-form" action={archiveProduct} hidden>
        {hidden}
      </form>
      <form id="submit-form" action={submitProduct} hidden>
        {hidden}
      </form>
      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel" aria-labelledby="images-title">
            <h2 id="images-title" className="panel-title">
              {tr('product.images')}
            </h2>
            <p className="muted" style={{ margin: 0 }} id="images-hint">
              {tr('product.images.hint')}
            </p>
            {product.draft.images.length === 0 ? (
              <p className="muted">{tr('product.images.none')}</p>
            ) : (
              <ul className="photo-grid">
                {product.draft.images.map((img, i) => (
                  <li key={img.id} className="photo-tile">
                    {img.url ? <img src={img.url} alt="" /> : null}
                    <div className="photo-meta">
                      {i === 0 ? (
                        <span className="photo-tag">{tr('joie.products.cover')}</span>
                      ) : (
                        <span />
                      )}
                      {editable ? (
                        <form action={removeProductImage}>
                          {hidden}
                          <input type="hidden" name="mediaId" value={img.id} />
                          <button
                            className="icon-btn"
                            type="submit"
                            aria-label={tr('product.images.remove')}
                            title={tr('product.images.remove')}
                          >
                            ×
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {editable && product.draft.images.length < PRODUCT_IMAGES_MAX ? (
              <form action={uploadProductImage} className="upload">
                {hidden}
                <label className="sr-only" htmlFor="image-file">
                  {tr('product.images.add')}
                </label>
                <input
                  id="image-file"
                  name="file"
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp"
                  aria-describedby="images-hint"
                />
                <button className="btn secondary" type="submit">
                  {tr('product.images.add')}
                </button>
              </form>
            ) : null}
          </section>
          <section className="panel" aria-labelledby="details-title">
            <h2 id="details-title" className="panel-title">
              {tr('product.details')}
            </h2>
            <form id="product-form" action={updateProduct}>
              {hidden}
              <fieldset disabled={!editable} className="plain">
                <ProductFields
                  locale={locale}
                  content={product.draft}
                  categories={categories.items.filter((c) => c.status === 'active')}
                  brands={brands.items.filter((b) => b.status === 'active')}
                />
              </fieldset>
            </form>
          </section>
        </div>

        <div className="panel-stack">
          <section className="panel" aria-labelledby="variants-title">
            <h2 id="variants-title" className="panel-title">
              {tr('product.variants')}
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              {tr('product.variants.hint')}
            </p>
            {product.variants.map((v) => (
              <details key={v.id} className="variant" open={product.variants.length === 1}>
                <summary>
                  <strong>{v.name[locale]}</strong> <span className="ltr muted">{v.sku}</span> ·{' '}
                  {money(v.priceFils, locale)}
                  {v.compareAtFils ? (
                    <>
                      {' '}
                      <s className="muted">{money(v.compareAtFils, locale)}</s>
                    </>
                  ) : null}{' '}
                  · {tr('products.available', { count: v.stockAvailable })}
                  {v.status === 'archived' ? ` · ${tr('productStatus.archived')}` : ''}
                </summary>
                <form action={updateVariant}>
                  {hidden}
                  <input type="hidden" name="variantId" value={v.id} />
                  <fieldset disabled={!editable || v.status === 'archived'} className="plain">
                    <VariantFields locale={locale} variant={v} idPrefix={v.id} />
                    <div className="row" style={{ gap: 8 }}>
                      <button className="btn secondary" type="submit">
                        {tr('product.variant.save')}
                      </button>
                      <button className="btn ghost" type="submit" name="archive" value="1">
                        {tr('product.variant.archive')}
                      </button>
                    </div>
                  </fieldset>
                </form>
              </details>
            ))}
            {editable ? (
              <details className="variant">
                <summary>{tr('product.variant.add')}</summary>
                <form action={addVariant}>
                  {hidden}
                  <VariantFields locale={locale} variant={null} idPrefix="new" />
                  <button className="btn secondary" type="submit">
                    {tr('product.variant.add')}
                  </button>
                </form>
              </details>
            ) : null}
          </section>
        </div>
      </div>
    </Workspace>
  );
}
