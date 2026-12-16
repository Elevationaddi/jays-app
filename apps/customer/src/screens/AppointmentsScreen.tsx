import type { Availability, Booking, WaitlistEntry } from '@jays/contracts';
import { addDays, localDateOf } from '@jays/domain';
import { colors, radius } from '@jays/ui';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ReviewForm } from '../components/AfterSales';
import { Invoices } from '../components/Invoices';
import {
  ChipRow,
  Cta,
  DirIcon,
  EmptyState,
  Eyebrow,
  Skeleton,
  SkeletonList,
  UnderlineTabs,
} from '../components/joie';
import { Tabs } from '../components/Tabs';
import { DISPLAY, Text } from '../components/Text';
import { Banner, Screen, StatusBadge } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { money, shortDate, timeIn } from '../format';

const when = (b: Booking, locale: 'en' | 'ar', tr: ReturnType<typeof useApp>['tr']) =>
  tr('booking.at', {
    date: shortDate(b.startAt, locale, b.timeZone),
    time: timeIn(b.startAt, locale, b.timeZone),
  });

const CLOSED = ['canceled', 'expired'];
type Scope = 'upcoming' | 'past' | 'cancelled';

/** Upcoming, past and cancelled appointments (C-19, approved JOIE layout). */
export function AppointmentsScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [scope, setScope] = useState<Scope>('upcoming');
  const [lists, setLists] = useState<{ upcoming: Booking[]; past: Booking[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<WaitlistEntry[]>([]);

  useEffect(() => {
    if (!state.session) return;
    let cancelled = false;
    api
      .waitlist()
      .then((w) => !cancelled && setWaiting(w.items))
      .catch(() => !cancelled && setWaiting([]));
    return () => {
      cancelled = true;
    };
  }, [api, state.session]);

  const leave = (id: string) =>
    api
      .leaveWaitlist(id)
      .then((w) => setWaiting(w.items))
      .catch((e) => setError(tr(errorKey(e).key)));

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/appointments' });
      return;
    }
    let cancelled = false;
    Promise.all([
      api.bookings({ scope: 'upcoming', limit: 50 }),
      api.bookings({ scope: 'past', limit: 50 }),
    ])
      .then(([u, p]) => {
        if (!cancelled) setLists({ upcoming: u.items, past: p.items });
      })
      .catch((e) => {
        if (!cancelled) setError(tr(errorKey(e).key));
      });
    return () => {
      cancelled = true;
    };
  }, [api, state.session]);

  const items = !lists
    ? null
    : scope === 'cancelled'
      ? [...lists.upcoming, ...lists.past].filter((b) => CLOSED.includes(b.status))
      : lists[scope].filter((b) => !CLOSED.includes(b.status));

  return (
    <Screen bleed footer={<Tabs />}>
      <Pressable
        accessibilityRole="button"
        onPress={() => dispatch({ type: 'navigate', route: '/account' })}
        style={st.backRow}
      >
        <DirIcon Icon={ArrowLeft} size={22} />
        <Text style={st.backText}>{tr('account.title')}</Text>
      </Pressable>
      <Text accessibilityRole="header" aria-level={1} style={st.title}>
        {tr('joie.account.appointments')}
      </Text>
      <UnderlineTabs
        style={{ marginTop: 16 }}
        value={scope}
        onChange={setScope}
        items={[
          { key: 'upcoming', label: tr('appointments.upcoming') },
          { key: 'past', label: tr('appointments.past') },
          { key: 'cancelled', label: tr('joie.appts.cancelled') },
        ]}
      />
      {error ? (
        <View style={st.pad}>
          <Banner kind="error">{error}</Banner>
        </View>
      ) : null}
      {scope === 'upcoming' && waiting.length > 0 ? (
        <View style={st.section}>
          <Eyebrow>{tr('waitlist.title')}</Eyebrow>
          {waiting.map((w) => (
            <View key={w.id} style={st.waitCard}>
              <Text style={st.strong}>{w.service.title[state.locale]}</Text>
              <Text style={st.meta}>
                {w.venue.name[state.locale]} ·{' '}
                {shortDate(`${w.date}T12:00:00Z`, state.locale, 'UTC')}
                {w.staff ? ` · ${w.staff.displayName}` : ''}
              </Text>
              <Text style={st.meta}>
                {tr(w.status === 'notified' ? 'waitlist.opened' : 'waitlist.waiting')}
              </Text>
              <View style={st.rowGap}>
                {w.status === 'notified' ? (
                  <Cta
                    style={{ flex: 1, height: 44 }}
                    label={tr('waitlist.bookNow')}
                    onPress={() =>
                      dispatch({
                        type: 'openService',
                        venueId: w.venue.id,
                        serviceId: w.service.id,
                        prefill: { branchId: w.branch.id, staffId: w.staff?.id, date: w.date },
                      })
                    }
                  />
                ) : null}
                <Cta
                  tone="outline"
                  style={{ flex: 1, height: 44 }}
                  label={tr('waitlist.leave')}
                  onPress={() => void leave(w.id)}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {items === null ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          title={tr('joie.orders.emptyTitle')}
          body={tr('joie.appts.emptyBody')}
          action={
            <Cta
              label={tr('joie.appts.bookServices')}
              onPress={() => dispatch({ type: 'navigate', route: '/services' })}
            />
          }
        />
      ) : (
        <View style={{ marginHorizontal: 20 }}>
          {items.map((b) => (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'openBooking', bookingId: b.id })}
              style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}
            >
              <View style={st.dateTile}>
                <Text style={st.mon}>{monthOf(b, state.locale)}</Text>
                <Text style={st.day}>{dayOf(b, state.locale)}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={st.service}>{b.service.title[state.locale]}</Text>
                <Text style={st.meta}>
                  {b.business.name[state.locale]} · {timeIn(b.startAt, state.locale, b.timeZone)} ·{' '}
                  {b.staff.displayName}
                </Text>
                <View style={st.rowBetween}>
                  <StatusBadge status={b.status} label={tr(`bookingStatus.${b.status}`)} />
                  <Text style={st.price}>{money(b.payableFils, state.locale)}</Text>
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const monthOf = (b: Booking, locale: 'en' | 'ar') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    month: 'short',
    timeZone: b.timeZone,
  }).format(new Date(b.startAt));
const dayOf = (b: Booking, locale: 'en' | 'ar') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    day: 'numeric',
    timeZone: b.timeZone,
  }).format(new Date(b.startAt));

/** One appointment: details, payment if still held, cancel (with refund preview) and move. */
export function AppointmentScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [booking, setBooking] = useState<Booking | 'loading' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<Availability | 'loading' | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  /** Whether a completed appointment can still be reviewed (one review per appointment, T10). */
  const [canReview, setCanReview] = useState(false);

  const load = useCallback(async () => {
    if (!state.bookingId) return;
    try {
      setBooking(await api.booking(state.bookingId));
    } catch {
      setBooking('error');
    }
  }, [api, state.bookingId]);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/appointments' });
      return;
    }
    void load();
  }, [load, state.session]);

  const completedId =
    typeof booking === 'object' && booking.status === 'completed' ? booking.id : null;
  useEffect(() => {
    if (!completedId) return setCanReview(false);
    let cancelled = false;
    api
      .myReviews({ limit: 100 })
      .then((p) => {
        if (!cancelled) setCanReview(!p.items.some((r) => r.bookingId === completedId));
      })
      .catch(() => {
        if (!cancelled) setCanReview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, completedId]);

  useEffect(() => {
    if (!moving || typeof booking !== 'object' || !date) return;
    let cancelled = false;
    setSlots('loading');
    setSlot(null);
    api
      .availability({
        branchId: booking.branch.id,
        serviceId: booking.service.id,
        date,
        location: booking.location,
        // The appointment keeps its booked length, add-ons included.
        ...(booking.addons.length > 0
          ? { addonIds: booking.addons.map((x) => x.id).join(',') }
          : {}),
      })
      .then((a) => {
        if (!cancelled) setSlots(a);
      })
      .catch(() => {
        if (!cancelled) setSlots(null);
      });
    return () => {
      cancelled = true;
    };
  }, [api, moving, booking, date]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(tr(errorKey(e).key));
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <Pressable
      accessibilityRole="button"
      onPress={() => dispatch({ type: 'navigate', route: '/appointments' })}
      style={st.backRow}
    >
      <DirIcon Icon={ArrowLeft} size={22} />
      <Text style={st.backText}>{tr('joie.account.appointments')}</Text>
    </Pressable>
  );

  if (booking === 'loading') {
    return (
      <Screen bleed footer={<Tabs />}>
        {back}
        <View style={st.pad}>
          <Skeleton style={{ height: 180 }} />
        </View>
      </Screen>
    );
  }
  if (booking === 'error') {
    return (
      <Screen bleed footer={<Tabs />}>
        {back}
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      </Screen>
    );
  }

  const b = booking;
  const today = localDateOf(new Date(), b.timeZone);
  const dates = Array.from({ length: 14 }, (_, i) => addDays(today, i));

  const cancel = () =>
    run(async () => {
      setBooking(await api.cancelBooking(b.id));
      setNotice(tr('appointments.canceled'));
    });
  const move = () =>
    run(async () => {
      if (!slot) return;
      setBooking(await api.rescheduleBooking(b.id, slot, null));
      setMoving(false);
      setNotice(tr('appointments.moved'));
    });
  const payNow = () =>
    run(async () => {
      const p = await api.payBooking(b.id);
      if (p.paymentIntentId && p.paymentClientSecret) {
        await api.mockConfirmPayment(p.paymentIntentId, p.paymentClientSecret, 'success');
      }
      for (let i = 0; i < 15; i += 1) {
        const next = await api.booking(b.id);
        if (next.status !== 'held') {
          setBooking(next);
          return;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    });

  const where = b.homeAddress
    ? tr('joie.appt.yourHome', {
        address: [b.homeAddress.unit, b.homeAddress.building, b.homeAddress.area]
          .filter(Boolean)
          .join(', '),
      })
    : `${b.business.name[state.locale]} · ${b.branch.name[state.locale]}`;
  const cutoff = new Date(new Date(b.startAt).getTime() - b.policy.cutoffHours * 3600_000);
  const paidLike = b.status !== 'held' && b.status !== 'expired';

  return (
    <Screen bleed footer={<Tabs />}>
      {back}
      <View style={st.hero}>
        <Text style={st.heroKicker}>{tr(`bookingStatus.${b.status}`)}</Text>
        <Text accessibilityRole="header" aria-level={1} style={st.heroTitle}>
          {b.service.title[state.locale]}
        </Text>
        <Text style={st.heroWhen}>{when(b, state.locale, tr)}</Text>
        <Text style={st.heroSub}>
          {tr('joie.appt.with', {
            minutes: b.service.durationMin,
            name: b.staff.displayName,
          })}
        </Text>
      </View>
      {notice ? (
        <View style={st.pad}>
          <Banner kind="info">{notice}</Banner>
        </View>
      ) : null}
      {error ? (
        <View style={st.pad}>
          <Banner kind="error">{error}</Banner>
        </View>
      ) : null}
      {b.travelStatus && b.travelStatus !== 'not_started' ? (
        <View style={st.pad}>
          <Banner kind="info">{tr(`appointments.travel.${b.travelStatus}`)}</Banner>
        </View>
      ) : null}

      <View style={st.facts}>
        <Fact label={tr('joie.appt.where')} value={where} />
        {!b.homeAddress ? (
          <Fact label="" value={[b.branch.building, b.branch.street, b.branch.area].join(', ')} />
        ) : null}
        <Fact label={tr('joie.appt.reference')} value={`BK-${b.id.slice(0, 6).toUpperCase()}`} />
        {b.addons.length > 0 ? (
          <Fact
            label={tr('joie.appt.addons')}
            value={`${b.addons.map((x) => x.title[state.locale]).join(', ')} · ${money(b.addonsFils, state.locale)}`}
          />
        ) : null}
        {b.travelFeeFils > 0 ? (
          <Fact label={tr('joie.appt.travel')} value={money(b.travelFeeFils, state.locale)} />
        ) : null}
        <Fact
          label={paidLike ? tr('joie.appt.paid') : tr('joie.appt.toPay')}
          value={money(b.payableFils, state.locale)}
          strong
        />
        {b.refundFils ? (
          <Fact label={tr('joie.appt.refund')} value={money(b.refundFils, state.locale)} />
        ) : null}
        <Fact
          label={tr('joie.appt.cancellation')}
          value={`${tr('joie.appt.cancelFree', {
            date: `${shortDate(cutoff.toISOString(), state.locale, b.timeZone)} ${timeIn(cutoff.toISOString(), state.locale, b.timeZone)}`,
            percent: b.policy.lateRefundBps / 100,
          })}. ${tr('policy.noShow', { percent: b.policy.noShowRefundBps / 100 })}${
            b.location === 'home' ? ` ${tr('policy.travelFee')}` : ''
          }`}
        />
      </View>

      {b.status === 'held' && b.payment?.paymentIntentId ? (
        <View style={st.pad}>
          <Cta label={tr('appointments.payNow')} onPress={() => void payNow()} busy={busy} />
        </View>
      ) : null}

      {moving ? (
        <View style={[st.section, st.moveCard]}>
          <Eyebrow>{tr('appointments.reschedule')}</Eyebrow>
          <ChipRow
            label={tr('book.date')}
            value={date ?? ''}
            onChange={setDate}
            items={dates.map((d) => ({
              key: d,
              label: shortDate(`${d}T12:00:00Z`, state.locale, 'UTC'),
            }))}
          />
          {slots === 'loading' ? (
            <Skeleton style={{ height: 44 }} />
          ) : slots && slots.slots.length > 0 ? (
            <View style={st.slotGrid}>
              {slots.slots.map((x) => {
                const on = x.startAt === slot;
                return (
                  <Pressable
                    key={x.startAt}
                    accessibilityRole="radio"
                    aria-checked={on}
                    onPress={() => setSlot(x.startAt)}
                    style={[st.slot, on && st.slotOn]}
                  >
                    <Text style={[st.slotText, on && { color: colors.onAccent }]}>
                      {timeIn(x.startAt, state.locale, b.timeZone)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : date ? (
            <Text style={st.meta}>{tr('book.noSlots')}</Text>
          ) : null}
          <Cta
            label={tr('appointments.rescheduleSave')}
            onPress={() => void move()}
            disabled={!slot}
            busy={busy}
          />
          <Cta tone="outline" label={tr('common.cancel')} onPress={() => setMoving(false)} />
        </View>
      ) : (
        <View style={st.actions}>
          {b.canReschedule ? (
            <Cta
              tone="outline"
              style={st.action}
              label={tr('appointments.reschedule')}
              onPress={() => {
                setMoving(true);
                setDate(localDateOf(new Date(b.startAt), b.timeZone));
              }}
            />
          ) : null}
          {b.cancelRefundFils !== null ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void cancel()}
              disabled={busy}
              style={[st.action, st.dangerBtn]}
            >
              <Text style={st.dangerText}>{tr('joie.appt.cancelBooking')}</Text>
            </Pressable>
          ) : null}
          {['completed', 'canceled', 'no_show', 'expired'].includes(b.status) ? (
            <Cta
              tone="outline"
              style={st.action}
              label={tr('appointments.bookAgain')}
              busy={busy}
              onPress={() =>
                void run(async () => {
                  const r = await api.rebook(b.id);
                  if (!r.available) {
                    setError(tr('appointments.rebookUnavailable'));
                    return;
                  }
                  dispatch({
                    type: 'openService',
                    venueId: r.venueId,
                    serviceId: r.serviceId,
                    prefill: {
                      branchId: r.branchId,
                      staffId: r.staffId,
                      addonIds: r.addonIds,
                      location: r.location,
                      addressId: r.addressId,
                    },
                  });
                })
              }
            />
          ) : null}
          <Cta
            tone="outline"
            style={st.action}
            label={tr('joie.orders.support')}
            onPress={() =>
              dispatch({ type: 'newTicket', draft: { type: 'booking', bookingId: b.id } })
            }
          />
        </View>
      )}

      {b.cancelRefundFils !== null && !moving ? (
        <View style={st.warm}>
          <Text style={st.warmText}>
            {tr('joie.appt.cancelPreview', {
              amount: money(b.cancelRefundFils, state.locale),
            })}
          </Text>
        </View>
      ) : null}

      {canReview ? (
        <View style={st.pad}>
          <ReviewForm
            title={b.service.title[state.locale]}
            onSubmit={async (rating, body) => {
              await api.createReview({ bookingId: b.id, rating, ...(body ? { body } : {}) });
              setCanReview(false);
              setNotice(tr('care.reviewed'));
            }}
          />
        </View>
      ) : null}
      <View style={st.pad}>
        <Invoices bookingId={b.id} back="/appointments/detail" />
      </View>
    </Screen>
  );
}

function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={[st.fact, !label && { borderTopWidth: 0, paddingTop: 0 }]}>
      <Text style={st.factLabel}>{label}</Text>
      <Text style={[st.factValue, strong && { fontWeight: '600' }]}>{value}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12 },
  section: { paddingHorizontal: 20, paddingTop: 16, gap: 10 },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 10,
    minHeight: 44,
  },
  backText: { fontSize: 15, color: colors.textMuted },
  title: {
    paddingHorizontal: 20,
    paddingTop: 8,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    color: colors.text,
  },
  meta: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  strong: { fontSize: 14, fontWeight: '600', color: colors.text },
  rowGap: { flexDirection: 'row', gap: 10, marginTop: 6 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  waitCard: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  dateTile: {
    width: 56,
    backgroundColor: colors.surfaceCool,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  mon: { fontSize: 11, fontWeight: '600', color: colors.info, textTransform: 'uppercase' },
  day: { fontSize: 22, fontWeight: '600', lineHeight: 24, color: colors.text },
  service: { fontSize: 15, fontWeight: '600', lineHeight: 20, color: colors.text },
  price: { fontSize: 14, fontWeight: '600', color: colors.text, writingDirection: 'ltr' },
  hero: { marginHorizontal: 20, marginTop: 16, backgroundColor: colors.surfaceCool, padding: 20 },
  heroKicker: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.96,
    textTransform: 'uppercase',
    color: colors.info,
  },
  heroTitle: {
    fontFamily: DISPLAY,
    fontSize: 28,
    lineHeight: 31,
    fontWeight: '500',
    color: colors.text,
    marginTop: 6,
  },
  heroWhen: { fontSize: 15, color: colors.text, marginTop: 8 },
  heroSub: { fontSize: 13, color: colors.info, marginTop: 6 },
  facts: { marginHorizontal: 20, marginTop: 20, borderBottomWidth: 1, borderColor: colors.border },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  factLabel: { fontSize: 14, color: colors.textMuted },
  factValue: { fontSize: 14, color: colors.text, flexShrink: 1, textAlign: 'right' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginHorizontal: 20, marginTop: 20 },
  action: { flexGrow: 1, flexBasis: '45%', height: 44 },
  dangerBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerText: { fontSize: 15, fontWeight: '600', color: colors.danger },
  warm: { marginHorizontal: 20, marginTop: 16, padding: 14, backgroundColor: colors.surfaceWarm },
  warmText: { fontSize: 13, color: colors.warning, lineHeight: 20 },
  moveCard: { marginTop: 8 },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: {
    width: '22.6%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
  },
  slotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  slotText: { fontSize: 14, fontWeight: '500', color: colors.text },
});
