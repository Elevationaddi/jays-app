import type { MerchantBooking, Staff } from '@jays/contracts';
import {
  BLOCK_KINDS,
  DEFAULT_TIMEZONE,
  addDays,
  isLocalDate,
  localDateOf,
  weekdayOf,
} from '@jays/domain';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { addBlock, createManualBooking, removeBlock } from '../schedule-actions';

type Search = Promise<Record<string, string | undefined>>;
type View = 'day' | 'week' | 'month';
type Block = {
  id: string;
  staffId: string;
  startsAt: string;
  endsAt: string;
  kind: (typeof BLOCK_KINDS)[number];
  reason: string | null;
};
const UUID = /^[0-9a-f-]{36}$/i;
const HOUR_PX = 64;
/** Staff colours from the JOIE palette (prototype B-19: cool, warm, rosewood tint). */
const TONES = [
  { bg: 'var(--color-surface-cool)', line: 'var(--color-text-cool-ink)' },
  { bg: 'var(--color-surface-warm)', line: 'var(--color-text-warm-ink)' },
  { bg: 'var(--color-surface-primary-tint)', line: 'var(--color-brand-rosewood)' },
  { bg: 'var(--color-semantic-success-bg)', line: 'var(--color-semantic-success)' },
  { bg: 'var(--color-surface-sunken)', line: 'var(--color-text-secondary)' },
];
const DONE = new Set(['canceled', 'expired']);

/** Minutes after local midnight of an instant, in UAE time. */
function minutesOf(iso: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: DEFAULT_TIMEZONE,
  }).formatToParts(new Date(iso));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}
const hm = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
/** UTC instant of local midnight on a date in UAE time (no daylight saving). */
const midnight = (date: string) => new Date(`${date}T00:00:00+04:00`).toISOString();
/** Monday of the week that holds the date (UAE working week). */
const mondayOf = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));

/**
 * Calendar, rebuilt to the approved JOIE prototype B-19: day view with a column per staff member
 * (shift in the header, appointments and blocked time placed by the hour), week and month views,
 * "Block time" (thread D's blocks endpoints) and "New booking" (manual, pay at venue).
 * Appointment actions live on the appointment page (B-20).
 */
export default async function CalendarPage({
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
  const base = `/business/${businessId}/calendar`;
  const today = localDateOf(new Date(), DEFAULT_TIMEZONE);
  const date = query['date'] && isLocalDate(query['date']) ? query['date'] : today;
  const view: View = query['view'] === 'week' || query['view'] === 'month' ? query['view'] : 'day';
  const panel = query['panel'] === 'block' || query['panel'] === 'new' ? query['panel'] : null;
  const branchFilter = query['branch'] && UUID.test(query['branch']) ? query['branch'] : undefined;
  const href = (o: { date?: string; view?: View; panel?: string | null }) => {
    const p = new URLSearchParams();
    p.set('date', o.date ?? date);
    const v = o.view ?? view;
    if (v !== 'day') p.set('view', v);
    if (branchFilter) p.set('branch', branchFilter);
    if (o.panel) p.set('panel', o.panel);
    return `${base}?${p.toString()}`;
  };
  const path = href({});
  const frame = { locale, business, tab: 'calendar' as const, path, title: tr('calendar.title') };
  const caps = business.myCapabilities;
  if (!caps.includes('appointments.view_all') && !caps.includes('appointments.view_own')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const canSchedule = caps.includes('bookings.schedule');

  // The dates the view covers.
  const monthStart = `${date.slice(0, 8)}01`;
  const monthEnd = addDays(`${addDays(monthStart, 32).slice(0, 8)}01`, -1);
  const [from, to] =
    view === 'day'
      ? [date, date]
      : view === 'week'
        ? [mondayOf(date), addDays(mondayOf(date), 6)]
        : [monthStart, monthEnd];

  const api = await serverApi();
  const loadBookings = async () => {
    const items: MerchantBooking[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 5; i += 1) {
      const page = await api.calendar(businessId, {
        from,
        to,
        ...(branchFilter ? { branchId: branchFilter } : {}),
        ...(cursor ? { cursor } : {}),
        limit: 200,
      });
      items.push(...page.items);
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    return items;
  };
  const [bookings, branches, services, allStaff, blockPage] = await Promise.all([
    loadBookings(),
    api.branches(businessId),
    api.services(businessId),
    api.staff(businessId),
    view === 'month'
      ? Promise.resolve(null)
      : api
          .blocks(businessId, { from: midnight(from), to: midnight(addDays(to, 1)), limit: 100 })
          .catch(() => null),
  ]);
  const blocks: Block[] = blockPage?.items ?? [];
  const staff: Staff[] = allStaff.filter(
    (s) => s.status === 'active' && (!branchFilter || s.branchIds.includes(branchFilter)),
  );
  for (const b of bookings) {
    if (!staff.some((s) => s.id === b.staff.id)) {
      staff.push({
        id: b.staff.id,
        displayName: b.staff.displayName,
        bio: null,
        membershipId: null,
        status: 'active',
        branchIds: [],
        serviceIds: [],
        shifts: [],
      });
    }
  }
  const tone = (staffId: string) =>
    TONES[
      Math.max(
        0,
        staff.findIndex((s) => s.id === staffId),
      ) % TONES.length
    ] ?? TONES[0]!;
  const shiftsOn = (s: Staff, day: string) =>
    s.shifts.filter(
      (x) => x.weekday === weekdayOf(day) && (!branchFilter || x.branchId === branchFilter),
    );
  const dayOf = (iso: string) => localDateOf(new Date(iso), DEFAULT_TIMEZONE);
  const shown = bookings.filter((b) => !DONE.has(b.status));

  const lang = locale === 'ar' ? 'ar-AE' : 'en-AE';
  const timeFmt = new Intl.DateTimeFormat(lang, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: DEFAULT_TIMEZONE,
  });
  const utc = (d: string) => new Date(`${d}T00:00:00Z`);
  const dayTitle = new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeZone: 'UTC' });
  const monthTitle = new Intl.DateTimeFormat(lang, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const shortDay = new Intl.DateTimeFormat(lang, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const dow = new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' });
  const title =
    view === 'day'
      ? dayTitle.format(utc(date))
      : view === 'week'
        ? `${shortDay.format(utc(from))} – ${shortDay.format(utc(to))}`
        : monthTitle.format(utc(date));
  const step = view === 'day' ? 1 : view === 'week' ? 7 : 0;
  const prevDate = step ? addDays(date, -step) : addDays(monthStart, -1).slice(0, 8) + '01';
  const nextDate = step ? addDays(date, step) : addDays(monthEnd, 1);

  // Day view: the hours between the earliest shift or appointment and the latest.
  let startMin = 9 * 60;
  let endMin = 21 * 60;
  if (view === 'day') {
    const starts: number[] = [];
    const ends: number[] = [];
    for (const s of staff) {
      for (const x of shiftsOn(s, date)) {
        starts.push(hm(x.start));
        ends.push(hm(x.end));
      }
    }
    for (const b of shown) {
      starts.push(minutesOf(b.startAt));
      ends.push(minutesOf(b.endAt) || 24 * 60);
    }
    if (starts.length) startMin = Math.floor(Math.min(...starts) / 60) * 60;
    if (ends.length) endMin = Math.min(24 * 60, Math.ceil(Math.max(...ends) / 60) * 60);
    if (endMin <= startMin) endMin = startMin + 60;
  }
  const hours = Array.from({ length: (endMin - startMin) / 60 }, (_, i) => startMin / 60 + i);
  const place = (startIso: string, endIso: string): CSSProperties => {
    const s = Math.max(startMin, minutesOf(startIso));
    const e = Math.min(endMin, minutesOf(endIso) || 24 * 60);
    return {
      top: ((s - startMin) * HOUR_PX) / 60,
      height: Math.max(22, ((e - s) * HOUR_PX) / 60 - 3),
    };
  };

  const activeBranches = branches.filter((b) => b.status === 'active');
  const activeServices = services.filter((s) => s.status === 'active');
  const views: View[] = ['day', 'week', 'month'];

  const actions = (
    <>
      <nav className="segmented" aria-label={tr('joie.cal.view')}>
        {views.map((v) => (
          <Link
            key={v}
            href={href({ view: v, panel: null })}
            aria-current={v === view ? 'page' : undefined}
          >
            {tr(`joie.cal.${v}`)}
          </Link>
        ))}
      </nav>
      {canSchedule ? (
        <>
          <Link className="btn secondary compact" href={href({ panel: 'block' })}>
            {tr('staff.addBlock')}
          </Link>
          <Link className="btn compact" href={href({ panel: 'new' })}>
            {tr('joie.cal.newBooking')}
          </Link>
        </>
      ) : null}
    </>
  );

  const hiddenCalendar = (
    <>
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="date" value={date} />
      {view !== 'day' ? <input type="hidden" name="view" value={view} /> : null}
      {branchFilter ? <input type="hidden" name="branch" value={branchFilter} /> : null}
    </>
  );

  return (
    <Workspace
      {...frame}
      subtitle={tr('joie.cal.subtitle', { title, n: shown.length })}
      actions={actions}
      error={query['error']}
      notice={query['saved'] ? tr('common.saved') : undefined}
    >
      <div className="cal-toolbar">
        <Link
          className="icon-btn"
          href={href({ date: prevDate, panel: null })}
          aria-label={tr('joie.cal.prev')}
        >
          <span aria-hidden="true" className="chev prev" />
        </Link>
        <strong>{title}</strong>
        <Link
          className="icon-btn"
          href={href({ date: nextDate, panel: null })}
          aria-label={tr('joie.cal.next')}
        >
          <span aria-hidden="true" className="chev next" />
        </Link>
        <Link className="chip-link" href={href({ date: today, panel: null })}>
          {tr('joie.cal.today')}
        </Link>
        <form method="get" action={base} className="cal-filter">
          {view !== 'day' ? <input type="hidden" name="view" value={view} /> : null}
          <label className="sr-only" htmlFor="date">
            {tr('calendar.date')}
          </label>
          <input id="date" name="date" type="date" dir="ltr" defaultValue={date} />
          {branches.length > 1 ? (
            <>
              <label className="sr-only" htmlFor="branch">
                {tr('calendar.branch')}
              </label>
              <select id="branch" name="branch" defaultValue={branchFilter ?? ''}>
                <option value="">{tr('calendar.allBranches')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name[locale]}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          <button className="btn secondary compact" type="submit">
            {tr('calendar.show')}
          </button>
        </form>
        <ul className="cal-legend" aria-label={tr('business.nav.staff')}>
          {staff.slice(0, 6).map((s) => (
            <li key={s.id}>
              <span style={{ background: tone(s.id).bg }} />
              {s.displayName}
            </li>
          ))}
        </ul>
      </div>

      {canSchedule && panel === 'block' ? (
        <section className="panel cal-panel" aria-labelledby="block-title">
          <div className="panel-head">
            <h2 id="block-title">{tr('staff.addBlock')}</h2>
            <Link href={href({ panel: null })}>{tr('common.cancel')}</Link>
          </div>
          <p className="panel-note">{tr('joie.cal.blockHint')}</p>
          <form action={addBlock} className="cal-form">
            {hiddenCalendar}
            <input type="hidden" name="back" value="calendar" />
            <div className="field">
              <label htmlFor="b-staff">{tr('joie.cal.staff')}</label>
              <select id="b-staff" name="staffId" required>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="b-from">{tr('block.from')}</label>
              <input
                id="b-from"
                name="startsAt"
                type="datetime-local"
                dir="ltr"
                defaultValue={`${date}T13:00`}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="b-to">{tr('block.to')}</label>
              <input
                id="b-to"
                name="endsAt"
                type="datetime-local"
                dir="ltr"
                defaultValue={`${date}T14:00`}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="b-kind">{tr('block.kind')}</label>
              <select id="b-kind" name="kind" defaultValue="break">
                {BLOCK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {tr(`block.kind.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="b-reason">{tr('block.reason')}</label>
              <input id="b-reason" name="reason" type="text" maxLength={200} />
            </div>
            <button className="btn" type="submit">
              {tr('staff.addBlock')}
            </button>
          </form>
        </section>
      ) : null}

      {canSchedule && panel === 'new' ? (
        <section className="panel cal-panel" aria-labelledby="new-title">
          <div className="panel-head">
            <h2 id="new-title">{tr('joie.cal.newBooking')}</h2>
            <Link href={href({ panel: null })}>{tr('common.cancel')}</Link>
          </div>
          <p className="panel-note">{tr('manual.payAtVenue')}</p>
          {activeBranches.length && activeServices.length && staff.length ? (
            <form action={createManualBooking} className="cal-form">
              {hiddenCalendar}
              <div className="field">
                <label htmlFor="m-branch">{tr('calendar.branch')}</label>
                <select
                  id="m-branch"
                  name="branchId"
                  defaultValue={branchFilter ?? activeBranches[0]?.id}
                >
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name[locale]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="m-service">{tr('manual.service')}</label>
                <select id="m-service" name="serviceId">
                  {activeServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title[locale]} ({tr('common.minutes', { n: s.durationMin })})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="m-staff">{tr('manual.staff')}</label>
                <select id="m-staff" name="staffId">
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="m-time">{tr('manual.time')}</label>
                <input id="m-time" name="time" type="time" step={900} dir="ltr" required />
              </div>
              <div className="field">
                <label htmlFor="m-name">{tr('manual.customerName')}</label>
                <input id="m-name" name="customerName" type="text" maxLength={120} required />
              </div>
              <div className="field">
                <label htmlFor="m-phone">{tr('manual.customerPhone')}</label>
                <input id="m-phone" name="customerPhone" type="tel" dir="ltr" maxLength={16} />
              </div>
              <div className="field">
                <label htmlFor="m-note">{tr('manual.note')}</label>
                <input id="m-note" name="note" type="text" maxLength={500} />
              </div>
              <button className="btn" type="submit">
                {tr('manual.create')}
              </button>
            </form>
          ) : (
            <p className="muted">{tr('joie.cal.noStaff')}</p>
          )}
        </section>
      ) : null}

      {view === 'day' ? (
        staff.length === 0 ? (
          <p className="muted">{tr('joie.cal.noStaff')}</p>
        ) : (
          <div className="cal-scroll">
            <div
              className="cal-day"
              style={{ gridTemplateColumns: `60px repeat(${staff.length}, minmax(160px, 1fr))` }}
            >
              <div className="cal-corner" />
              {staff.map((s) => {
                const sh = shiftsOn(s, date);
                return (
                  <div key={s.id} className="cal-staff-head">
                    <span
                      className="avatar"
                      style={{ background: tone(s.id).bg }}
                      aria-hidden="true"
                    >
                      {s.displayName.slice(0, 1)}
                    </span>
                    <span>{s.displayName}</span>
                    <span className="muted">
                      ·{' '}
                      {sh.length
                        ? sh.map((x) => `${x.start}–${x.end}`).join(', ')
                        : tr('joie.cal.off')}
                    </span>
                  </div>
                );
              })}
              <div className="cal-hours" style={{ height: hours.length * HOUR_PX }}>
                {hours.map((h) => (
                  <div key={h} style={{ height: HOUR_PX }}>
                    <span className="ltr-inline">{`${String(h).padStart(2, '0')}:00`}</span>
                  </div>
                ))}
              </div>
              {staff.map((s) => {
                const sh = shiftsOn(s, date);
                const mine = shown.filter((b) => b.staff.id === s.id);
                const myBlocks = blocks.filter(
                  (k) => k.staffId === s.id && dayOf(k.startsAt) <= date && dayOf(k.endsAt) >= date,
                );
                return (
                  <div
                    key={s.id}
                    className="cal-col"
                    style={{ height: hours.length * HOUR_PX, backgroundSize: `100% ${HOUR_PX}px` }}
                  >
                    {/* Outside the shift is shaded, as in the prototype. */}
                    {sh.length === 0 ? (
                      <div className="cal-off" style={{ top: 0, height: '100%' }} />
                    ) : (
                      sh.map((x, i) => {
                        const prevEnd = i === 0 ? startMin : hm(sh[i - 1]!.end);
                        return (
                          <div
                            key={x.id}
                            className="cal-off"
                            style={{
                              top: ((prevEnd - startMin) * HOUR_PX) / 60,
                              height: Math.max(0, ((hm(x.start) - prevEnd) * HOUR_PX) / 60),
                            }}
                          />
                        );
                      })
                    )}
                    {sh.length ? (
                      <div
                        className="cal-off"
                        style={{
                          top: ((hm(sh[sh.length - 1]!.end) - startMin) * HOUR_PX) / 60,
                          bottom: 0,
                        }}
                      />
                    ) : null}
                    {myBlocks.map((k) => (
                      <div
                        key={k.id}
                        className="cal-block"
                        style={place(
                          dayOf(k.startsAt) < date ? midnight(date) : k.startsAt,
                          dayOf(k.endsAt) > date ? midnight(addDays(date, 1)) : k.endsAt,
                        )}
                      >
                        <span>
                          {k.reason || tr(`block.kind.${k.kind}`)} ·{' '}
                          <bdi>{timeFmt.format(new Date(k.startsAt))}</bdi>–
                          <bdi>{timeFmt.format(new Date(k.endsAt))}</bdi>
                        </span>
                        {canSchedule ? (
                          <form action={removeBlock}>
                            {hiddenCalendar}
                            <input type="hidden" name="back" value="calendar" />
                            <input type="hidden" name="staffId" value={k.staffId} />
                            <input type="hidden" name="blockId" value={k.id} />
                            <button type="submit" className="linklike">
                              {tr('block.remove')}
                            </button>
                          </form>
                        ) : null}
                      </div>
                    ))}
                    {mine.map((b) => (
                      <Link
                        key={b.id}
                        href={`${base}/${b.id}`}
                        className={`cal-appt ${b.status}`}
                        style={{
                          ...place(b.startAt, b.endAt),
                          background: tone(s.id).bg,
                          borderInlineStartColor: tone(s.id).line,
                        }}
                      >
                        <strong>
                          <bdi>{timeFmt.format(new Date(b.startAt))}</bdi> ·{' '}
                          {b.service.title[locale]}
                          {b.location === 'home' ? ` · ${tr('joie.dash.homeVisit')}` : ''}
                        </strong>
                        <span>
                          {b.customer.name ?? tr('joie.dash.walkIn')} ·{' '}
                          {tr(`bookingStatus.${b.status}`)}
                        </span>
                      </Link>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : null}

      {view === 'week' ? (
        <div className="cal-scroll">
          <div className="cal-week">
            {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
              const items = shown
                .filter((b) => dayOf(b.startAt) === d)
                .sort((a, b) => a.startAt.localeCompare(b.startAt));
              const closed = staff.every((s) => shiftsOn(s, d).length === 0);
              return (
                <div key={d} className={`cal-wday${d === today ? ' today' : ''}`}>
                  <Link className="cal-wday-head" href={href({ date: d, view: 'day' })}>
                    <span>{dow.format(utc(d))}</span>
                    <strong>{Number(d.slice(8))}</strong>
                  </Link>
                  <div className="cal-wday-items">
                    {items.map((b) => (
                      <Link
                        key={b.id}
                        href={`${base}/${b.id}`}
                        className="cal-witem"
                        style={{
                          background: tone(b.staff.id).bg,
                          borderInlineStartColor: tone(b.staff.id).line,
                        }}
                      >
                        <strong className="ltr-inline">
                          {timeFmt.format(new Date(b.startAt))}
                        </strong>
                        <span>{b.service.title[locale]}</span>
                      </Link>
                    ))}
                    {items.length === 0 && closed ? (
                      <p className="cal-closed">{tr('joie.cal.closed')}</p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {view === 'month' ? (
        <div className="cal-month">
          {Array.from({ length: 7 }, (_, i) => addDays(mondayOf(monthStart), i)).map((d) => (
            <div key={d} className="cal-mhead">
              {dow.format(utc(d))}
            </div>
          ))}
          {Array.from(
            {
              length:
                Math.ceil((((weekdayOf(monthStart) + 6) % 7) + Number(monthEnd.slice(8))) / 7) * 7,
            },
            (_, i) => addDays(mondayOf(monthStart), i),
          ).map((d) => {
            const inMonth = d >= monthStart && d <= monthEnd;
            const items = shown.filter((b) => dayOf(b.startAt) === d);
            const home = items.filter((b) => b.location === 'home').length;
            return (
              <Link
                key={d}
                href={href({ date: d, view: 'day' })}
                className={`cal-mday${inMonth ? '' : ' out'}${d === today ? ' today' : ''}`}
              >
                <span className="cal-mday-top">
                  <strong>{Number(d.slice(8))}</strong>
                  {items.length ? <span className="count">{items.length}</span> : null}
                </span>
                {home ? (
                  <span className="muted">{tr('joie.cal.monthNoteHome', { n: home })}</span>
                ) : null}
                {items.length ? (
                  <span className="muted ltr-inline">
                    {money(
                      items.reduce((sum, b) => sum + b.priceFils, 0),
                      locale,
                    )}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ) : null}
    </Workspace>
  );
}
