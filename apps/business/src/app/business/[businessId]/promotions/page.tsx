import type { CampaignView, PromoCodeView } from '@jays/contracts';
import Link from 'next/link';
import type { Locale, MessageKey } from '@jays/i18n';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { createPromo, setPromoStatus, updatePromo } from '../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;

/** "2026-12-01T09:00" in Abu Dhabi / Dubai time (UTC+4) for a datetime-local field. */
function localInput(iso: string): string {
  return new Date(new Date(iso).getTime() + 4 * 3_600_000).toISOString().slice(0, 16);
}

/**
 * Promotions (ADR-0042): promotion codes this business funds, for products, services or both.
 * The discount comes out of the business's own price and commission is charged on the price
 * after the discount. A code can join an open platform campaign. Usage counts paid and pending
 * uses; a failed or expired payment frees its use.
 */
export default async function PromotionsPage({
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
  const path = `/business/${businessId}/promotions`;
  const frame = {
    locale,
    business,
    tab: 'promotions' as const,
    path,
    title: tr('promotions.title'),
  };
  if (!business.myCapabilities.includes('promotions.manage')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const api = await serverApi();
  const sells = business.modes.shop !== 'not_activated';
  const books = business.modes.services !== 'not_activated';
  const [list, campaigns, products, services, categories] = await Promise.all([
    api.businessPromos(businessId),
    api.businessOpenCampaigns(businessId).catch(() => ({ items: [] as CampaignView[] })),
    sells
      ? api
          .merchantProducts(businessId, { limit: 100 })
          .then((p) => p.items.filter((i) => i.status !== 'archived'))
          .catch(() => [])
      : Promise.resolve([]),
    books ? api.services(businessId).catch(() => []) : Promise.resolve([]),
    api.categories().catch(() => ({ items: [] })),
  ]);
  // ADR-0043: a code can be limited to chosen products, services or categories.
  const choices: Choices = {
    products: products.map((p) => ({ id: p.id, label: p.title[locale] })),
    services: services.map((s) => ({ id: s.id, label: s.title[locale] })),
    categories: categories.items
      .filter(
        (c) =>
          c.status === 'active' &&
          ((c.mode === 'shop' && sells) || (c.mode === 'services' && books)),
      )
      .map((c) => ({ id: c.id, label: c.name[locale] })),
  };
  const now = new Date();
  const inAMonth = new Date(now.getTime() + 30 * 86_400_000);
  const saved = query['saved'];
  return (
    <Workspace
      {...frame}
      intro={tr('promotions.intro')}
      error={query['error']}
      notice={saved ? tr('promotions.saved') : undefined}
    >
      {list.items.length === 0 ? <p className="muted">{tr('promotions.empty')}</p> : null}
      {list.items.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{tr('promotions.code')}</th>
                <th scope="col">{tr('promotions.offer')}</th>
                <th scope="col">{tr('promotions.window')}</th>
                <th scope="col">{tr('promotions.usage')}</th>
                <th scope="col">{tr('promotions.given')}</th>
                <th scope="col">{tr('promotions.status')}</th>
                <th scope="col">{tr('promotions.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((p) => (
                <PromoRow
                  key={p.id}
                  p={p}
                  locale={locale}
                  tr={tr}
                  businessId={businessId}
                  campaigns={campaigns.items}
                  choices={choices}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <section className="card" aria-labelledby="new-promo">
        <h2 id="new-promo">{tr('promotions.new')}</h2>
        <form action={createPromo}>
          <input type="hidden" name="businessId" value={businessId} />
          <PromoFields
            tr={tr}
            locale={locale}
            campaigns={campaigns.items}
            choices={choices}
            selected={{ products: [], services: [], categories: [], firstPurchaseOnly: false }}
            defaults={{
              code: '',
              appliesTo: 'both',
              discountType: 'percent',
              discountValue: '10',
              maxDiscount: '',
              minSubtotal: '0.00',
              startsAt: localInput(now.toISOString()),
              endsAt: localInput(inAMonth.toISOString()),
              usageLimit: '',
              perCustomerLimit: '1',
              campaignId: '',
            }}
          />
          <p>
            <button className="btn" type="submit">
              {tr('promotions.create')}
            </button>
          </p>
        </form>
      </section>
    </Workspace>
  );
}

type Tr = (key: MessageKey, params?: Record<string, string | number>) => string;
type Choice = { id: string; label: string };
type Choices = { products: Choice[]; services: Choice[]; categories: Choice[] };
type Selected = {
  products: string[];
  services: string[];
  categories: string[];
  firstPurchaseOnly: boolean;
};

function PromoRow({
  p,
  locale,
  tr,
  businessId,
  campaigns,
  choices,
}: {
  p: PromoCodeView;
  locale: Locale;
  tr: Tr;
  businessId: string;
  campaigns: CampaignView[];
  choices: Choices;
}) {
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const offer =
    p.discountType === 'percent'
      ? tr('promo.percentOff', { value: p.discountValue })
      : tr('promo.amountOff', { amount: money(p.discountValue, locale) });
  const statusAction = (
    status: 'active' | 'paused' | 'ended',
    label: MessageKey,
    secondary = true,
  ) => (
    <form action={setPromoStatus} style={{ display: 'inline' }}>
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="promoId" value={p.id} />
      <input type="hidden" name="status" value={status} />
      <button className={secondary ? 'btn secondary' : 'btn'} type="submit">
        {tr(label)}
      </button>
    </form>
  );
  return (
    <tr>
      <td dir="ltr">
        <strong>{p.code}</strong>
      </td>
      <td>
        {offer} · {tr(`promotions.appliesTo.${p.appliesTo}`)}
        {p.minSubtotalFils > 0 ? (
          <div className="muted">
            {tr('promotions.minimum', { amount: money(p.minSubtotalFils, locale) })}
          </div>
        ) : null}
        {p.eligibleProductIds.length + p.eligibleServiceIds.length + p.eligibleCategoryIds.length >
        0 ? (
          <div className="muted">{tr('promotions.limited')}</div>
        ) : null}
        {p.firstPurchaseOnly ? <div className="muted">{tr('promotions.firstPurchase')}</div> : null}
      </td>
      <td>
        {date.format(new Date(p.startsAt))} – {date.format(new Date(p.endsAt))}
      </td>
      <td>
        {p.usageLimit ? `${p.usedCount} / ${p.usageLimit}` : p.usedCount}
        {p.reservedCount > 0 ? (
          <div className="muted">{tr('promotions.pending', { n: p.reservedCount })}</div>
        ) : null}
        <div>
          <Link href={`/business/${businessId}/promotions/${p.id}`}>
            {tr('promotions.history')}
          </Link>
        </div>
      </td>
      <td>{money(p.discountGivenFils, locale)}</td>
      <td>
        <span
          className={`badge ${p.status === 'active' ? 'active' : p.status === 'ended' ? 'archived' : 'pending_review'}`}
        >
          {tr(`promotions.status.${p.status}`)}
        </span>
        {p.adminPausedReason ? (
          <div className="muted">
            {tr('promotions.adminPaused', { reason: p.adminPausedReason })}
          </div>
        ) : null}
      </td>
      <td>
        <div className="stack" style={{ gap: 6 }}>
          {p.status === 'active' ? statusAction('paused', 'promotions.pause') : null}
          {p.status === 'paused' && !p.adminPausedReason
            ? statusAction('active', 'promotions.resume', false)
            : null}
          {p.status !== 'ended' ? statusAction('ended', 'promotions.end') : null}
          {p.status !== 'ended' ? (
            <details>
              <summary>{tr('promotions.edit')}</summary>
              <form action={updatePromo}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="promoId" value={p.id} />
                <PromoFields
                  tr={tr}
                  locale={locale}
                  campaigns={campaigns}
                  choices={choices}
                  selected={{
                    products: p.eligibleProductIds,
                    services: p.eligibleServiceIds,
                    categories: p.eligibleCategoryIds,
                    firstPurchaseOnly: p.firstPurchaseOnly,
                  }}
                  idPrefix={p.id}
                  defaults={{
                    code: p.code,
                    appliesTo: p.appliesTo,
                    discountType: p.discountType,
                    discountValue:
                      p.discountType === 'fixed'
                        ? (p.discountValue / 100).toFixed(2)
                        : String(p.discountValue),
                    maxDiscount: p.maxDiscountFils ? (p.maxDiscountFils / 100).toFixed(2) : '',
                    minSubtotal: (p.minSubtotalFils / 100).toFixed(2),
                    startsAt: localInput(p.startsAt),
                    endsAt: localInput(p.endsAt),
                    usageLimit: p.usageLimit ? String(p.usageLimit) : '',
                    perCustomerLimit: String(p.perCustomerLimit),
                    campaignId: p.campaignId ?? '',
                  }}
                />
                <button className="btn" type="submit">
                  {tr('common.save')}
                </button>
              </form>
            </details>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

function PromoFields({
  tr,
  locale,
  campaigns,
  choices,
  selected,
  defaults,
  idPrefix = 'new',
}: {
  tr: Tr;
  locale: Locale;
  campaigns: CampaignView[];
  choices: Choices;
  selected: Selected;
  idPrefix?: string;
  defaults: Record<
    | 'code'
    | 'appliesTo'
    | 'discountType'
    | 'discountValue'
    | 'maxDiscount'
    | 'minSubtotal'
    | 'startsAt'
    | 'endsAt'
    | 'usageLimit'
    | 'perCustomerLimit'
    | 'campaignId',
    string
  >;
}) {
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <div className="grid2">
      <div className="field">
        <label htmlFor={id('code')}>{tr('promotions.code')}</label>
        <input
          id={id('code')}
          name="code"
          dir="ltr"
          required
          pattern="[A-Za-z0-9][A-Za-z0-9-]{2,23}"
          maxLength={24}
          defaultValue={defaults.code}
        />
        <span className="hint">{tr('promotions.codeHint')}</span>
      </div>
      <div className="field">
        <label htmlFor={id('appliesTo')}>{tr('promotions.appliesTo')}</label>
        <select id={id('appliesTo')} name="appliesTo" defaultValue={defaults.appliesTo}>
          {(['both', 'products', 'services'] as const).map((v) => (
            <option key={v} value={v}>
              {tr(`promotions.appliesTo.${v}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={id('discountType')}>{tr('promotions.type')}</label>
        <select id={id('discountType')} name="discountType" defaultValue={defaults.discountType}>
          <option value="percent">{tr('promotions.type.percent')}</option>
          <option value="fixed">{tr('promotions.type.fixed')}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={id('discountValue')}>{tr('promotions.value')}</label>
        <input
          id={id('discountValue')}
          name="discountValue"
          dir="ltr"
          required
          defaultValue={defaults.discountValue}
        />
        <span className="hint">{tr('promotions.valueHint')}</span>
      </div>
      <div className="field">
        <label htmlFor={id('maxDiscount')}>{tr('promotions.maxDiscount')}</label>
        <input
          id={id('maxDiscount')}
          name="maxDiscount"
          dir="ltr"
          defaultValue={defaults.maxDiscount}
        />
      </div>
      <div className="field">
        <label htmlFor={id('minSubtotal')}>{tr('promotions.minSubtotal')}</label>
        <input
          id={id('minSubtotal')}
          name="minSubtotal"
          dir="ltr"
          defaultValue={defaults.minSubtotal}
        />
      </div>
      <div className="field">
        <label htmlFor={id('startsAt')}>{tr('promotions.startsAt')}</label>
        <input
          id={id('startsAt')}
          name="startsAt"
          type="datetime-local"
          required
          defaultValue={defaults.startsAt}
        />
      </div>
      <div className="field">
        <label htmlFor={id('endsAt')}>{tr('promotions.endsAt')}</label>
        <input
          id={id('endsAt')}
          name="endsAt"
          type="datetime-local"
          required
          defaultValue={defaults.endsAt}
        />
      </div>
      <div className="field">
        <label htmlFor={id('usageLimit')}>{tr('promotions.usageLimit')}</label>
        <input
          id={id('usageLimit')}
          name="usageLimit"
          type="number"
          min={1}
          dir="ltr"
          defaultValue={defaults.usageLimit}
        />
      </div>
      <div className="field">
        <label htmlFor={id('perCustomerLimit')}>{tr('promotions.perCustomer')}</label>
        <input
          id={id('perCustomerLimit')}
          name="perCustomerLimit"
          type="number"
          min={1}
          max={100}
          dir="ltr"
          required
          defaultValue={defaults.perCustomerLimit}
        />
      </div>
      {campaigns.length > 0 ? (
        <div className="field">
          <label htmlFor={id('campaignId')}>{tr('promotions.campaign')}</label>
          <select id={id('campaignId')} name="campaignId" defaultValue={defaults.campaignId}>
            <option value="">{tr('promotions.noCampaign')}</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title[locale]}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <fieldset className="field" style={{ gridColumn: '1 / -1' }}>
        <legend>{tr('promotions.eligibility')}</legend>
        <p className="hint">{tr('promotions.eligibilityHint')}</p>
        <div className="grid2">
          {(
            [
              ['products', 'eligibleProductIds', 'promotions.eligibleProducts'],
              ['services', 'eligibleServiceIds', 'promotions.eligibleServices'],
              ['categories', 'eligibleCategoryIds', 'promotions.eligibleCategories'],
            ] as const
          )
            .filter(([kind]) => choices[kind].length > 0)
            .map(([kind, name, label]) => (
              <div className="field" key={kind}>
                <label htmlFor={id(name)}>{tr(label)}</label>
                <select
                  id={id(name)}
                  name={name}
                  multiple
                  size={Math.min(6, choices[kind].length)}
                  defaultValue={selected[kind]}
                >
                  {choices[kind].map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            name="firstPurchaseOnly"
            defaultChecked={selected.firstPurchaseOnly}
          />{' '}
          {tr('promotions.firstPurchaseLabel')}
        </label>
      </fieldset>
    </div>
  );
}
