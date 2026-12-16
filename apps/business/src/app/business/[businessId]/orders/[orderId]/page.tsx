import { ApiClientError } from '@jays/api-client';
import { notFound } from 'next/navigation';
import { Workspace, loadBusiness, money } from '../../../../../components/Workspace';
import { serverApi } from '../../../../../lib/api';
import { translator } from '../../../../../lib/i18n';
import { fulfil } from '../../aftercare-actions';

export default async function MerchantOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; orderId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { businessId, orderId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  let order;
  try {
    order = await (await serverApi()).merchantOrder(businessId, orderId);
  } catch (error) {
    if (error instanceof ApiClientError && [400, 403, 404].includes(error.status)) notFound();
    throw error;
  }
  const a = order.address;
  const f = order.fulfillment;
  const when = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const hidden = (
    <>
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="merchantOrderId" value={order.id} />
      <input type="hidden" name="expectedStatus" value={order.status} />
    </>
  );
  const canStart = order.status === 'paid';
  const canShip = order.status === 'paid' || order.status === 'processing';
  const steps = ['paid', 'processing', 'shipped', 'delivered'] as const;
  const reached = order.status === 'canceled' ? -1 : steps.indexOf(order.status as 'paid');
  return (
    <Workspace
      locale={locale}
      business={business}
      tab="orders"
      path={`/business/${businessId}/orders/${orderId}`}
      title={`#${order.orderId.slice(0, 8).toUpperCase()}`}
      subtitle={tr('joie.order.placed', { date: when.format(new Date(order.createdAt)) })}
      actions={
        <span className={`badge ${order.status} lg`}>
          {tr(`merchantOrderStatus.${order.status}`)}
        </span>
      }
      back={{ href: `/business/${businessId}/orders`, label: tr('orders.title') }}
      error={query['error']}
      notice={query['saved'] ? tr('fulfil.saved') : undefined}
    >
      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel" aria-labelledby="fulfil-title">
            <h2 id="fulfil-title">{tr('fulfil.title')}</h2>
            {order.status !== 'canceled' ? (
              <ol className="step-track" aria-label={tr('joie.order.progress')}>
                {steps.map((st, i) => (
                  <li
                    key={st}
                    className={i < reached ? 'done' : i === reached ? 'current' : undefined}
                    aria-current={i === reached ? 'step' : undefined}
                  >
                    {tr(`merchantOrderStatus.${st}`)}
                  </li>
                ))}
              </ol>
            ) : null}
            {f.carrier ? (
              <p>
                {f.partner ? <span className="badge">{tr('fulfil.partnerBadge')}</span> : null}{' '}
                {tr('fulfil.shippedWith', { carrier: f.carrier })}{' '}
                <span className="ltr">{f.trackingNumber}</span>
                {f.trackingUrl ? (
                  <>
                    {' · '}
                    <a href={f.trackingUrl} rel="noreferrer noopener" target="_blank">
                      {tr('fulfil.track')}
                    </a>
                  </>
                ) : null}
              </p>
            ) : null}
            {canStart ? (
              <form action={fulfil} className="action-row">
                {hidden}
                <input type="hidden" name="action" value="process" />
                <button className="btn secondary">{tr('fulfil.process')}</button>
              </form>
            ) : null}
            {canShip && order.partnerAvailable ? (
              <form action={fulfil} className="stack">
                {hidden}
                <input type="hidden" name="action" value="ship" />
                <input type="hidden" name="usePartner" value="1" />
                <h3>{tr('fulfil.partnerTitle')}</h3>
                <p className="muted" style={{ margin: 0 }}>
                  {tr('fulfil.partnerHint')}
                </p>
                <button className="btn secondary">{tr('fulfil.partnerShip')}</button>
              </form>
            ) : null}
            {canShip ? (
              <form action={fulfil} className="stack">
                {hidden}
                <input type="hidden" name="action" value="ship" />
                <h3>{tr('fulfil.ship')}</h3>
                <div className="form-grid2">
                  <div className="field">
                    <label htmlFor="carrier">{tr('fulfil.carrier')}</label>
                    <input id="carrier" name="carrier" required maxLength={80} />
                  </div>
                  <div className="field">
                    <label htmlFor="trackingNumber">{tr('fulfil.trackingNumber')}</label>
                    <input
                      id="trackingNumber"
                      name="trackingNumber"
                      required
                      maxLength={100}
                      dir="ltr"
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="trackingUrl">{tr('fulfil.trackingUrl')}</label>
                  <input
                    id="trackingUrl"
                    name="trackingUrl"
                    type="url"
                    pattern="https://.*"
                    dir="ltr"
                  />
                </div>
                <button className="btn">{tr('fulfil.markShipped')}</button>
              </form>
            ) : null}
            {order.status === 'shipped' ? (
              <form action={fulfil} className="action-row">
                {hidden}
                <input type="hidden" name="action" value="deliver" />
                <button className="btn">{tr('fulfil.markDelivered')}</button>
              </form>
            ) : null}
            {canShip ? (
              <form action={fulfil} className="stack" style={{ marginTop: 16 }}>
                {hidden}
                <input type="hidden" name="action" value="cancel" />
                <h3>{tr('fulfil.cancel')}</h3>
                <p className="muted">{tr('fulfil.cancelHint')}</p>
                <div className="field">
                  <label htmlFor="reason">{tr('fulfil.reason')}</label>
                  <input id="reason" name="reason" required minLength={3} maxLength={1000} />
                </div>
                <button className="btn danger">{tr('fulfil.cancelConfirm')}</button>
              </form>
            ) : null}
            {order.status === 'delivered' || order.status === 'canceled' ? (
              <p className="muted">{tr('fulfil.final')}</p>
            ) : null}
          </section>
          <section className="panel" aria-labelledby="items-title">
            <h2 id="items-title">{tr('joie.order.items')}</h2>
            <ul className="item-rows">
              {order.items.map((i) => (
                <li key={i.id}>
                  <span className="row-thumb small" aria-hidden="true" />
                  <span className="row-main">
                    <strong>{i.title[locale]}</strong>
                    <span>
                      {i.variantName[locale]} · <span className="ltr-inline">{i.sku}</span> ×{' '}
                      {i.qty}
                    </span>
                  </span>
                  <span className="row-num end">{money(i.lineTotalFils, locale)}</span>
                </li>
              ))}
            </ul>
            <dl className="amount-rows">
              <div className="quiet">
                <dt>{tr('money.subtotal')}</dt>
                <dd>{money(order.subtotalFils, locale)}</dd>
              </div>
              <div className="quiet">
                <dt>{tr('money.delivery')}</dt>
                <dd>{order.deliveryFils ? money(order.deliveryFils, locale) : tr('money.free')}</dd>
              </div>
              <div className="quiet">
                <dt>{tr('money.vat')}</dt>
                <dd>{money(order.taxFils, locale)}</dd>
              </div>
              <div className="total">
                <dt>{tr('money.total')}</dt>
                <dd>{money(order.totalFils, locale)}</dd>
              </div>
            </dl>
          </section>
        </div>
        <div className="panel-stack">
          <section className="panel" aria-labelledby="customer-title">
            <h2 id="customer-title">{tr('joie.order.customer')}</h2>
            <p>{order.customerName ?? tr('orders.customer')}</p>
            <p className="panel-note">
              {[a.unit, a.building, a.street, a.area].filter(Boolean).join(', ')}
            </p>
            <p className="panel-note">
              {a.emirate} · {tr(`delivery.method.${order.delivery.method}`)} ·{' '}
              {tr('orders.deliveryWindow', {
                min: order.delivery.minDays,
                max: order.delivery.maxDays,
              })}
            </p>
          </section>
          <section className="panel" aria-labelledby="timeline-title">
            <h2 id="timeline-title">{tr('fulfil.timeline')}</h2>
            <ol className="history">
              {f.timeline.map((e, i) => (
                <li key={i}>
                  <strong>{tr(`merchantOrderStatus.${e.status as 'paid'}`)}</strong> ·{' '}
                  <bdi>{when.format(new Date(e.at))}</bdi>
                  {e.note ? <div>{e.note}</div> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </Workspace>
  );
}
