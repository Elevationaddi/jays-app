import type { Address, CreateOrderResponse, Emirate, QuoteView } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { ArrowLeft, CircleAlert, CircleCheck, CreditCard, Lock, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { CardPayment, useStripeKey } from '../components/CardPayment';
import { ChipRow, Cta, DirIcon, Eyebrow, Sheet, Skeleton } from '../components/joie';
import { Totals } from '../components/Totals';
import { Banner, Field, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey, promoReason } from '../errors';
import { money, newIdempotencyKey, timeOfDay } from '../format';

type Step =
  | { name: 'address' }
  | { name: 'payment'; quote: QuoteView }
  | { name: 'review'; quote: QuoteView }
  | { name: 'pay'; order: CreateOrderResponse }
  | { name: 'waiting'; orderId: string }
  | { name: 'done'; orderId: string; outcome: 'paid' | 'failed' | 'expired' };

/**
 * Checkout (C-08 and the C-30 card page, approved JOIE layouts): address, payment method, server-priced quote, order, then the payment provider's page. The order is
 * only marked paid when the provider's signed webhook arrives, so after paying this screen waits
 * for the order status instead of assuming success.
 */
export function CheckoutScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [emirates, setEmirates] = useState<Emirate[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ name: 'address' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    emirate: state.emirate ?? 'DXB',
    area: '',
    street: '',
    building: '',
  });
  // One key per quote: retrying "Place order" after a lost response returns the same order.
  const orderKey = useRef<{ quoteId: string; key: string } | null>(null);
  // A promotion code typed by the customer, and the one the current quote applies.
  const [promoText, setPromoText] = useState('');
  const [promo, setPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const stripeKey = useStripeKey();

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/checkout' });
      return;
    }
    Promise.all([api.addresses({ limit: 50 }), api.emirates()])
      .then(([a, e]) => {
        setAddresses(a.items);
        setEmirates(e.items);
        setAddressId((a.items.find((x) => x.isDefault) ?? a.items[0])?.id ?? null);
      })
      .catch((e) => setError(tr(errorKey(e).key)));
  }, [api, state.session]);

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

  const saveAddress = () =>
    run(async () => {
      const a = await api.createAddress({ ...form, emirate: form.emirate as Address['emirate'] });
      setAddresses((list) => [...(list ?? []), a]);
      setAddressId(a.id);
    });

  const review = () =>
    run(async () => {
      if (!addressId) return;
      setStep({
        name: 'payment',
        quote: await api.quote(addressId, undefined, promo ?? undefined),
      });
    });

  /** Re-quotes with a promotion code (or without, to remove it); the server checks the code. */
  const applyPromo = (quote: QuoteView, code: string | null) =>
    run(async () => {
      if (!addressId) return;
      setPromoError(null);
      const methods = Object.fromEntries(quote.groups.map((g) => [g.store.id, g.delivery.method]));
      try {
        const next = await api.quote(addressId, methods, code ?? undefined);
        setPromo(code);
        setStep({ name: 'review', quote: next });
      } catch (e) {
        const reason = promoReason(e);
        if (!reason) throw e;
        setPromoError(tr(`promo.reason.${reason}`));
      }
    });

  /** Re-quotes with another delivery method for one seller (ADR-0029). */
  const chooseMethod = (quote: QuoteView, storeId: string, method: 'standard' | 'express') =>
    run(async () => {
      if (!addressId) return;
      const methods = Object.fromEntries(quote.groups.map((g) => [g.store.id, g.delivery.method]));
      methods[storeId] = method;
      setStep({ name: 'review', quote: await api.quote(addressId, methods, promo ?? undefined) });
    });

  const place = (quote: QuoteView) =>
    run(async () => {
      if (orderKey.current?.quoteId !== quote.quoteId)
        orderKey.current = { quoteId: quote.quoteId, key: newIdempotencyKey('order') };
      const order = await api.createOrder(quote.quoteId, orderKey.current.key);
      setStep({ name: 'pay', order });
    });

  const pay = (order: CreateOrderResponse, outcome: 'success' | 'fail') =>
    run(async () => {
      if (!order.paymentIntentId || !order.paymentClientSecret) return;
      await api.mockConfirmPayment(order.paymentIntentId, order.paymentClientSecret, outcome);
      setStep({ name: 'waiting', orderId: order.orderId });
    });

  // Wait for the provider's webhook to settle the order (polls for up to about 30 seconds).
  useEffect(() => {
    if (step.name !== 'waiting') return;
    let cancelled = false;
    let tries = 0;
    const tick = async () => {
      tries += 1;
      try {
        const o = await api.order(step.orderId);
        if (cancelled) return;
        if (o.status === 'paid' || o.status === 'failed' || o.status === 'expired') {
          if (o.status === 'paid') dispatch({ type: 'cart', cartToken: null, count: 0 });
          setStep({ name: 'done', orderId: o.id, outcome: o.status });
          return;
        }
      } catch {
        // keep waiting; the order page shows the final state too
      }
      if (!cancelled && tries < 30) setTimeout(() => void tick(), 1000);
    };
    void tick();
    return () => {
      cancelled = true;
    };
  }, [api, dispatch, step]);

  const [addressSheet, setAddressSheet] = useState(false);
  const stepIndex = step.name === 'address' ? 0 : step.name === 'payment' ? 1 : 2;
  const quote = step.name === 'payment' || step.name === 'review' ? step.quote : null;
  const address = addresses?.find((a) => a.id === addressId) ?? null;
  const addressLine = (a: Address) =>
    [a.unit, a.building, a.street, a.area].filter(Boolean).join(', ');
  const emirateLabel = (code: string) =>
    emirates.find((e) => e.code === code)?.name[state.locale] ?? code;

  const goBack = () =>
    step.name === 'review' && quote
      ? setStep({ name: 'payment', quote })
      : step.name === 'payment'
        ? setStep({ name: 'address' })
        : dispatch({ type: 'navigate', route: '/cart' });

  const footer =
    step.name === 'address' || step.name === 'payment' || step.name === 'review' ? (
      <View style={styles.footer}>
        {quote ? (
          <View style={styles.sumRow}>
            <Text style={styles.total}>
              {tr('joie.cart.total')} <Text style={styles.vat}>{tr('joie.product.inclVat')}</Text>
            </Text>
            <Text style={styles.total}>{money(quote.totalFils, state.locale)}</Text>
          </View>
        ) : null}
        {step.name === 'address' ? (
          <Cta
            label={tr('joie.checkout.continue')}
            onPress={() => void review()}
            disabled={!addressId}
            busy={busy}
          />
        ) : step.name === 'payment' ? (
          <Cta
            label={tr('joie.checkout.continue')}
            onPress={() => setStep({ name: 'review', quote: step.quote })}
          />
        ) : (
          <Cta
            label={tr('joie.checkout.placeOrder', {
              price: money(step.quote.totalFils, state.locale),
            })}
            onPress={() => void place(step.quote)}
            busy={busy}
          />
        )}
      </View>
    ) : undefined;

  // C-30: the simulated card page, then the waiting and confirmation states.
  if (step.name === 'pay' || step.name === 'waiting' || step.name === 'done')
    return (
      <Screen bleed>
        <View style={styles.payPage}>
          {step.name === 'done' ? (
            <View style={styles.done}>
              {step.outcome === 'paid' ? (
                <CircleCheck size={40} color={colors.success} strokeWidth={1.5} />
              ) : (
                <CircleAlert size={40} color={colors.danger} strokeWidth={1.5} />
              )}
              <Text accessibilityRole="header" style={styles.doneTitle}>
                {step.outcome === 'paid'
                  ? tr('joie.checkout.orderPlaced')
                  : tr('joie.checkout.payFailed')}
              </Text>
              <Text style={styles.doneBody}>
                {tr(
                  step.outcome === 'paid'
                    ? 'checkout.paid'
                    : step.outcome === 'failed'
                      ? 'checkout.failed'
                      : 'checkout.expired',
                )}
              </Text>
              <Cta
                style={{ alignSelf: 'stretch', marginTop: 16 }}
                label={tr('joie.checkout.viewOrder')}
                onPress={() => dispatch({ type: 'openOrder', orderId: step.orderId })}
              />
              <Cta
                tone="outline"
                style={{ alignSelf: 'stretch' }}
                label={tr('joie.checkout.backHome')}
                onPress={() => dispatch({ type: 'navigate', route: '/shop' })}
              />
            </View>
          ) : (
            <>
              <View style={styles.secure}>
                <Lock size={14} color={colors.success} strokeWidth={1.5} />
                <Text style={styles.secureText}>{tr('joie.pay.secure')}</Text>
              </View>
              <View style={{ marginTop: 24, gap: 4 }}>
                <Text style={styles.muted}>
                  {tr('joie.pay.forOrder', { brand: tr('app.name') })}
                </Text>
                <Text style={styles.amount}>
                  {money(step.name === 'pay' ? step.order.totalFils : 0, state.locale)}
                </Text>
              </View>
              {step.name === 'pay' ? (
                <View style={{ marginTop: 24, gap: 12 }}>
                  <Text style={styles.muted}>
                    {tr('checkout.payWindow', {
                      time: timeOfDay(step.order.paymentExpiresAt, state.locale),
                    })}
                  </Text>
                  {stripeKey === undefined ? (
                    <Skeleton style={{ height: 48 }} />
                  ) : stripeKey && step.order.paymentClientSecret ? (
                    <CardPayment
                      publishableKey={stripeKey}
                      clientSecret={step.order.paymentClientSecret}
                      kind="order"
                      id={step.order.orderId}
                      amountFils={step.order.totalFils}
                      onSubmitted={() => setStep({ name: 'waiting', orderId: step.order.orderId })}
                    />
                  ) : (
                    <>
                      <Banner kind="info">{tr('checkout.simulatedNotice')}</Banner>
                      <Cta
                        label={tr('joie.pay.pay', {
                          amount: money(step.order.totalFils, state.locale),
                        })}
                        onPress={() => void pay(step.order, 'success')}
                        busy={busy}
                      />
                      <Cta
                        tone="outline"
                        label={tr('checkout.payFail')}
                        onPress={() => void pay(step.order, 'fail')}
                        disabled={busy}
                      />
                    </>
                  )}
                  {error ? <Banner kind="error">{error}</Banner> : null}
                  <Text style={styles.testNote}>{tr('joie.pay.testNote')}</Text>
                </View>
              ) : (
                <View style={styles.waiting} accessibilityLiveRegion="polite">
                  <Text style={styles.waitingText}>{tr('joie.pay.waiting')}</Text>
                  <Text style={styles.muted}>{tr('checkout.waiting')}</Text>
                </View>
              )}
            </>
          )}
        </View>
      </Screen>
    );

  const steps = [
    tr('joie.checkout.stepAddress'),
    tr('joie.checkout.stepPayment'),
    tr('joie.checkout.stepReview'),
  ];

  return (
    <Screen bleed footer={footer}>
      {/* C-08: back to the basket, title, a three-part step bar, then the step. */}
      <Pressable accessibilityRole="button" onPress={goBack} style={styles.backRow}>
        <DirIcon Icon={ArrowLeft} size={22} />
        <Text style={styles.backText}>
          {step.name === 'address' ? tr('joie.cart.title') : tr('common.back')}
        </Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>
        {tr('joie.checkout.title')}
      </Text>
      <View
        style={styles.bars}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 1, max: 3, now: stepIndex + 1, text: steps[stepIndex] }}
      >
        {steps.map((label, i) => (
          <View
            key={label}
            style={[
              styles.bar,
              { backgroundColor: i <= stepIndex ? colors.accent : colors.border },
            ]}
          />
        ))}
      </View>
      <View style={styles.barLabels}>
        {steps.map((label, i) => (
          <Text
            key={label}
            style={[styles.barLabel, i === stepIndex && { color: colors.text, fontWeight: '600' }]}
          >
            {label}
          </Text>
        ))}
      </View>
      {error ? (
        <View style={styles.pad}>
          <Banner kind="error">{error}</Banner>
        </View>
      ) : null}

      {step.name === 'address' ? (
        addresses === null ? (
          <View style={styles.pad}>
            <Skeleton style={{ height: 80 }} />
          </View>
        ) : (
          <View style={styles.section}>
            <Eyebrow>{tr('joie.checkout.stepAddress')}</Eyebrow>
            <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
              {addresses.map((a) => (
                <RadioCard
                  key={a.id}
                  selected={a.id === addressId}
                  onPress={() => setAddressId(a.id)}
                  title={a.label || addressLine(a)}
                  lines={[a.label ? addressLine(a) : null, emirateLabel(a.emirate)]}
                />
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setAddressSheet(true)}
              style={styles.addLink}
            >
              <Plus size={16} color={colors.accent} strokeWidth={1.5} />
              <Text style={styles.link}>{tr('joie.checkout.addAddress')}</Text>
            </Pressable>
          </View>
        )
      ) : null}

      {step.name === 'payment' ? (
        <View style={styles.section}>
          <Eyebrow>{tr('joie.checkout.stepPayment')}</Eyebrow>
          <RadioCard
            selected
            onPress={() => undefined}
            icon={<CreditCard size={22} color={colors.text} strokeWidth={1.5} />}
            title={tr('joie.checkout.card')}
            lines={[tr('joie.checkout.cardLine')]}
          />
          <RadioCard
            disabled
            selected={false}
            onPress={() => undefined}
            title={tr('joie.checkout.wallets')}
            lines={[tr('joie.checkout.walletsOff')]}
          />
          <Text style={[styles.muted, { lineHeight: 20 }]}>{tr('joie.checkout.cardNote')}</Text>
        </View>
      ) : null}

      {step.name === 'review' ? (
        <View style={styles.section}>
          <Eyebrow>{tr('joie.checkout.stepReview')}</Eyebrow>
          <Text style={styles.muted}>
            {tr('checkout.expires', { time: timeOfDay(step.quote.expiresAt, state.locale) })}
          </Text>
          {step.quote.groups.map((g) => (
            <View key={g.store.id} style={styles.card}>
              <Text style={styles.strong}>{g.store.name[state.locale]}</Text>
              {g.lines.map((l) => (
                <View key={l.variantId} style={styles.row}>
                  <Text style={[styles.muted, { flex: 1 }]}>
                    {l.qty} × {l.title[state.locale]} · {l.variantName[state.locale]}
                  </Text>
                  <Text style={styles.value}>{money(l.lineTotalFils, state.locale)}</Text>
                </View>
              ))}
              {(g.deliveryOptions.length > 1 ? g.deliveryOptions : [g.delivery]).map((o) => {
                const on = o.method === g.delivery.method;
                return (
                  <Pressable
                    key={o.method}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    disabled={busy || g.deliveryOptions.length < 2}
                    onPress={() => {
                      if (!on) void chooseMethod(step.quote, g.store.id, o.method);
                    }}
                    style={styles.method}
                  >
                    <Radio on={on} />
                    <Text style={[styles.muted, { flex: 1 }, on && { color: colors.text }]}>
                      {tr(`delivery.method.${o.method}`)} ·{' '}
                      {tr('orders.deliveryWindow', { min: o.minDays, max: o.maxDays })}
                    </Text>
                    <Text style={styles.value}>
                      {o.feeFils ? money(o.feeFils, state.locale) : tr('money.free')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
          {address ? (
            <View style={styles.row}>
              <Text style={[styles.muted, { flex: 1 }]}>{tr('joie.checkout.deliverTo')}</Text>
              <Text style={[styles.value, { textAlign: 'right', flexShrink: 1 }]}>
                {addressLine(address)}
              </Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={[styles.muted, { flex: 1 }]}>{tr('joie.checkout.payWith')}</Text>
            <Text style={styles.value}>{tr('joie.checkout.card')}</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.strong}>{tr('promo.title')}</Text>
            {step.quote.groups.some((g) => g.promoCode) ? (
              <>
                {step.quote.groups
                  .filter((g) => g.promoCode)
                  .map((g) => (
                    <Text key={g.store.id} style={styles.muted}>
                      {tr('promo.applied', {
                        code: g.promoCode ?? '',
                        store: g.store.name[state.locale],
                      })}
                    </Text>
                  ))}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setPromoText('');
                    void applyPromo(step.quote, null);
                  }}
                  disabled={busy}
                >
                  <Text style={styles.link}>{tr('promo.remove')}</Text>
                </Pressable>
              </>
            ) : (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}>
                  <Field
                    label={tr('promo.code')}
                    value={promoText}
                    onChangeText={(v) => setPromoText(v.toUpperCase())}
                    autoCapitalize="characters"
                    maxLength={24}
                    ltr
                  />
                </View>
                <Cta
                  tone="outline"
                  label={tr('promo.apply')}
                  onPress={() => void applyPromo(step.quote, promoText.trim() || null)}
                  disabled={busy || !promoText.trim()}
                />
              </View>
            )}
            {promoError ? <Banner kind="error">{promoError}</Banner> : null}
          </View>
          <Totals t={step.quote} />
        </View>
      ) : null}

      <Sheet
        open={addressSheet}
        onClose={() => setAddressSheet(false)}
        title={tr('joie.checkout.newAddress')}
        footer={
          <Cta
            label={tr('checkout.saveAddress')}
            onPress={() => void saveAddress().then(() => setAddressSheet(false))}
            disabled={!form.area || !form.street || !form.building}
            busy={busy}
          />
        }
      >
        <ChipRow
          wrap
          label={tr('welcome.emirate.choose')}
          value={form.emirate}
          onChange={(emirate) => setForm({ ...form, emirate })}
          items={emirates.map((e) => ({ key: e.code as string, label: e.name[state.locale] }))}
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

function Radio({ on }: { on: boolean }) {
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 9,
        borderWidth: on ? 5 : 1,
        borderColor: on ? colors.accent : colors.borderStrong,
      }}
    />
  );
}

/** A selectable card with a radio, as the design's address and payment choices. */
function RadioCard({
  selected,
  onPress,
  title,
  lines,
  icon,
  disabled,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  lines: (string | null)[];
  icon?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.radioCard,
        selected && styles.radioCardOn,
        disabled && { backgroundColor: colors.surfaceSunken },
      ]}
    >
      <Radio on={selected} />
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.strong, disabled && { color: colors.textTertiary }]}>{title}</Text>
        {lines.filter(Boolean).map((l) => (
          <Text key={l} style={[styles.muted, disabled && { color: colors.textTertiary }]}>
            {l}
          </Text>
        ))}
      </View>
    </Pressable>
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
  backText: { fontSize: 15, color: colors.textMuted },
  title: {
    paddingHorizontal: 20,
    paddingTop: 8,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    color: colors.text,
  },
  bars: { flexDirection: 'row', gap: 4, marginHorizontal: 20, marginTop: 18 },
  bar: { flex: 1, height: 2 },
  barLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginTop: 6,
  },
  barLabel: { fontSize: 12, color: colors.textMuted },
  section: { paddingHorizontal: 20, paddingTop: 22, gap: 12 },
  radioCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
  },
  radioCardOn: { borderWidth: 2, borderColor: colors.accent },
  addLink: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44 },
  link: { fontSize: 14, color: colors.accent, fontWeight: '600' },
  card: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },
  method: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 36 },
  row: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  strong: { color: colors.text, fontSize: 14, fontWeight: '600' },
  value: { color: colors.text, fontSize: 14, fontVariant: ['tabular-nums'] },
  muted: { color: colors.textMuted, fontSize: 14 },
  footer: {
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 8,
  },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  total: { fontSize: 16, fontWeight: '600', color: colors.text },
  vat: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
  payPage: { flex: 1, backgroundColor: colors.surfaceRaised, padding: 20, minHeight: 700 },
  secure: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  secureText: { fontSize: 13, color: colors.textMuted },
  amount: { fontSize: 32, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  testNote: { fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18 },
  waiting: { marginTop: 24, padding: 14, backgroundColor: colors.surfaceWarm, gap: 4 },
  waitingText: { fontSize: 13, color: colors.warning, textAlign: 'center' },
  done: { alignItems: 'center', gap: 8, paddingTop: 60 },
  doneTitle: { fontSize: 28, fontWeight: '600', color: colors.text, marginTop: 8 },
  doneBody: { fontSize: 15, color: colors.textMuted, textAlign: 'center', lineHeight: 22 },
});
