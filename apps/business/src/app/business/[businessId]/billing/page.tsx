import type { MessageKey } from '@jays/i18n';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import {
  buyAddon,
  cancelPlan,
  changePlan,
  choosePlan,
  payInvoice,
  resumePlan,
  scheduleAddon,
} from '../billing-actions';

type Search = Promise<Record<string, string | undefined>>;
const DONE = [
  'chosen',
  'activated',
  'upgradeInvoiced',
  'changeScheduled',
  'canceled',
  'canceledRefund',
  'resumed',
  'paymentSent',
  'paymentFailed',
  'addonInvoiced',
  'addonAdded',
  'addonScheduled',
] as const;

/**
 * Plan and billing (ADR-0049 section 4, M-02..M-09): the business's plan, what it includes, the
 * open invoice, plan changes, cancellation, invoices and history. Everyone with `finance.view` can
 * read it; only owners (`billing.manage`) can change anything. Money is simulated on staging and
 * the API refuses checkout in production until the founder approves the cutover.
 */
export default async function BillingPage({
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
  const path = `/business/${businessId}/billing`;
  const frame = { locale, business, tab: 'billing' as const, path, title: tr('billing.title') };
  if (!business.myCapabilities.includes('finance.view')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const manage = business.myCapabilities.includes('billing.manage');
  const api = await serverApi();
  const [billing, invoices, history] = await Promise.all([
    api.businessBilling(businessId),
    api.businessInvoices(businessId),
    api.businessBillingHistory(businessId),
  ]);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const when = (iso: string | null) => (iso ? date.format(new Date(iso)) : '—');
  const sub = billing.subscription;
  const open = billing.openInvoice;
  const live = sub && !['canceled', 'expired'].includes(sub.status) ? sub : null;
  const done = (DONE as readonly string[]).includes(query['done'] ?? '')
    ? tr(`billing.done.${query['done'] as (typeof DONE)[number]}`)
    : undefined;
  const canBuy = manage && billing.checkoutAvailable;
  // Add-ons bill monthly: with add-ons running, annual billing is not offered.
  const hasAddons = billing.addons.some((a) => a.quantity > 0);
  // Billing periods a plan can be chosen or switched to: not the one already running, and no
  // annual period while add-ons run (they are monthly).
  const intervalsFor = (p: (typeof billing.plans)[number], current: boolean) =>
    (['month', 'year'] as const).filter(
      (i) =>
        (i === 'month' ? p.monthFils : p.yearFils) !== null &&
        !(current && live?.interval === i) &&
        !(i === 'year' && hasAddons),
    );
  // A first plan that only lacks branches or team accounts can be bought with add-ons for them.
  const ADDON_FOR = {
    too_many_branches: 'addon.additional_branch',
    too_many_team_accounts: 'addon.additional_staff',
  } as const;
  const neededAddons = (p: (typeof billing.plans)[number]) => {
    if (live || p.problems.length === 0) return null;
    const out: { productKey: string; quantity: number; unitFils: number; name: string }[] = [];
    for (const problem of p.problems) {
      if (problem === 'mode_not_covered') return null;
      const option = billing.addons.find((a) => a.productKey === ADDON_FOR[problem]);
      const limit = problem === 'too_many_branches' ? p.branches : p.teamAccounts;
      const used =
        problem === 'too_many_branches' ? billing.usage.branches : billing.usage.teamAccounts;
      if (!option || limit === null) return null;
      out.push({
        productKey: option.productKey,
        quantity: used - limit,
        unitFils: option.unitFils,
        name: option.name[locale],
      });
    }
    return out.length > 0 && p.monthFils !== null ? out : null;
  };
  const badge = (status: string) =>
    ({ active: 'active', pending: 'onboarding', past_due: 'onboarding' })[status] ??
    'not_activated';

  return (
    <Workspace {...frame} intro={tr('billing.intro')} error={query['error']} notice={done}>
      {!billing.checkoutAvailable ? (
        <div className="alert info" role="status" style={{ marginBottom: 16 }}>
          {tr('billing.checkoutOff')}
        </div>
      ) : (
        <div className="alert info" role="status" style={{ marginBottom: 16 }}>
          {tr('billing.simulated')}
        </div>
      )}

      <section className="card" aria-labelledby="current-plan" style={{ marginBottom: 16 }}>
        <h2 id="current-plan">{tr('billing.current')}</h2>
        {live ? (
          <>
            <p>
              <strong>{live.planName[locale]}</strong> ·{' '}
              {tr(`subscription.interval.${live.interval}`)}{' '}
              <span className={`badge ${badge(live.status)}`}>
                {tr(`subscription.status.${live.status}`)}
              </span>
              {live.foundingOffer ? (
                <>
                  {' '}
                  <span className="badge active">{tr('subscription.foundingOffer')}</span>
                </>
              ) : null}
            </p>
            <p className="muted">
              {tr('billing.periodEnds')}: {when(live.currentPeriodEnd)}
              {live.graceEndsAt
                ? ` · ${tr('subscription.graceEnds')}: ${when(live.graceEndsAt)}`
                : ''}
            </p>
            {live.nextChange ? (
              <p>
                {tr('subscription.nextChange')} {live.nextChange.planName[locale]} ·{' '}
                {tr(`subscription.interval.${live.nextChange.interval}`)}
              </p>
            ) : null}
            {live.status === 'past_due' ? (
              <div className="alert warning" role="alert">
                {tr('billing.pastDue', { date: when(live.graceEndsAt) })}
              </div>
            ) : null}
            {live.status === 'suspended' ? (
              <div className="alert error" role="alert">
                {tr('billing.suspended')}
              </div>
            ) : null}
            {live.cancelAtPeriodEnd ? (
              <div className="alert info" role="status">
                {tr('billing.endsOn', { date: when(live.currentPeriodEnd) })}
              </div>
            ) : null}
            {manage && live.status !== 'pending' ? (
              live.cancelAtPeriodEnd ? (
                <form action={resumePlan} className="inline-form">
                  <input type="hidden" name="businessId" value={businessId} />
                  <button type="submit" className="btn">
                    {tr('billing.resume')}
                  </button>
                </form>
              ) : (
                <details>
                  <summary>{tr('billing.cancel')}</summary>
                  <p className="muted">
                    {tr(live.interval === 'year' ? 'billing.cancelYearHint' : 'billing.cancelHint')}
                  </p>
                  <form action={cancelPlan}>
                    <input type="hidden" name="businessId" value={businessId} />
                    <label className="field">
                      <span>{tr('billing.cancelReason')}</span>
                      <textarea name="reason" maxLength={500} rows={2} />
                    </label>
                    <button type="submit" className="btn secondary">
                      {tr('billing.cancelConfirm')}
                    </button>
                  </form>
                </details>
              )
            ) : null}
          </>
        ) : (
          <>
            <p>
              {tr(
                billing.pricingModel === 'legacy_commission'
                  ? 'billing.noPlanCommission'
                  : 'billing.noPlan',
              )}
            </p>
            {billing.foundingOfferEligible ? (
              <div className="alert info" role="status">
                {tr('billing.foundingOffer', { days: billing.foundingOfferDays })}
              </div>
            ) : null}
          </>
        )}
      </section>

      {open ? (
        <section className="card" aria-labelledby="open-invoice" style={{ marginBottom: 16 }}>
          <h2 id="open-invoice">
            {tr('billing.openInvoice')} {open.number}
          </h2>
          <p className="muted">
            {tr(`subscription.invoice.kind.${open.kind}`)} · {when(open.periodStart)} –{' '}
            {when(open.periodEnd)} · {tr('billing.due', { date: when(open.dueAt) })}
          </p>
          <InvoiceLines invoice={open} locale={locale} tr={tr} />
          {open.draft ? <p className="muted">{tr('subscription.invoice.draft')}</p> : null}
          {open.bankTransferPending ? (
            <div className="alert info" role="status">
              {tr('billing.transferPending')}
            </div>
          ) : canBuy && open.totalFils > 0 ? (
            <div className="row" style={{ gap: 8 }}>
              <form action={payInvoice}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="invoiceId" value={open.id} />
                <button type="submit" className="btn">
                  {tr('billing.pay', { amount: money(open.totalFils, locale) })}
                </button>
              </form>
              <form action={payInvoice}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="invoiceId" value={open.id} />
                <input type="hidden" name="outcome" value="fail" />
                <button type="submit" className="btn secondary">
                  {tr('billing.payFail')}
                </button>
              </form>
            </div>
          ) : null}
          <p className="muted" style={{ fontSize: 13 }}>
            {tr('billing.bankTransferHint')}
          </p>
        </section>
      ) : null}

      <section className="card" aria-labelledby="plans" style={{ marginBottom: 16 }}>
        <h2 id="plans">{live ? tr('billing.changePlan') : tr('billing.choosePlan')}</h2>
        {live ? <p className="muted">{tr('billing.changeHint')}</p> : null}
        <div className="table-wrap">
          <table className="cards">
            <thead>
              <tr>
                <th>{tr('admin.subscriptions.plan')}</th>
                <th>{tr('subscription.interval.month')}</th>
                <th>{tr('subscription.interval.year')}</th>
                <th>{tr('billing.teamAccounts')}</th>
                <th>{tr('billing.branches')}</th>
                <th>
                  <span className="sr-only">{tr('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {billing.plans.map((p) => {
                const soon = p.comingSoon;
                const current = live?.planKey === p.planKey;
                const action = live ? changePlan : choosePlan;
                return (
                  <tr key={p.planKey}>
                    <td data-label={tr('admin.subscriptions.plan')}>
                      <strong>{p.name[locale]}</strong>
                      {current ? (
                        <>
                          {' '}
                          <span className="badge active">{tr('billing.yourPlan')}</span>
                        </>
                      ) : null}
                      {p.problems.length > 0 && !soon ? (
                        <ul className="muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
                          {p.problems.map((problem) => (
                            <li key={problem}>{tr(`billing.problem.${problem}`)}</li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                    <td data-label={tr('subscription.interval.month')}>
                      {p.monthFils === null ? '—' : money(p.monthFils, locale)}
                    </td>
                    <td data-label={tr('subscription.interval.year')}>
                      {p.yearFils === null ? '—' : money(p.yearFils, locale)}
                    </td>
                    <td data-label={tr('billing.teamAccounts')}>
                      {soon ? '—' : (p.teamAccounts ?? tr('billing.unlimited'))}
                    </td>
                    <td data-label={tr('billing.branches')}>
                      {soon ? '—' : (p.branches ?? tr('billing.unlimited'))}
                    </td>
                    <td>
                      {soon ? (
                        <span className="badge not_activated">{tr('billing.comingSoon')}</span>
                      ) : canBuy && neededAddons(p) ? (
                        <form action={choosePlan} className="stack" style={{ gap: 4 }}>
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="planKey" value={p.planKey} />
                          <input type="hidden" name="interval" value="month" />
                          {neededAddons(p)!.map((a) => (
                            <span key={a.productKey} className="muted" style={{ fontSize: 13 }}>
                              <input
                                type="hidden"
                                name={`addon:${a.productKey}`}
                                value={a.quantity}
                              />
                              {tr('billing.withAddon', {
                                quantity: a.quantity,
                                name: a.name,
                                price: money(a.unitFils * a.quantity, locale),
                              })}
                            </span>
                          ))}
                          <button type="submit" className="btn">
                            {tr('billing.chooseWithAddons')}
                          </button>
                        </form>
                      ) : canBuy &&
                        !p.problems.length &&
                        live?.status !== 'pending' &&
                        intervalsFor(p, current).length > 0 ? (
                        <form action={action} className="inline-form">
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="planKey" value={p.planKey} />
                          <select name="interval" aria-label={tr('billing.interval')}>
                            {intervalsFor(p, current).map((i) => (
                              <option key={i} value={i}>
                                {tr(`subscription.interval.${i}`)}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className={current ? 'btn secondary' : 'btn'}>
                            {tr(live ? 'billing.switch' : 'billing.choose')}
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          {tr('billing.pricesExVat')}
        </p>
      </section>

      {live && billing.addons.length ? (
        <section className="card" aria-labelledby="addons" style={{ marginBottom: 16 }}>
          <h2 id="addons">{tr('billing.addons.title')}</h2>
          <p className="muted">
            {tr(billing.addonsAvailable ? 'billing.addons.hint' : 'billing.addons.monthlyOnly')}
          </p>
          <div className="table-wrap">
            <table className="cards">
              <thead>
                <tr>
                  <th>{tr('billing.addons.name')}</th>
                  <th>{tr('billing.addons.price')}</th>
                  <th>{tr('billing.addons.held')}</th>
                  <th>
                    <span className="sr-only">{tr('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {billing.addons.map((a) => (
                  <tr key={a.productKey}>
                    <td data-label={tr('billing.addons.name')}>
                      <strong>{a.name[locale]}</strong>
                      {a.included ? (
                        <div className="muted" style={{ fontSize: 13 }}>
                          {tr('billing.addons.included')}
                        </div>
                      ) : null}
                    </td>
                    <td data-label={tr('billing.addons.price')}>
                      {tr(a.stackable ? 'billing.addons.perUnit' : 'billing.addons.perMonth', {
                        amount: money(a.unitFils, locale),
                      })}
                    </td>
                    <td data-label={tr('billing.addons.held')}>
                      {a.quantity}
                      {a.nextQuantity !== a.quantity ? (
                        <div className="muted" style={{ fontSize: 13 }}>
                          {tr('billing.addons.next', { quantity: a.nextQuantity })}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {canBuy &&
                      billing.addonsAvailable &&
                      !open &&
                      !a.included &&
                      (a.stackable || a.quantity === 0) ? (
                        <form action={buyAddon} className="inline-form">
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="productKey" value={a.productKey} />
                          {a.stackable ? (
                            <select name="quantity" aria-label={tr('billing.addons.quantity')}>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input type="hidden" name="quantity" value="1" />
                          )}
                          <button type="submit" className="btn">
                            {tr('billing.addons.add')}
                          </button>
                        </form>
                      ) : null}
                      {manage && a.quantity > 0 ? (
                        <form action={scheduleAddon} className="inline-form">
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="productKey" value={a.productKey} />
                          <select
                            name="quantity"
                            defaultValue={a.nextQuantity}
                            aria-label={tr('billing.addons.renewWith')}
                          >
                            {Array.from({ length: a.quantity + 1 }, (_, n) => (
                              <option key={n} value={n}>
                                {n === 0 ? tr('billing.addons.remove') : n}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className="btn secondary">
                            {tr('billing.addons.renewWith')}
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {billing.entitlements.length ? (
        <section className="card" aria-labelledby="included" style={{ marginBottom: 16 }}>
          <h2 id="included">{tr('billing.included')}</h2>
          <p className="muted">
            {tr('billing.usage', {
              team: billing.usage.teamAccounts,
              branches: billing.usage.branches,
            })}
          </p>
          <ul>
            {billing.entitlements.map((e) => (
              <li key={e.feature}>
                {e.name[locale]}
                {e.limit !== null ? ` · ${tr('billing.limit', { limit: e.limit })}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card" aria-labelledby="invoices" style={{ marginBottom: 16 }}>
        <h2 id="invoices">{tr('admin.subscriptions.invoices')}</h2>
        {invoices.length ? (
          <div className="table-wrap">
            <table className="cards">
              <thead>
                <tr>
                  <th>{tr('subscription.invoice.number')}</th>
                  <th>{tr('subscription.invoice.kind')}</th>
                  <th>{tr('admin.subscriptions.period')}</th>
                  <th>{tr('subscription.invoice.total')}</th>
                  <th>{tr('admin.subscriptions.status')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td data-label={tr('subscription.invoice.number')} className="ltr-inline">
                      {inv.number}
                      {inv.draft ? ` (${tr('billing.draft')})` : ''}
                    </td>
                    <td data-label={tr('subscription.invoice.kind')}>
                      {tr(`subscription.invoice.kind.${inv.kind}`)}
                    </td>
                    <td data-label={tr('admin.subscriptions.period')}>
                      {when(inv.periodStart)} – {when(inv.periodEnd)}
                    </td>
                    <td data-label={tr('subscription.invoice.total')}>
                      {money(inv.totalFils, locale)}
                      {inv.refundedFils > 0
                        ? ` · ${tr('subscription.invoice.refunded')} ${money(inv.refundedFils, locale)}`
                        : ''}
                    </td>
                    <td data-label={tr('admin.subscriptions.status')}>
                      {tr(`subscription.invoice.status.${inv.status}`)}
                      {inv.paidVia ? ` · ${tr(`subscription.invoice.via.${inv.paidVia}`)}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">{tr('billing.noInvoices')}</p>
        )}
      </section>

      <section className="card" aria-labelledby="history">
        <h2 id="history">{tr('admin.subscriptions.history')}</h2>
        {history.length ? (
          <ol className="timeline">
            {history.map((e) => (
              <li key={e.id}>
                <strong>{tr(`subscription.event.${e.kind}`)}</strong>
                {e.productName
                  ? ` · ${e.productName[locale]}${e.quantity !== null ? ` (${e.quantity})` : ''}`
                  : ''}{' '}
                <span className="muted">
                  {when(e.occurredAt)} · {tr(`subscription.actor.${e.actorType}`)}
                  {e.invoiceNumber ? ` · ${e.invoiceNumber}` : ''}
                </span>
                {e.reason ? <div className="muted">{e.reason}</div> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">{tr('billing.noHistory')}</p>
        )}
      </section>
    </Workspace>
  );
}

function InvoiceLines({
  invoice,
  locale,
  tr,
}: {
  invoice: {
    lines: { kind: string; description: { en: string; ar: string }; amountFils: number }[];
    vatFils: number;
    totalFils: number;
  };
  locale: 'en' | 'ar';
  tr: (key: MessageKey, vars?: Record<string, string | number>) => string;
}) {
  return (
    <table className="totals">
      <tbody>
        {invoice.lines.map((line, i) => (
          <tr key={i}>
            <td>{line.description[locale]}</td>
            <td>{money(line.amountFils, locale)}</td>
          </tr>
        ))}
        {invoice.vatFils > 0 ? (
          <tr>
            <td>{tr('billing.vat')}</td>
            <td>{money(invoice.vatFils, locale)}</td>
          </tr>
        ) : null}
        <tr>
          <th>{tr('subscription.invoice.total')}</th>
          <th>{money(invoice.totalFils, locale)}</th>
        </tr>
      </tbody>
    </table>
  );
}
