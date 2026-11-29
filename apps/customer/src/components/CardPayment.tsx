import { colors, radius, spacing } from '@jays/ui';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import { money } from '../format';
import { type PaymentKind, paymentPageUrl, paymentReturnPath } from '../payment-link';
import { loadStripeJs, type StripeElements, type StripeInstance } from '../stripe-web';
import { Banner, Body, Button } from './ui';

/** Where phones open the card page: the customer web build (EXPO_PUBLIC_WEB_URL). */
const WEB_URL = process.env['EXPO_PUBLIC_WEB_URL'] ?? '';

interface Props {
  publishableKey: string;
  clientSecret: string;
  kind: PaymentKind;
  id: string;
  amountFils: number;
  /** Called once the provider has accepted the card; the screen then waits for the webhook. */
  onSubmitted: () => void;
}

/**
 * Stripe card entry in test mode (ADR-0040). On the web it shows Stripe's Payment Element inline;
 * card details are typed into Stripe's iframe and never reach JAYS. On phones it opens the same
 * page in the browser. Either way the order or appointment is only confirmed when Stripe's signed
 * webhook arrives, so the screen waits for that instead of trusting the browser.
 */
export function CardPayment(props: Props) {
  return Platform.OS === 'web' ? <WebCardForm {...props} /> : <BrowserCardPayment {...props} />;
}

function WebCardForm({ publishableKey, clientSecret, kind, id, amountFils, onSubmitted }: Props) {
  const { state, tr } = useApp();
  // On the web, React Native Web renders View as a div; Stripe mounts its iframe inside it.
  const host = useRef<unknown>(null);
  const stripe = useRef<{ instance: StripeInstance; elements: StripeElements } | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;
    loadStripeJs()
      .then((factory) => {
        if (cancelled || !host.current) return;
        const instance = factory(publishableKey, { locale: state.locale });
        const elements = instance.elements({
          clientSecret,
          appearance: {
            theme: 'stripe',
            variables: { colorPrimary: colors.accent, borderRadius: `${radius.md}px` },
          },
        });
        const element = elements.create('payment', { layout: 'tabs' });
        element.mount(host.current as HTMLElement);
        element.on('ready', () => setReady(true));
        destroy = () => element.destroy();
        stripe.current = { instance, elements };
      })
      .catch(() => setError(tr('payment.cardLoadFailed')));
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [publishableKey, clientSecret, state.locale, tr]);

  const submit = async () => {
    if (!stripe.current) return;
    setBusy(true);
    setError(null);
    try {
      const origin = (globalThis as { location?: Location }).location?.origin ?? '';
      const { error: failure } = await stripe.current.instance.confirmPayment({
        elements: stripe.current.elements,
        redirect: 'if_required',
        confirmParams: { return_url: `${origin}${paymentReturnPath({ kind, id })}` },
      });
      if (failure) {
        // Card and validation messages come from Stripe, already in the person's language.
        setError(
          failure.type === 'card_error' || failure.type === 'validation_error'
            ? (failure.message ?? tr('payment.declined'))
            : tr('payment.declined'),
        );
        return;
      }
      onSubmitted();
    } catch {
      setError(tr('payment.declined'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.box}>
      <Banner kind="info">{tr('payment.testMode')}</Banner>
      <View
        ref={host as never}
        style={styles.element}
        accessibilityLabel={tr('payment.cardFields')}
      />
      {error ? <Banner kind="error">{error}</Banner> : null}
      <Button
        label={tr('checkout.pay', { amount: money(amountFils, state.locale) })}
        onPress={() => void submit()}
        busy={busy}
        disabled={!ready}
      />
    </View>
  );
}

function BrowserCardPayment({ clientSecret, kind, id, amountFils, onSubmitted }: Props) {
  const { state, tr } = useApp();
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Coming back from the browser: check the payment status straight away.
  useEffect(() => {
    if (!opened) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') onSubmitted();
    });
    return () => sub.remove();
  }, [opened, onSubmitted]);

  const open = async () => {
    setError(null);
    if (!WEB_URL) {
      setError(tr('payment.cardLoadFailed'));
      return;
    }
    const url = paymentPageUrl(WEB_URL, {
      clientSecret,
      kind,
      id,
      amountFils,
      locale: state.locale,
      fromApp: true,
    });
    try {
      await Linking.openURL(url);
      setOpened(true);
    } catch {
      setError(tr('payment.cardLoadFailed'));
    }
  };

  return (
    <View style={styles.box}>
      <Banner kind="info">{tr('payment.testMode')}</Banner>
      <Body muted>{tr('payment.browserHint')}</Body>
      {error ? <Banner kind="error">{error}</Banner> : null}
      <Button
        label={tr('payment.openCardPage', { amount: money(amountFils, state.locale) })}
        onPress={() => void open()}
      />
      {opened ? (
        <Button variant="ghost" label={tr('payment.checkStatus')} onPress={onSubmitted} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing[2] },
  element: {
    minHeight: 120,
    padding: spacing[1],
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
  },
});

/** The publishable key when Stripe is the provider; null for the local mock; undefined while loading. */
export function useStripeKey(): string | null | undefined {
  const { api } = useApp();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    api
      .paymentConfig()
      .then((c) => !cancelled && setKey(c.provider === 'stripe' ? c.publishableKey : null))
      .catch(() => !cancelled && setKey(null));
    return () => {
      cancelled = true;
    };
  }, [api]);
  return key;
}
