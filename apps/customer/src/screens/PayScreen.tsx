import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking } from 'react-native';
import { CardPayment } from '../components/CardPayment';
import { Banner, Body, Button, Screen, Title } from '../components/ui';
import { useApp } from '../context';
import { money } from '../format';
import { paymentReturnPath } from '../payment-link';
import { actionForLink } from '../state';

/** The phone app's own link scheme (provisional, app.config.js APP_SCHEME). */
const APP_SCHEME = process.env['EXPO_PUBLIC_APP_SCHEME'] ?? 'jays';

/**
 * The browser page a phone opens to pay by card (`/pay#…`, ADR-0040). It only takes the card:
 * the order or appointment is confirmed by Stripe's signed webhook, which the app then shows.
 */
export function PayScreen() {
  const { state, api, dispatch, tr } = useApp();
  const link = state.payLink;
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    api
      .paymentConfig()
      .then((c) => setKey(c.provider === 'stripe' ? c.publishableKey : null))
      .catch(() => setKey(null));
  }, [api]);

  if (!link) {
    return (
      <Screen>
        <Title>{tr('payment.title')}</Title>
        <Banner kind="error">{tr('payment.invalidLink')}</Banner>
      </Screen>
    );
  }
  const path = paymentReturnPath(link);
  const back = () => {
    if (link.fromApp) void Linking.openURL(`${APP_SCHEME}://${path.slice(1)}`);
    else {
      const action = actionForLink(path);
      if (action) dispatch(action);
    }
  };

  return (
    <Screen>
      <Title>{tr('payment.title')}</Title>
      <Body>
        {tr(link.kind === 'order' ? 'payment.forOrder' : 'payment.forBooking', {
          amount: money(link.amountFils, state.locale),
        })}
      </Body>
      {submitted ? (
        <>
          <Banner kind="info">{tr('payment.submitted')}</Banner>
          <Button
            label={tr(link.fromApp ? 'payment.backToApp' : 'payment.viewStatus')}
            onPress={back}
          />
        </>
      ) : key === undefined ? (
        <ActivityIndicator />
      ) : key ? (
        <CardPayment
          publishableKey={key}
          clientSecret={link.clientSecret}
          kind={link.kind}
          id={link.id}
          amountFils={link.amountFils}
          onSubmitted={() => setSubmitted(true)}
        />
      ) : (
        <Banner kind="error">{tr('payment.unavailable')}</Banner>
      )}
    </Screen>
  );
}
