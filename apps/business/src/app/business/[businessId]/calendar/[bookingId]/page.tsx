import type { MerchantBooking } from '@jays/contracts';
import { DEFAULT_TIMEZONE, localDateOf } from '@jays/domain';
import type { MessageKey } from '@jays/i18n';
import { Workspace, loadBusiness, money } from '../../../../../components/Workspace';
import { serverApi } from '../../../../../lib/api';
import { translator } from '../../../../../lib/i18n';
import { bookingAction, updateTravel } from '../../schedule-actions';

type Search = Promise<Record<string, string | undefined>>;
type Action = 'check_in' | 'complete' | 'no_show' | 'cancel';

/** What a scheduler can do next with an appointment in this status. */
function actionsFor(b: MerchantBooking): Action[] {
  if (b.status === 'confirmed') return ['check_in', 'no_show', 'cancel'];
  if (b.status === 'checked_in') return ['complete'];
  return [];
}

/**
 * One appointment, rebuilt to the approved JOIE prototype B-20: actions with the policy the
 * customer accepted, each part of the price and what the business keeps, the client (with a home
 * visit's address and travel steps) and the history. Amounts come from the API (ADR-0025/0027).
 */
export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; bookingId: string }>;
  searchParams: Search;
}) {
  const { businessId, bookingId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const path = `/business/${businessId}/calendar/${bookingId}`;
  const b = await (await serverApi()).merchantBooking(businessId, bookingId);
  const lang = locale === 'ar' ? 'ar-AE' : 'en-AE';
  const fmt = new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: DEFAULT_TIMEZONE,
  });
  const dayFmt = new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeZone: DEFAULT_TIMEZONE });
  const timeFmt = new Intl.DateTimeFormat(lang, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: DEFAULT_TIMEZONE,
  });
  const m = (n: number) => money(n, locale);
  const canSchedule = business.myCapabilities.includes('bookings.schedule');
  const a = b.amounts;
  type Row = [MessageKey, number | null, boolean];
  const rows: Row[] = [];
  if (a) {
    rows.push(['amounts.service', a.serviceFils, false]);
    if (a.addonsFils > 0) rows.push(['amounts.addons', a.addonsFils, false]);
    if (a.travelFeeFils > 0) rows.push(['amounts.travel', a.travelFeeFils, false]);
    rows.push(['amounts.vatIncluded', a.vatFils, true]);
    if (a.refundedFils > 0) rows.push(['amounts.refunded', a.refundedFils, false]);
    rows.push(
      ['amounts.commission', a.commissionFils, true],
      ['amounts.commissionVat', a.commissionVatFils, true],
      ['amounts.processingFee', a.processingFeeFils, true],
    );
  }
  const next =
    b.location !== 'home'
      ? null
      : b.travelStatus === 'not_started' && b.status === 'confirmed'
        ? 'on_the_way'
        : b.travelStatus === 'on_the_way' && ['confirmed', 'checked_in'].includes(b.status)
          ? 'arrived'
          : null;
  const day = localDateOf(new Date(b.startAt), DEFAULT_TIMEZONE);
  const actions = canSchedule ? actionsFor(b) : [];
  const hidden = (
    <>
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="bookingId" value={b.id} />
      <input type="hidden" name="version" value={b.version} />
      <input type="hidden" name="back" value="detail" />
    </>
  );
  const address = b.homeAddress
    ? [
        b.homeAddress.unit,
        b.homeAddress.building,
        b.homeAddress.street,
        b.homeAddress.area,
        b.homeAddress.emirate,
      ]
        .filter(Boolean)
        .join(', ')
    : null;

  return (
    <Workspace
      locale={locale}
      business={business}
      tab="calendar"
      path={path}
      title={b.service.title[locale]}
      subtitle={[
        dayFmt.format(new Date(b.startAt)),
        timeFmt.format(new Date(b.startAt)),
        tr('joie.appt.minutes', { n: b.service.durationMin }),
        b.staff.displayName,
        `#${b.id.slice(0, 8).toUpperCase()}`,
      ].join(' · ')}
      actions={<span className={`badge ${b.status} lg`}>{tr(`bookingStatus.${b.status}`)}</span>}
      back={{ href: `/business/${businessId}/calendar?date=${day}`, label: tr('calendar.title') }}
      error={query['error']}
      notice={query['saved'] ? tr('common.saved') : undefined}
    >
      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel" aria-labelledby="actions-title">
            <h2 id="actions-title" className="panel-title">
              {tr('joie.appt.actions')}
            </h2>
            {actions.length === 0 && !next ? (
              <p className="panel-note">{tr('joie.appt.noActions')}</p>
            ) : (
              <div className="action-row">
                {actions
                  .filter((x) => x !== 'cancel')
                  .map((x) => (
                    <form key={x} action={bookingAction}>
                      {hidden}
                      <input type="hidden" name="action" value={x} />
                      <button className={x === 'no_show' ? 'btn secondary' : 'btn'} type="submit">
                        {tr(`booking.action.${x}`)}
                      </button>
                    </form>
                  ))}
                {next ? (
                  <form action={updateTravel}>
                    {hidden}
                    <input type="hidden" name="status" value={next} />
                    <button className="btn secondary" type="submit">
                      {tr(`travel.mark.${next}`)}
                    </button>
                  </form>
                ) : null}
              </div>
            )}
            {actions.includes('cancel') ? (
              <form action={bookingAction} className="action-row">
                {hidden}
                <input type="hidden" name="action" value="cancel" />
                <label className="sr-only" htmlFor="reason">
                  {tr('calendar.cancelReason')}
                </label>
                <input
                  id="reason"
                  name="reason"
                  type="text"
                  placeholder={tr('calendar.cancelReason')}
                  maxLength={500}
                />
                <button className="btn secondary danger" type="submit">
                  {tr('booking.action.cancel')}
                </button>
              </form>
            ) : null}
            <p className="panel-note">
              {tr('policy.cutoff', { hours: b.policy.cutoffHours })}{' '}
              {tr('policy.late', { percent: b.policy.lateRefundBps / 100 })}{' '}
              {tr('policy.noShow', { percent: b.policy.noShowRefundBps / 100 })}{' '}
              {b.location === 'home' ? `${tr('policy.travelFee')} ` : ''}
              {tr('joie.appt.auditNote')}
            </p>
          </section>
          <section className="panel" aria-labelledby="amounts-title">
            <h2 id="amounts-title" className="panel-title">
              {tr('amounts.title')}
            </h2>
            <dl className="amount-rows">
              {rows.map(([key, value, quiet]) => (
                <div key={key} className={quiet ? 'quiet' : undefined}>
                  <dt>{tr(key)}</dt>
                  <dd>
                    {value === null
                      ? key === 'amounts.processingFee'
                        ? tr('amounts.processingPending')
                        : tr('amounts.notCaptured')
                      : m(value)}
                  </dd>
                </div>
              ))}
              {b.addons.map((x) => (
                <div key={x.id} className="quiet">
                  <dt>· {x.title[locale]}</dt>
                  <dd>{m(x.priceFils)}</dd>
                </div>
              ))}
              <div className="total">
                <dt>{tr('amounts.total')}</dt>
                <dd>{m(b.priceFils)}</dd>
              </div>
              {a && a.merchantNetFils !== null ? (
                <div>
                  <dt>{tr('amounts.net')}</dt>
                  <dd>{m(a.merchantNetFils)}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        </div>
        <div className="panel-stack">
          <section className="panel" aria-labelledby="client-title">
            <h2 id="client-title" className="panel-title">
              {tr('joie.appt.client')}
            </h2>
            <p>{b.customer.name ?? tr('joie.dash.walkIn')}</p>
            {b.customer.phone ? <p className="panel-note ltr">{b.customer.phone}</p> : null}
            {b.note ? (
              <p className="panel-note">{tr('joie.appt.notes', { note: b.note })}</p>
            ) : null}
            {address ? (
              <div className="cool-box">
                <strong>{tr('joie.appt.homeVisit')}</strong>
                <span>
                  {address}
                  {b.homeAddress?.directions ? ` · ${b.homeAddress.directions}` : ''}
                </span>
                <span>
                  {tr('booking.travelFee', { amount: m(b.travelFeeFils) })} ·{' '}
                  {tr(`travel.status.${b.travelStatus ?? 'not_started'}`)}
                </span>
              </div>
            ) : null}
          </section>
          <section className="panel" aria-labelledby="history-title">
            <h2 id="history-title" className="panel-title">
              {tr('joie.appt.history')}
            </h2>
            <ul className="history">
              <li>
                {tr(`booking.source.${b.source}`)} ·{' '}
                {b.paymentMode === 'prepaid' ? tr('booking.prepaid') : tr('booking.payAtVenue')}
              </li>
              <li>{tr('joie.appt.bookedAt', { at: fmt.format(new Date(b.createdAt)) })}</li>
              {b.rescheduledCount > 0 ? (
                <li>{tr('joie.appt.rescheduledN', { n: b.rescheduledCount })}</li>
              ) : null}
              {b.travelEvents.map((t) => (
                <li key={t.status}>
                  {tr(`travel.status.${t.status}`)} · <bdi>{fmt.format(new Date(t.at))}</bdi>
                </li>
              ))}
              {b.canceledBy ? (
                <li>
                  {tr('joie.appt.canceledBy', { who: tr(`joie.appt.who.${b.canceledBy}`) })}
                  {b.cancelReason ? ` · ${b.cancelReason}` : ''}
                </li>
              ) : null}
              {b.refundFils ? <li>{tr('booking.refunded', { amount: m(b.refundFils) })}</li> : null}
            </ul>
          </section>
        </div>
      </div>
    </Workspace>
  );
}
