import Link from 'next/link';
import { ProductFields, VariantFields } from '../../../../../components/ProductFields';
import { Workspace, loadBusiness } from '../../../../../components/Workspace';
import { serverApi } from '../../../../../lib/api';
import { translator } from '../../../../../lib/i18n';
import { createProduct } from '../../catalog-actions';

type Search = Promise<Record<string, string | undefined>>;

export default async function NewProductPage({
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
  const api = await serverApi();
  const [categories, brands] = await Promise.all([api.categories('shop'), api.brands()]);
  return (
    <Workspace
      locale={locale}
      business={business}
      tab="products"
      path={`/business/${businessId}/products/new`}
      title={tr('product.newTitle')}
      subtitle={tr('product.variants.hint')}
      back={{ href: `/business/${businessId}/products`, label: tr('business.nav.products') }}
      error={query['error']}
    >
      <form action={createProduct} className="panel-stack" style={{ maxWidth: 820 }}>
        <input type="hidden" name="businessId" value={businessId} />
        <section className="panel">
          <h2 className="panel-title">{tr('product.details')}</h2>
          <ProductFields
            locale={locale}
            content={null}
            categories={categories.items.filter((c) => c.status === 'active')}
            brands={brands.items.filter((b) => b.status === 'active')}
          />
        </section>
        <section className="panel">
          <h2 className="panel-title">{tr('product.variants')}</h2>
          <VariantFields locale={locale} variant={null} idPrefix="v0" />
          <div className="form-foot end">
            <Link className="btn secondary" href={`/business/${businessId}/products`}>
              {tr('common.cancel')}
            </Link>
            <button className="btn" type="submit">
              {tr('product.create')}
            </button>
          </div>
        </section>
      </form>
    </Workspace>
  );
}
