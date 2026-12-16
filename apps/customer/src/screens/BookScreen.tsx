import type {
  Address,
  Availability,
  Booking,
  Emirate,
  NextAvailable,
  PayBookingResponse,
  PublicVenue,
} from '@jays/contracts';
import { addDays, BOOKING_HORIZON_DAYS, coverageFor, localDateOf } from '@jays/domain';
import { colors, radius } from '@jays/ui';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CardPayment, useStripeKey } from '../components/CardPayment';
import {
  ChipRow,
  Cta,
  DirIcon,
  Eyebrow,
  RadioCard,
  Sheet,
  Skeleton,
  StepBar,
  TAP,
} from '../components/joie';
import { PayPage, PayResult } from '../components/PayPage';
import { DISPLAY, Text } from '../components/Text';
import { Banner, Field, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey, promoReason } from '../errors';
import { money, newIdempotencyKey, shortDate, timeIn } from '../format';

const ANY = 'any';
/** At most this many professionals get their own "next free" lookup. */
const NEXT_LOOKUPS = 8;

type Pick = 0 | 1 | 2 | 3;
type Step =
  | { name: 'pick'; at: Pick }
  | { name: 'pay'; booking: Booking; payment: PayBookingResponse | null }
  | { name: 'waiting'; booking: Booking }
  | { name: 'done'; booking: Booking };

/**
 * Booking flow (C-12 and the C-30 card page, approved JOIE layout; docs/05-workflows.md,
 * Appointment). Four steps: the professional (or anyone) and add-ons, a date on the month calendar
 * and a free time, where the appointment happens with notes and the policy, then the summary.
 * Confirming holds the time for 10 minutes and opens the payment page; the appointment is confirmed
 * only when the provider's signed webhook arrives, so the screen waits for the booking status
 * rather than assuming success.
 */
export function BookScreen() {
  const { state, api, dispatch, tr } = useApp();
  const stripeKey = useStripeKey();
  const venueId = state.storeByMode.services;
  const [venue, setVenue] = useState<PublicVenue | 'loading' | 'error'>('loading');
  const [branchId, setBranchId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string>(ANY);
  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [slots, setSlots] = useState<Availability | 'loading' | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ name: 'pick', at: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per chosen time: retrying after a lost response returns the same hold.
  const holdKey = useRef<{ slot: string; key: string } | null>(null);
  // An optional promotion code from this venue, checked by the server when the time is held.
  const [promoText, setPromoText] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  // Home visits (D9): where the appointment happens, and which saved address.
  const [location, setLocation] = useState<'venue' | 'home'>('venue');
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [emirates, setEmirates] = useState<Emirate[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [addressSheet, setAddressSheet] = useState(false);
  const [form, setForm] = useState({ emirate: '', area: '', street: '', building: '' });
  // Phase 8.7: add-ons, the next free time and the waitlist.
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [next, setNext] = useState<NextAvailable | null>(null);
  const [staffNext, setStaffNext] = useState<Record<string, NextAvailable | null>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const jumped = useRef(false);

  useEffect(() => {
    if (!venueId) {
      setVenue('error');
      return;
    }
    let cancelled = false;
    api
      .venue(venueId)
      .then((v) => {
        if (cancelled) return;
        setVenue(v);
        const service = v.services.find((x) => x.id === state.bookServiceId);
        const p = state.bookPrefill;
        setBranchId(
          p.branchId && service?.branchIds.includes(p.branchId)
            ? p.branchId
            : (service?.branchIds[0] ?? null),
        );
        setLocation(p.location ?? (service?.locationMode === 'home' ? 'home' : 'venue'));
        if (p.staffId && v.staff.some((x) => x.id === p.staffId)) setStaffId(p.staffId);
        setAddonIds((p.addonIds ?? []).filter((id) => service?.addons.some((a) => a.id === id)));
        if (p.addressId) setAddressId(p.addressId);
        const d = p.date ?? localDateOf(new Date(), v.branches[0]?.timezone ?? 'Asia/Dubai');
        setDate(d);
        setMonth(d.slice(0, 7));
      })
      .catch(() => {
        if (!cancelled) setVenue('error');
      });
    return () => {
      cancelled = true;
    };
  }, [api, venueId, state.bookServiceId, state.bookPrefill]);

  // The earliest free time, as a shortcut to the right day.
  useEffect(() => {
    if (!state.bookServiceId) return;
    let cancelled = false;
    api
      .nextAvailable(state.bookServiceId, { location })
      .then((n) => {
        if (cancelled) return;
        setNext(n);
        // Open the calendar on the first free day unless the customer came with a date.
        if (!jumped.current && !state.bookPrefill.date && n.startAt && n.timeZone) {
          jumped.current = true;
          const d = localDateOf(new Date(n.startAt), n.timeZone);
          setDate(d);
          setMonth(d.slice(0, 7));
        }
      })
      .catch(() => !cancelled && setNext(null));
    return () => {
      cancelled = true;
    };
  }, [api, state.bookServiceId, state.bookPrefill.date, location]);

  const service =
    typeof venue === 'object'
      ? venue.services.find((x) => x.id === state.bookServiceId)
      : undefined;
  const branch =
    typeof venue === 'object' ? venue.branches.find((b) => b.id === branchId) : undefined;
  const timeZone = branch?.timezone ?? 'Asia/Dubai';
  const staffOptions =
    typeof venue === 'object' && service
      ? venue.staff.filter(
          (p) => p.serviceIds.includes(service.id) && (!branchId || p.branchIds.includes(branchId)),
        )
      : [];
  const staffKey = staffOptions.map((p) => p.id).join(',');

  // Each professional's next free time, shown on their card (C-12 step 1).
  useEffect(() => {
    if (!state.bookServiceId || !staffKey) return;
    let cancelled = false;
    const ids = staffKey.split(',').slice(0, NEXT_LOOKUPS);
    void Promise.all(
      ids.map((id) =>
        api
          .nextAvailable(state.bookServiceId!, {
            staffId: id,
            location,
            ...(branchId ? { branchId } : {}),
          })
          .then((n) => [id, n] as const)
          .catch(() => [id, null] as const),
      ),
    ).then((pairs) => {
      if (!cancelled) setStaffNext(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [api, state.bookServiceId, staffKey, location, branchId]);

  // Saved addresses, once a home visit is chosen and the customer is signed in.
  useEffect(() => {
    if (location !== 'home' || !state.session || addresses !== null) return;
    Promise.all([api.addresses({ limit: 50 }), api.emirates()])
      .then(([a, e]) => {
        setAddresses(a.items);
        setEmirates(e.items);
        setAddressId(
          (current) =>
            (a.items.some((x) => x.id === current) ? current : null) ??
            (a.items.find((x) => x.isDefault) ?? a.items[0])?.id ??
            null,
        );
      })
      .catch((e) => setError(tr(errorKey(e).key)));
  }, [api, location, state.session, addresses, tr]);

  useEffect(() => {
    if (!service || !branchId || !date) return;
    let cancelled = false;
    setSlots('loading');
    setSlot(null);
    api
      .availability({
        branchId,
        serviceId: service.id,
        date,
        location,
        ...(staffId !== ANY ? { staffId } : {}),
        ...(addonIds.length > 0 ? { addonIds: addonIds.join(',') } : {}),
      })
      .then((a) => {
        if (!cancelled) setSlots(a);
      })
      .catch((e) => {
        if (!cancelled) {
          setSlots(null);
          setError(tr(errorKey(e).key));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, service, branchId, date, staffId, location, addonIds, tr]);

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(tr(errorKey(e).key));
      } finally {
        setBusy(false);
      }
    },
    [tr],
  );

  const hold = () =>
    run(async () => {
      if (!service || !branchId || !slot) return;
      if (!state.session) {
        dispatch({ type: 'requireSignIn', returnTo: '/services/book' });
        return;
      }
      if (location === 'home' && !addressId) return;
      const code = promoText.trim() || undefined;
      const text = note.trim() || null;
      const choice = `${slot}|${location}|${addressId ?? ''}|${addonIds.join(',')}|${code ?? ''}|${text ?? ''}`;
      if (holdKey.current?.slot !== choice) {
        holdKey.current = { slot: choice, key: newIdempotencyKey('hold') };
      }
      setPromoError(null);
      let booking;
      try {
        booking = await api.holdBooking(
          {
            branchId,
            serviceId: service.id,
            startAt: slot,
            staffId: staffId === ANY ? null : staffId,
            note: text,
            location,
            ...(location === 'home' ? { addressId } : {}),
            addonIds,
            ...(code ? { promoCode: code } : {}),
          },
          holdKey.current.key,
        );
      } catch (e) {
        const reason = promoReason(e);
        if (!reason) throw e;
        setPromoError(tr(`promo.reason.${reason}`));
        return;
      }
      setStep({ name: 'pay', booking, payment: await api.payBooking(booking.id) });
    });

  // Nothing is reserved: the customer is told once if a matching time opens.
  const joinWaitlist = () =>
    run(async () => {
      if (!service || !branchId || !date) return;
      if (!state.session) {
        dispatch({ type: 'requireSignIn', returnTo: '/services/book' });
        return;
      }
      await api.joinWaitlist({
        branchId,
        serviceId: service.id,
        date,
        ...(staffId !== ANY ? { staffId } : {}),
      });
      setNotice(tr('waitlist.joined'));
    });

  const saveAddress = () =>
    run(async () => {
      const a = await api.createAddress({ ...form, emirate: form.emirate as Address['emirate'] });
      setAddresses((list) => [...(list ?? []), a]);
      setAddressId(a.id);
      setForm({ emirate: '', area: '', street: '', building: '' });
      setAddressSheet(false);
    });

  const pay = (booking: Booking, payment: PayBookingResponse, outcome: 'success' | 'fail') =>
    run(async () => {
      if (!payment.paymentIntentId || !payment.paymentClientSecret) return;
      await api.mockConfirmPayment(payment.paymentIntentId, payment.paymentClientSecret, outcome);
      setStep({ name: 'waiting', booking });
    });

  // Wait for the provider's webhook to settle the booking (up to about 30 seconds).
  useEffect(() => {
    if (step.name !== 'waiting') return;
    let cancelled = false;
    let tries = 0;
    const tick = async () => {
      tries += 1;
      try {
        const b = await api.booking(step.booking.id);
        if (cancelled) return;
        if (b.status !== 'held') {
          setStep({ name: 'done', booking: b });
          return;
        }
      } catch {
        // keep waiting; the appointment page shows the final state too
      }
      if (!cancelled && tries < 30) setTimeout(() => void tick(), 1000);
    };
    void tick();
    return () => {
      cancelled = true;
    };
  }, [api, step]);

  const toVenue = () => dispatch({ type: 'navigate', route: '/services/store' });

  if (venue === 'loading') {
    return (
      <Screen bleed>
        <View role="progressbar" style={styles.pad} accessibilityLabel={tr('common.loading')}>
          <Skeleton style={{ height: 28, width: '70%' }} />
          <Skeleton style={{ height: 14, width: '40%', marginTop: 8 }} />
          <Skeleton style={{ height: 64, marginTop: 24 }} />
          <Skeleton style={{ height: 64, marginTop: 8 }} />
        </View>
      </Screen>
    );
  }
  if (venue === 'error' || !service) {
    return (
      <Screen bleed>
        <Pressable accessibilityRole="button" onPress={toVenue} style={styles.backRow}>
          <DirIcon Icon={ArrowLeft} size={22} />
          <Text style={styles.backText}>{tr('store.back')}</Text>
        </Pressable>
        <View style={styles.pad}>
          <Banner kind="error">{tr('store.loadError')}</Banner>
        </View>
      </Screen>
    );
  }

  // ---- Payment page, waiting and result (C-30) ------------------------------------------------
  if (step.name === 'pay' || step.name === 'waiting') {
    const b = step.booking;
    const payment = step.name === 'pay' ? step.payment : null;
    return (
      <Screen bleed>
        <PayPage
          forLabel={`${tr('joie.pay.forBooking', { brand: tr('app.name') })} · ${b.service.title[state.locale]}`}
          amountFils={b.payableFils}
          windowLine={
            b.holdExpiresAt
              ? tr('book.held', { time: timeIn(b.holdExpiresAt, state.locale, b.timeZone) })
              : null
          }
          waiting={step.name === 'waiting'}
          waitingLine={tr('book.waiting')}
          error={error}
        >
          {b.serviceFee ? (
            <Text style={styles.muted}>
              {tr('book.serviceFee', {
                amount: money(b.serviceFee.feeFils + b.serviceFee.vatFils, state.locale),
              })}
            </Text>
          ) : null}
          {payment && stripeKey === undefined ? (
            <Skeleton style={{ height: 48 }} />
          ) : payment && stripeKey && payment.paymentClientSecret ? (
            <CardPayment
              publishableKey={stripeKey}
              clientSecret={payment.paymentClientSecret}
              kind="booking"
              id={payment.bookingId}
              amountFils={payment.amountFils}
              onSubmitted={() => setStep({ name: 'waiting', booking: b })}
            />
          ) : payment ? (
            <>
              <Banner kind="info">{tr('checkout.simulatedNotice')}</Banner>
              <Cta
                label={tr('joie.pay.pay', { amount: money(b.payableFils, state.locale) })}
                onPress={() => void pay(b, payment, 'success')}
                busy={busy}
              />
              <Cta
                tone="outline"
                label={tr('book.payFail')}
                onPress={() => void pay(b, payment, 'fail')}
                disabled={busy}
              />
            </>
          ) : null}
        </PayPage>
      </Screen>
    );
  }
  if (step.name === 'done') {
    const b = step.booking;
    const ok = b.status === 'confirmed';
    return (
      <Screen bleed>
        <PayResult
          ok={ok}
          title={tr(ok ? 'joie.book.confirmed' : 'joie.checkout.payFailed')}
          body={tr(ok ? 'book.confirmed' : 'book.failed')}
          primary={{
            label: tr('book.view'),
            onPress: () => dispatch({ type: 'openBooking', bookingId: b.id }),
          }}
          secondary={{
            label: tr('joie.book.backServices'),
            onPress: () => dispatch({ type: 'navigate', route: '/services' }),
          }}
        >
          <Text style={styles.doneLine}>
            {tr('booking.at', {
              date: shortDate(b.startAt, state.locale, b.timeZone),
              time: timeIn(b.startAt, state.locale, b.timeZone),
            })}{' '}
            · {tr('booking.with', { name: b.staff.displayName })}
          </Text>
        </PayResult>
      </Screen>
    );
  }

  // ---- The four picking steps (C-12) ---------------------------------------------------------
  const at = step.at;
  const today = localDateOf(new Date(), timeZone);
  const lastDay = addDays(today, BOOKING_HORIZON_DAYS);
  const home = venue.homeServices;
  const offersBoth = service.locationMode === 'both' && home !== null;
  const address = addresses?.find((a) => a.id === addressId);
  const coverage = home && address ? coverageFor(home.areas, address) : null;
  const belowMinimum = home !== null && service.priceFils < home.minOrderFils;
  const homeBlocked = location === 'home' && (!address || !coverage || belowMinimum);
  const emirateName = (code: string) =>
    emirates.find((e) => e.code === code)?.name[state.locale] ?? code;
  const chosenAddons = service.addons.filter((a) => addonIds.includes(a.id));
  const addonsFils = chosenAddons.reduce((sum, a) => sum + a.priceFils, 0);
  const addonsMin = chosenAddons.reduce((sum, a) => sum + a.durationMin, 0);
  const travelFils = location === 'home' && coverage ? coverage.travelFeeFils : 0;
  const totalFils = service.priceFils + addonsFils + travelFils;
  const pro = staffId !== ANY ? venue.staff.find((p) => p.id === staffId) : undefined;
  const staffName = pro?.displayName ?? tr('joie.book.anyone');
  const where = (mode: 'venue' | 'home') =>
    tr(mode === 'home' ? 'joie.search.atHome' : 'joie.search.atVenue');
  const whereLine =
    service.locationMode === 'both'
      ? `${where('venue')} · ${where('home')}`
      : where(service.locationMode === 'home' ? 'home' : 'venue');
  const dateLabel = (d: string) => shortDate(`${d}T12:00:00Z`, state.locale, 'UTC');
  const slotLabel = slot ? timeIn(slot, state.locale, timeZone) : null;
  // Shown before payment (D7, ADR-0025): cancellation, no-show and, for a home visit, travel fee.
  const policy = [
    tr('book.policy', {
      hours: service.cancelCutoffHours,
      percent: service.lateCancelRefundBps / 100,
    }),
    tr('policy.noShow', { percent: service.noShowRefundBps / 100 }),
    location === 'home' ? tr('policy.travelFee') : null,
  ]
    .filter(Boolean)
    .join(' ');
  const nextLine = (n: NextAvailable | null | undefined) =>
    n?.startAt && n.timeZone
      ? `${shortDate(n.startAt, state.locale, n.timeZone)}, ${timeIn(n.startAt, state.locale, n.timeZone)}`
      : null;
  const goNext = () => {
    if (!next?.startAt || !next.timeZone) return;
    if (next.branchId && service.branchIds.includes(next.branchId)) setBranchId(next.branchId);
    const d = localDateOf(new Date(next.startAt), next.timeZone);
    setDate(d);
    setMonth(d.slice(0, 7));
  };

  const steps = [
    tr('joie.book.stepStaff'),
    tr('joie.book.stepTime'),
    tr('joie.book.stepDetails'),
    tr('joie.book.stepPay'),
  ];
  const canContinue =
    at === 0 ? true : at === 1 ? Boolean(slot) : at === 2 ? Boolean(slot) && !homeBlocked : true;
  const goBack = () => (at === 0 ? toVenue() : setStep({ name: 'pick', at: (at - 1) as Pick }));
  const onCta = () => {
    if (at < 3) {
      setError(null);
      setStep({ name: 'pick', at: (at + 1) as Pick });
    } else void hold();
  };

  const footer = (
    <View style={styles.footer}>
      <View style={styles.sumRow}>
        <Text style={[styles.muted, { flex: 1 }]} numberOfLines={1}>
          {date && slotLabel ? `${dateLabel(date)}, ${slotLabel} · ${staffName}` : staffName}
        </Text>
        <Text style={styles.strongPrice}>{money(totalFils, state.locale)}</Text>
      </View>
      <Cta
        label={
          at < 3
            ? at === 1 && !slot
              ? tr('joie.book.pickTime')
              : tr('joie.checkout.continue')
            : state.session
              ? tr('joie.book.confirmPay')
              : tr('book.signIn')
        }
        onPress={onCta}
        disabled={!canContinue || (at === 3 && Boolean(state.session) && homeBlocked)}
        busy={busy}
      />
    </View>
  );

  return (
    <Screen bleed footer={footer}>
      <Pressable accessibilityRole="button" onPress={goBack} style={styles.backRow}>
        <DirIcon Icon={ArrowLeft} size={22} />
        <Text style={styles.backText} numberOfLines={1}>
          {at === 0 ? venue.name[state.locale] : tr('common.back')}
        </Text>
      </Pressable>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" aria-level={1} style={styles.title}>
            {service.title[state.locale]}
          </Text>
          <Text style={styles.sub}>
            {tr('joie.home.min', { minutes: service.durationMin + addonsMin })} · {whereLine}
          </Text>
        </View>
        <Text style={styles.headPrice}>{money(service.priceFils, state.locale)}</Text>
      </View>
      <StepBar steps={steps} index={at} />
      {error ? (
        <View style={styles.pad}>
          <Banner kind="error">{error}</Banner>
        </View>
      ) : null}
      {notice ? (
        <View style={styles.pad}>
          <Banner kind="info">{notice}</Banner>
        </View>
      ) : null}

      {at === 0 ? (
        <View style={styles.section}>
          {service.branchIds.length > 1 && location === 'venue' ? (
            <>
              <Eyebrow>{tr('book.branch')}</Eyebrow>
              <ChipRow
                wrap
                label={tr('book.branch')}
                value={branchId ?? ''}
                onChange={(id) => {
                  setBranchId(id);
                  setStaffId(ANY);
                }}
                items={venue.branches
                  .filter((b) => service.branchIds.includes(b.id))
                  .map((b) => ({ key: b.id, label: b.name[state.locale] }))}
              />
            </>
          ) : null}
          <Eyebrow>{tr('joie.book.with')}</Eyebrow>
          <View style={{ gap: 8 }} accessibilityRole="radiogroup">
            <ProCard
              selected={staffId === ANY}
              onPress={() => setStaffId(ANY)}
              name={tr('joie.book.anyone')}
              role={tr('joie.book.firstFree')}
              next={nextLine(next)}
            />
            {staffOptions.map((p) => (
              <ProCard
                key={p.id}
                selected={staffId === p.id}
                onPress={() => setStaffId(p.id)}
                name={p.displayName}
                role={
                  p.rating
                    ? `★ ${p.rating.average.toFixed(1)} ${tr('joie.home.reviews', { count: p.rating.count })}`
                    : (p.bio?.[state.locale] ?? null)
                }
                next={nextLine(staffNext[p.id])}
              />
            ))}
          </View>
          {service.addons.length > 0 ? (
            <>
              <Eyebrow style={{ marginTop: 12 }}>{tr('book.addons')}</Eyebrow>
              <View>
                {service.addons.map((a, i) => {
                  const on = addonIds.includes(a.id);
                  return (
                    <Pressable
                      key={a.id}
                      accessibilityRole="checkbox"
                      aria-checked={on}
                      onPress={() =>
                        setAddonIds((ids) => (on ? ids.filter((x) => x !== a.id) : [...ids, a.id]))
                      }
                      style={[
                        styles.addon,
                        i === service.addons.length - 1 && { borderBottomWidth: 1 },
                      ]}
                    >
                      <Text style={[styles.body, { flex: 1 }]}>
                        {tr('joie.book.addonRow', {
                          title: a.title[state.locale],
                          minutes: a.durationMin,
                        })}
                      </Text>
                      <Text style={styles.price}>+ {money(a.priceFils, state.locale)}</Text>
                      <View style={[styles.box, on && styles.boxOn]}>
                        {on ? <Check size={14} color={colors.onAccent} strokeWidth={2} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      {at === 1 && month && date ? (
        <>
          <View style={styles.section}>
            <View style={styles.monthHead}>
              <MonthNav
                month={month}
                today={today}
                lastDay={lastDay}
                onChange={setMonth}
                locale={state.locale}
                labels={{ prev: tr('joie.book.prevMonth'), next: tr('joie.book.nextMonth') }}
              />
              {next?.startAt && next.timeZone ? (
                <Pressable accessibilityRole="button" onPress={goNext} hitSlop={8} style={TAP}>
                  <Text style={styles.link}>
                    {tr('joie.book.nextAvailable', {
                      date: shortDate(next.startAt, state.locale, next.timeZone),
                    })}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <MonthGrid
              month={month}
              selected={date}
              isOpen={(d) => {
                if (d < today || d > lastDay) return false;
                if (!branch || branch.hours.length === 0 || location === 'home') return true;
                const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
                return branch.hours.some((h) => h.weekday === wd);
              }}
              onPick={setDate}
              weekdays={tr('joie.book.weekdays').split(',')}
              unavailable={(d) => tr('joie.book.unavailable', { date: dateLabel(d) })}
              dateLabel={dateLabel}
            />
          </View>
          <View style={[styles.section, { paddingTop: 16 }]}>
            <Eyebrow>{dateLabel(date)}</Eyebrow>
            {slots === 'loading' ? (
              <View style={styles.slotGrid}>
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton key={i} style={styles.slotSkeleton} />
                ))}
              </View>
            ) : slots && slots.slots.length > 0 ? (
              <View style={styles.slotGrid} accessibilityRole="radiogroup">
                {slots.slots.map((x) => {
                  const on = x.startAt === slot;
                  return (
                    <Pressable
                      key={x.startAt}
                      accessibilityRole="radio"
                      aria-checked={on}
                      onPress={() => setSlot(x.startAt)}
                      style={[styles.slot, on && styles.slotOn]}
                    >
                      <Text style={[styles.slotText, on && { color: colors.onAccent }]}>
                        {timeIn(x.startAt, state.locale, timeZone)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <>
                <Text style={styles.muted}>{tr('book.noSlots')}</Text>
                {location === 'venue' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void joinWaitlist()}
                    disabled={busy}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                  >
                    <Text style={styles.link}>{tr('waitlist.join')}</Text>
                  </Pressable>
                ) : null}
              </>
            )}
            <Text style={styles.small}>
              {tr('joie.book.timesNote', {
                name: pro?.displayName ?? tr('joie.book.anyoneName'),
                zone: timeZone,
              })}
            </Text>
          </View>
        </>
      ) : null}

      {at === 2 ? (
        <View style={styles.section}>
          {offersBoth ? (
            <>
              <Eyebrow>{tr('joie.book.where')}</Eyebrow>
              <View style={styles.segment} accessibilityRole="radiogroup">
                {(['venue', 'home'] as const).map((m) => {
                  const on = location === m;
                  return (
                    <Pressable
                      key={m}
                      accessibilityRole="radio"
                      aria-checked={on}
                      onPress={() => {
                        setLocation(m);
                        setSlot(null);
                      }}
                      style={[styles.segItem, on && { backgroundColor: colors.ink }]}
                    >
                      <Text style={[styles.segText, on && { color: colors.onAccent }]}>
                        {where(m)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
          {location === 'home' && home ? (
            !state.session ? (
              <Text style={styles.muted}>{tr('book.homeSignIn')}</Text>
            ) : addresses === null ? (
              <Skeleton style={{ height: 72 }} />
            ) : (
              <>
                {addresses.length === 0 ? (
                  <Text style={styles.muted}>{tr('book.noAddresses')}</Text>
                ) : null}
                {addresses.map((a) => {
                  const covered = coverageFor(home.areas, a);
                  return (
                    <RadioCard
                      key={a.id}
                      selected={a.id === addressId}
                      onPress={() => setAddressId(a.id)}
                      title={[a.label, a.building, a.area].filter(Boolean).join(' · ')}
                      lines={[]}
                    >
                      <Text
                        style={[
                          styles.smallLine,
                          { color: covered ? colors.success : colors.danger },
                        ]}
                      >
                        {covered ? tr('joie.book.covered') : tr('book.notCovered')}
                      </Text>
                    </RadioCard>
                  );
                })}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setAddressSheet(true)}
                  style={styles.addLink}
                >
                  <Plus size={18} color={colors.accent} strokeWidth={1.5} />
                  <Text style={styles.link}>{tr('joie.checkout.addAddress')}</Text>
                </Pressable>
                {coverage ? (
                  <View style={styles.sumRow}>
                    <Text style={styles.muted}>{tr('joie.book.travelFee')}</Text>
                    <Text style={styles.price}>{money(coverage.travelFeeFils, state.locale)}</Text>
                  </View>
                ) : null}
                {belowMinimum ? (
                  <Banner kind="error">
                    {tr('book.belowMinimum', { amount: money(home.minOrderFils, state.locale) })}
                  </Banner>
                ) : (
                  <Text style={styles.small}>
                    {tr('joie.book.minimum', { amount: money(home.minOrderFils, state.locale) })}{' '}
                    {tr('book.coverage', {
                      areas: home.areas
                        .map(
                          (a) => `${emirateName(a.emirate)} (${a.area ?? tr('home.wholeEmirate')})`,
                        )
                        .join(', '),
                    })}
                  </Text>
                )}
              </>
            )
          ) : branch ? (
            <View style={styles.card}>
              <Text style={styles.strong}>
                {venue.name[state.locale]} · {branch.name[state.locale]}
              </Text>
              <Text style={styles.muted}>
                {tr('joie.book.branch', {
                  address: [branch.building, branch.street, branch.area].join(', '),
                })}
              </Text>
            </View>
          ) : null}
          <Field
            label={tr('joie.book.notes')}
            value={note}
            onChangeText={setNote}
            placeholder={tr('joie.book.notesHint')}
            multiline
            maxLength={500}
            style={styles.notes}
          />
          <View style={styles.policy}>
            <Text style={styles.policyText}>{policy}</Text>
          </View>
        </View>
      ) : null}

      {at === 3 ? (
        <View style={styles.section}>
          <Eyebrow>{tr('joie.book.summary')}</Eyebrow>
          <View style={styles.summary}>
            <SummaryRow label={tr('joie.book.service')} value={service.title[state.locale]} />
            <SummaryRow label={tr('joie.book.with')} value={staffName} />
            <SummaryRow
              label={tr('joie.book.when')}
              value={date && slotLabel ? `${dateLabel(date)}, ${slotLabel}` : '-'}
            />
            <SummaryRow
              label={tr('joie.book.where')}
              value={
                location === 'home'
                  ? address
                    ? [address.building, address.area].filter(Boolean).join(', ')
                    : where('home')
                  : (branch?.name[state.locale] ?? where('venue'))
              }
            />
          </View>
          <View style={styles.sumRow}>
            <Text style={styles.muted}>{service.title[state.locale]}</Text>
            <Text style={styles.price}>{money(service.priceFils, state.locale)}</Text>
          </View>
          {chosenAddons.map((a) => (
            <View key={a.id} style={styles.sumRow}>
              <Text style={styles.muted}>{a.title[state.locale]}</Text>
              <Text style={styles.price}>{money(a.priceFils, state.locale)}</Text>
            </View>
          ))}
          {location === 'home' && coverage ? (
            <View style={styles.sumRow}>
              <Text style={styles.muted}>{tr('joie.book.travelFee')}</Text>
              <Text style={styles.price}>{money(coverage.travelFeeFils, state.locale)}</Text>
            </View>
          ) : null}
          <View style={[styles.sumRow, styles.totalRow]}>
            <Text style={styles.total}>
              {tr('joie.cart.total')} <Text style={styles.vat}>{tr('joie.product.inclVat')}</Text>
            </Text>
            <Text style={[styles.total, styles.price]}>{money(totalFils, state.locale)}</Text>
          </View>
          <Field
            label={tr('promo.codeOptional')}
            value={promoText}
            onChangeText={(v) => setPromoText(v.toUpperCase())}
            autoCapitalize="characters"
            maxLength={24}
            ltr
          />
          {promoError ? <Banner kind="error">{promoError}</Banner> : null}
          <Text style={styles.small}>{tr('joie.book.holdNote')}</Text>
        </View>
      ) : null}

      <Sheet
        open={addressSheet}
        onClose={() => setAddressSheet(false)}
        title={tr('joie.checkout.newAddress')}
        footer={
          <Cta
            label={tr('checkout.saveAddress')}
            onPress={() => void saveAddress()}
            disabled={!form.emirate || !form.area || !form.street || !form.building}
            busy={busy}
          />
        }
      >
        <ChipRow
          wrap
          label={tr('welcome.emirate.choose')}
          value={form.emirate}
          onChange={(emirate) => setForm({ ...form, emirate })}
          items={[...new Set((home?.areas ?? []).map((a) => a.emirate))].map((code) => ({
            key: code as string,
            label: emirateName(code),
          }))}
        />
        <Field
          label={tr('checkout.area')}
          value={form.area}
          onChangeText={(area) => setForm({ ...form, area })}
        />
        <Field
          label={tr('checkout.street')}
          value={form.street}
          onChangeText={(street) => setForm({ ...form, street })}
        />
        <Field
          label={tr('checkout.building')}
          value={form.building}
          onChangeText={(building) => setForm({ ...form, building })}
        />
      </Sheet>
    </Screen>
  );
}

/** A professional choice: avatar, name, a second line and their next free time (C-12). */
function ProCard({
  selected,
  onPress,
  name,
  role,
  next,
}: {
  selected: boolean;
  onPress: () => void;
  name: string;
  role: string | null;
  next: string | null;
}) {
  const sub = selected ? 'rgba(255,255,255,0.72)' : colors.textMuted;
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      onPress={onPress}
      style={[styles.pro, selected && styles.proOn]}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{name.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.proName, selected && { color: colors.onAccent }]}>{name}</Text>
        {role ? (
          <Text style={[styles.proSub, { color: sub }]} numberOfLines={1}>
            {role}
          </Text>
        ) : null}
      </View>
      {next ? <Text style={[styles.proSub, { color: sub }]}>{next}</Text> : null}
    </Pressable>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.sumRow}>
      <Text style={styles.sumLabel}>{label}</Text>
      <Text style={styles.sumValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

/** Month title with previous and next arrows, limited to the booking horizon. */
function MonthNav({
  month,
  today,
  lastDay,
  onChange,
  locale,
  labels,
}: {
  month: string;
  today: string;
  lastDay: string;
  onChange: (m: string) => void;
  locale: 'en' | 'ar';
  labels: { prev: string; next: string };
}) {
  const shift = (n: number) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const canPrev = month > today.slice(0, 7);
  const canNext = month < lastDay.slice(0, 7);
  const title = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T12:00:00Z`));
  return (
    <View style={styles.monthNav}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels.prev}
        disabled={!canPrev}
        onPress={() => onChange(shift(-1))}
        hitSlop={8}
        style={[TAP, { opacity: canPrev ? 1 : 0.3 }]}
      >
        <DirIcon Icon={ChevronLeft} size={18} />
      </Pressable>
      <Text style={styles.monthTitle} accessibilityRole="header" aria-level={2}>
        {title}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels.next}
        disabled={!canNext}
        onPress={() => onChange(shift(1))}
        hitSlop={8}
        style={[TAP, { opacity: canNext ? 1 : 0.3 }]}
      >
        <DirIcon Icon={ChevronRight} size={18} />
      </Pressable>
    </View>
  );
}

/** Seven-column month (Monday first) with 44 pt days; closed or out-of-range days are struck. */
function MonthGrid({
  month,
  selected,
  isOpen,
  onPick,
  weekdays,
  unavailable,
  dateLabel,
}: {
  month: string;
  selected: string;
  isOpen: (d: string) => boolean;
  onPick: (d: string) => void;
  weekdays: string[];
  unavailable: (d: string) => string;
  dateLabel: (d: string) => string;
}) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  return (
    <View style={styles.grid}>
      {weekdays.map((w) => (
        <View key={w} style={styles.cell}>
          <Text style={styles.weekday}>{w}</Text>
        </View>
      ))}
      {cells.map((d, i) => {
        if (!d) return <View key={`e${i}`} style={styles.cell} />;
        const open = isOpen(d);
        const on = d === selected;
        return (
          <View key={d} style={styles.cell}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={open ? dateLabel(d) : unavailable(d)}
              aria-pressed={on}
              aria-disabled={!open}
              disabled={!open}
              onPress={() => onPick(d)}
              style={[styles.day, on && styles.dayOn]}
            >
              <Text
                style={[
                  styles.dayText,
                  !open && styles.dayOff,
                  on && { color: colors.onAccent, fontWeight: '600' },
                ]}
              >
                {Number(d.slice(8))}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12 },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 10,
    minHeight: 44,
  },
  backText: { fontSize: 15, color: colors.textMuted, flex: 1 },
  head: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  title: { fontFamily: DISPLAY, fontSize: 26, lineHeight: 29, fontWeight: '500' },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  headPrice: { fontSize: 17, fontWeight: '600', color: colors.text, writingDirection: 'ltr' },
  section: { paddingHorizontal: 20, paddingTop: 20, gap: 10 },
  body: { fontSize: 14, color: colors.text },
  muted: { fontSize: 14, color: colors.textMuted },
  small: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  smallLine: { fontSize: 13 },
  strong: { fontSize: 14, fontWeight: '600', color: colors.text },
  price: {
    fontSize: 14,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  strongPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  link: { fontSize: 13, color: colors.accent, fontWeight: '600' },
  pro: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
    minHeight: 64,
  },
  proOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 15, fontWeight: '600', color: colors.textMuted },
  proName: { fontSize: 15, fontWeight: '600', color: colors.text },
  proSub: { fontSize: 13 },
  addon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    minHeight: 48,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  box: {
    width: 20,
    height: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  monthHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  monthTitle: { fontSize: 13, fontWeight: '600', letterSpacing: 0.78, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, padding: 2 },
  weekday: { fontSize: 11, color: colors.textMuted, textAlign: 'center', paddingVertical: 4 },
  day: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayText: { fontSize: 14, color: colors.text },
  dayOff: { color: colors.textMuted, textDecorationLine: 'line-through' },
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
  slotSkeleton: { width: '22.6%', height: 44 },
  slotText: { fontSize: 14, fontWeight: '500', fontVariant: ['tabular-nums'], color: colors.text },
  segment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    height: 44,
    overflow: 'hidden',
  },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  segText: { fontSize: 14, fontWeight: '600', color: colors.text },
  addLink: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44 },
  card: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 4,
  },
  notes: { minHeight: 72, textAlignVertical: 'top', paddingTop: 12 },
  policy: { padding: 14, backgroundColor: colors.surfaceWarm },
  policyText: { fontSize: 13, color: colors.warning, lineHeight: 20 },
  summary: { backgroundColor: colors.surfaceCool, padding: 16, gap: 8 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  sumLabel: { fontSize: 14, color: colors.info },
  sumValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  total: { fontSize: 16, fontWeight: '600', color: colors.text },
  vat: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
  footer: {
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    gap: 10,
  },
  doneLine: { fontSize: 14, color: colors.text, textAlign: 'center' },
});
