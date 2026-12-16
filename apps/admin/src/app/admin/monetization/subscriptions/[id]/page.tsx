import { ApiClientError } from '@jays/api-client';
import { notFound } from 'next/navigation';
import { ErrorAlert } from '../../../../../components/ErrorAlert';
import { PageHead } from '../../../../../components/PageHead';
import { Shell } from '../../../../../components/Shell';
import { requireAdmin } from '../../../../../lib/admin';
import { translator } from '../../../../../lib/i18n';
import {
  cancelSubscription,
  decideTransfer,
  recordTransfer,
  settleRefund,
  voidInvoice,
} from '../actions';

type Search = Promise<Record<string, string | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One subscription: invoices, history, bank transfers and refunds (ADR-0049 section 8). A bank
 * transfer pays an invoice only once a second admin approves it (M-01 option B).
 */
export default async function SubscriptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Search;
}) {
  const { id } = await params;
  const query = await searchParams;
  if (!UUID.test(id)) notFound();
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin(`/admin/monetization/subscriptions/${id}`);
  if (!admin.capabilities.includes('finance.view')) {
    return (
      <Shell locale={locale} admin={admin} current="monetization">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  let d;
  try {
    d = await api.adminSubscription(id);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) notFound();
    throw error;
  }
  const canManage = admin.capabilities.includes('finance.manage');
  const s = d.subscription;
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const dateTime = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const money = (fils: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
      style: 'currency',
      currency: 'AED',
    }).format(fils / 100);
  const open = d.invoices.find((i) => i.status === 'open');
  const ended = s.status === 'canceled' || s.status === 'expired';
  const today = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);

  return (
    <Shell locale={locale} admin={admin} current="monetization">
      <PageHead
        back={{ href: '/admin/monetization/subscriptions', label: tr('admin.subscriptions.title') }}
        title={s.business.name[locale]}
      />
      {query['saved'] ? (
        <div className="alert info" role="status">
          {tr('common.saved')}
        </div>
      ) : null}
      <ErrorAlert locale={locale} code={query['error']} />
      <dl className="facts">
        <dt>{tr('admin.subscriptions.plan')}</dt>
        <dd>
          {s.planName[locale]} · {tr(`subscription.interval.${s.interval}`)}
          {s.foundingOffer ? (
            <span className="muted"> · {tr('subscription.foundingOffer')}</span>
          ) : null}
        </dd>
        <dt>{tr('admin.subscriptions.status')}</dt>
        <dd>
          {tr(`subscription.status.${s.status}`)}
          {s.cancelAtPeriodEnd ? ` · ${tr('subscription.endsAtPeriodEnd')}` : ''}
        </dd>
        <dt>{tr('admin.subscriptions.period')}</dt>
        <dd>
          {s.currentPeriodStart && s.currentPeriodEnd
            ? `${date.format(new Date(s.currentPeriodStart))} – ${date.format(new Date(s.currentPeriodEnd))}`
            : '—'}
        </dd>
        {s.nextChange ? (
          <>
            <dt>{tr('subscription.nextChange')}</dt>
            <dd>
              {s.nextChange.planName[locale]} ·{' '}
              {tr(`subscription.interval.${s.nextChange.interval}`)}
            </dd>
          </>
        ) : null}
        {s.graceEndsAt ? (
          <>
            <dt>{tr('subscription.graceEnds')}</dt>
            <dd>{dateTime.format(new Date(s.graceEndsAt))}</dd>
          </>
        ) : null}
      </dl>

      <section style={{ marginTop: 24 }}>
        <h2>{tr('admin.subscriptions.invoices')}</h2>
        <div className="table-wrap panel flush">
          <table>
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
              {d.invoices.map((i) => (
                <tr key={i.id}>
                  <td className="ltr">
                    {i.number}
                    {i.draft ? (
                      <div className="muted">{tr('subscription.invoice.draft')}</div>
                    ) : null}
                  </td>
                  <td>{tr(`subscription.invoice.kind.${i.kind}`)}</td>
                  <td>
                    {date.format(new Date(i.periodStart))} – {date.format(new Date(i.periodEnd))}
                  </td>
                  <td>
                    {money(i.totalFils)}
                    {i.creditFils > 0 ? (
                      <div className="muted">
                        {tr('subscription.invoice.credit')}: {money(i.creditFils)}
                      </div>
                    ) : null}
                    {i.refundedFils > 0 ? (
                      <div className="muted">
                        {tr('subscription.invoice.refunded')}: {money(i.refundedFils)}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {tr(`subscription.invoice.status.${i.status}`)}
                    {i.paidVia ? (
                      <div className="muted">{tr(`subscription.invoice.via.${i.paidVia}`)}</div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canManage && open ? (
        <section style={{ marginTop: 24 }}>
          <h2>{tr('admin.subscriptions.recordTransfer')}</h2>
          <p className="muted">{tr('admin.subscriptions.recordTransferHelp')}</p>
          <form action={recordTransfer} className="stack">
            <input type="hidden" name="subscriptionId" value={s.id} />
            <input type="hidden" name="invoiceId" value={open.id} />
            <label htmlFor="bt-amount">
              {tr('admin.subscriptions.amount')} ({open.number}: {money(open.totalFils)})
            </label>
            <input
              id="bt-amount"
              name="amount"
              className="ltr"
              inputMode="decimal"
              defaultValue={(open.totalFils / 100).toFixed(2)}
              required
            />
            <label htmlFor="bt-ref">{tr('admin.subscriptions.bankReference')}</label>
            <input
              id="bt-ref"
              name="reference"
              className="ltr"
              minLength={3}
              maxLength={100}
              required
            />
            <label htmlFor="bt-date">{tr('admin.subscriptions.receivedOn')}</label>
            <input id="bt-date" name="receivedOn" type="date" defaultValue={today} required />
            <button className="btn" type="submit">
              {tr('admin.subscriptions.record')}
            </button>
          </form>
          <form action={voidInvoice} className="stack" style={{ marginTop: 16 }}>
            <input type="hidden" name="subscriptionId" value={s.id} />
            <input type="hidden" name="invoiceId" value={open.id} />
            <label htmlFor="void-reason">{tr('admin.subscriptions.voidReason')}</label>
            <input id="void-reason" name="reason" minLength={3} maxLength={500} required />
            <button className="btn secondary" type="submit">
              {tr('admin.subscriptions.void')}
            </button>
          </form>
        </section>
      ) : null}

      {d.bankTransfers.length > 0 ? (
        <section style={{ marginTop: 24 }}>
          <h2>{tr('admin.subscriptions.transfers')}</h2>
          <div className="table-wrap panel flush">
            <table>
              <thead>
                <tr>
                  <th>{tr('subscription.invoice.number')}</th>
                  <th>{tr('admin.subscriptions.bankReference')}</th>
                  <th>{tr('admin.subscriptions.amount')}</th>
                  <th>{tr('admin.subscriptions.recordedBy')}</th>
                  <th>{tr('admin.subscriptions.status')}</th>
                </tr>
              </thead>
              <tbody>
                {d.bankTransfers.map((t) => (
                  <tr key={t.id}>
                    <td className="ltr">{t.invoiceNumber}</td>
                    <td className="ltr">{t.bankReference}</td>
                    <td>{money(t.amountFils)}</td>
                    <td className="muted">
                      {t.recordedBy ?? '—'} · {dateTime.format(new Date(t.recordedAt))}
                    </td>
                    <td>
                      {tr(`admin.subscriptions.transfer.${t.status}`)}
                      {t.decidedBy ? <div className="muted">{t.decidedBy}</div> : null}
                      {canManage && t.status === 'pending_approval' ? (
                        <form action={decideTransfer} className="inline-form">
                          <input type="hidden" name="subscriptionId" value={s.id} />
                          <input type="hidden" name="transferId" value={t.id} />
                          <button className="btn" type="submit" name="approve" value="true">
                            {tr('admin.subscriptions.approve')}
                          </button>
                          <button
                            className="btn secondary"
                            type="submit"
                            name="approve"
                            value="false"
                          >
                            {tr('admin.subscriptions.reject')}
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

      {d.refunds.length > 0 ? (
        <section style={{ marginTop: 24 }}>
          <h2>{tr('admin.subscriptions.refunds')}</h2>
          <div className="table-wrap panel flush">
            <table>
              <thead>
                <tr>
                  <th>{tr('subscription.invoice.number')}</th>
                  <th>{tr('admin.subscriptions.amount')}</th>
                  <th>{tr('admin.subscriptions.status')}</th>
                </tr>
              </thead>
              <tbody>
                {d.refunds.map((r) => (
                  <tr key={r.id}>
                    <td className="ltr">
                      {r.number} · {r.invoiceNumber}
                    </td>
                    <td>
                      {money(r.amountFils)}
                      <div className="muted">{tr(`subscription.invoice.via.${r.method}`)}</div>
                    </td>
                    <td>
                      {tr(`admin.subscriptions.refund.${r.status}`)}
                      {canManage && r.status === 'pending' && r.method === 'bank_transfer' ? (
                        <form action={settleRefund} className="inline-form">
                          <input type="hidden" name="subscriptionId" value={s.id} />
                          <input type="hidden" name="refundId" value={r.id} />
                          <input
                            name="reference"
                            className="ltr"
                            aria-label={tr('admin.subscriptions.bankReference')}
                            minLength={3}
                            required
                          />
                          <button className="btn" type="submit">
                            {tr('admin.subscriptions.settleRefund')}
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

      <section style={{ marginTop: 24 }}>
        <h2>{tr('admin.subscriptions.history')}</h2>
        <ul className="timeline">
          {d.events.map((e) => (
            <li key={e.id}>
              <strong>{tr(`subscription.event.${e.kind}`)}</strong>{' '}
              <span className="muted">
                {dateTime.format(new Date(e.occurredAt))}
                {e.actorName
                  ? ` · ${e.actorName}`
                  : ` · ${tr(`subscription.actor.${e.actorType}`)}`}
                {e.invoiceNumber ? ` · ${e.invoiceNumber}` : ''}
              </span>
              {e.reason ? <div className="muted">{e.reason}</div> : null}
            </li>
          ))}
        </ul>
      </section>

      {canManage && !ended ? (
        <section style={{ marginTop: 24 }}>
          <h2>{tr('admin.subscriptions.cancel')}</h2>
          <form action={cancelSubscription} className="stack">
            <input type="hidden" name="subscriptionId" value={s.id} />
            <label htmlFor="cancel-reason">{tr('admin.monetization.reason')}</label>
            <input id="cancel-reason" name="reason" minLength={3} maxLength={500} required />
            <label>
              <input type="checkbox" name="immediately" value="true" />{' '}
              {tr('admin.subscriptions.cancelNow')}
            </label>
            <button className="btn danger" type="submit">
              {tr('admin.subscriptions.cancel')}
            </button>
          </form>
        </section>
      ) : null}
    </Shell>
  );
}
