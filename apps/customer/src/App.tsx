import { useFonts } from 'expo-font';
import { t } from '@jays/i18n';
import { colors } from '@jays/ui';
import { StatusBar } from 'expo-status-bar';
import { ApiClientError } from '@jays/api-client';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';
import { makeApi } from './api';
import { FONT_ASSETS } from './fonts';
import { AppContext } from './context';
import { deviceLocale } from './locale';
import { applyDocumentLocale, savedLocale, saveLocale } from './locale-store';
import { expoPushSource, type PushPermission, stopPush, syncPush } from './push';
import { AccountScreen } from './screens/AccountScreen';
import { SecurityScreen } from './screens/SecurityScreen';
import { AppointmentScreen, AppointmentsScreen } from './screens/AppointmentsScreen';
import { AuthScreen } from './screens/AuthScreen';
import { BookScreen } from './screens/BookScreen';
import { CartScreen } from './screens/CartScreen';
import { CheckoutScreen } from './screens/CheckoutScreen';
import { ModeHome } from './screens/ModeHome';
import {
  BrandsScreen,
  CategoriesScreen,
  SavedVenuesScreen,
  VenuesScreen,
} from './screens/MarketplaceScreens';
import { DocumentScreen } from './screens/DocumentScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { OrderScreen, OrdersScreen } from './screens/OrdersScreen';
import { LegalDocumentScreen, LegalScreen } from './screens/LegalScreens';
import { PrivacyScreen, UnsubscribeScreen } from './screens/PrivacyScreens';
import { PayScreen } from './screens/PayScreen';
import { ProductScreen } from './screens/ProductScreen';
import { ResetScreen } from './screens/ResetScreen';
import { SearchScreen } from './screens/SearchScreen';
import { ServiceSearchScreen } from './screens/ServiceSearchScreen';
import { StoreScreen } from './screens/StoreScreen';
import { NewTicketScreen, SupportScreen, TicketScreen } from './screens/SupportScreens';
import {
  NewShoppingScreen,
  ShoppingRequestScreen,
  ShoppingScreen,
} from './screens/ShoppingScreens';
import { VerifyScreen } from './screens/VerifyScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { WishlistScreen } from './screens/WishlistScreen';
import { loadRefreshToken, saveRefreshToken } from './secure-session';
import { DEMO_ENABLED, DEMO_PORTAL_URL, parseDemoFragment, redeemDemoCode } from './demo';
import { DemoSwitcher } from './components/DemoSwitcher';
import { AppStatus } from './components/AppStatus';
import { linkPathOf, parsePaymentFragment } from './payment-link';
import { actionForLink, initialState, reducer, unsubscribeTokenFrom } from './state';
import { useWebHistory } from './use-web-history';

/** The longest start-up waits for the saved session before showing screens signed out. */
const RESTORE_WAIT_MS = 6000;

export function App() {
  // Bundled fonts (ADR-0047). A load failure falls back to system fonts rather than blocking.
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [state, dispatch] = useReducer(
    reducer,
    savedLocale() ?? deviceLocale([Intl.DateTimeFormat().resolvedOptions().locale]),
    initialState,
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  // Development builds on the web expose the dispatcher so design screenshots can open any screen
  // directly (scripts/design-rebuild/capture-customer.mjs). Never in production bundles.
  if (__DEV__ && Platform.OS === 'web') {
    (globalThis as { __jaysDispatch?: typeof dispatch }).__jaysDispatch = dispatch;
  }
  const api = useMemo(
    () =>
      makeApi(
        () => stateRef.current.session?.tokens.accessToken,
        () => stateRef.current.locale,
      ),
    [],
  );

  // Restore a saved session once on start. A refresh token works only once, so nothing else refreshes concurrently.
  useEffect(() => {
    let cancelled = false;
    // Staging demo portal entry (ADR-0050): /demo-enter#code=… opens the demo customer with a
    // one-time code; #signout=1&next=register starts the registration journey signed out.
    const loc =
      Platform.OS === 'web' ? (globalThis as { location?: Location }).location : undefined;
    if (DEMO_ENABLED && loc?.pathname === '/demo-enter') {
      const entry = parseDemoFragment(loc.hash);
      // Take the code out of the address bar and the browser history.
      (globalThis as { history?: History }).history?.replaceState(null, '', '/');
      void (async () => {
        const previous = await loadRefreshToken();
        if (previous) await api.logout(previous).catch(() => undefined);
        await saveRefreshToken(null);
        dispatch({ type: 'sessionRestored' });
        if (!entry.code) {
          if (entry.next === 'register') dispatch({ type: 'navigate', route: '/auth' });
          return;
        }
        try {
          const demo = await redeemDemoCode(entry.code);
          await saveRefreshToken(demo.tokens.refreshToken);
          const user = await makeApi(
            () => demo.tokens.accessToken,
            () => stateRef.current.locale,
          ).me();
          if (!cancelled) dispatch({ type: 'signedIn', user, tokens: demo.tokens });
        } catch {
          loc.assign(`${DEMO_PORTAL_URL}/demo-portal?error=HANDOFF_INVALID`);
        }
      })();
      return () => {
        cancelled = true;
      };
    }
    // A slow network must not hold the screens back for long: after a few seconds they show
    // signed out, and the session still signs in when the refresh answers.
    const giveUp = setTimeout(() => dispatch({ type: 'sessionRestored' }), RESTORE_WAIT_MS);
    void (async () => {
      const refresh = await loadRefreshToken();
      if (!refresh) {
        clearTimeout(giveUp);
        dispatch({ type: 'sessionRestored' });
        return;
      }
      try {
        const tokens = await api.refresh(refresh);
        await saveRefreshToken(tokens.refreshToken);
        const authed = makeApi(
          () => tokens.accessToken,
          () => stateRef.current.locale,
        );
        const user = await authed.me();
        if (!cancelled) dispatch({ type: 'sessionRestored', user, tokens });
      } catch (error) {
        // Only forget the saved session when the API rejects it; offline starts keep it for next time.
        if (error instanceof ApiClientError && error.status === 401) await saveRefreshToken(null);
        dispatch({ type: 'sessionRestored' });
      } finally {
        clearTimeout(giveUp);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(giveUp);
    };
  }, [api]);

  // Links opened from outside: a marketing unsubscribe link (…/unsubscribe?token=…), the card
  // payment page a phone opens (/pay#…, ADR-0040), or an order or appointment (/orders/<id>).
  useEffect(() => {
    if (Platform.OS === 'web') {
      const loc = (globalThis as { location?: Location }).location;
      if (loc?.pathname === '/pay') {
        const link = parsePaymentFragment(loc.hash);
        // Take the client secret out of the address bar and the browser history.
        (globalThis as { history?: History }).history?.replaceState(null, '', '/pay');
        if (link) dispatch({ type: 'openPay', link });
        else dispatch({ type: 'navigate', route: '/pay' });
        return;
      }
    }
    const open = (url: string | null | undefined) => {
      if (!url) return;
      const token = unsubscribeTokenFrom(url);
      if (token) {
        dispatch({ type: 'openUnsubscribe', token });
        return;
      }
      const path = linkPathOf(url);
      const action = path ? actionForLink(path) : null;
      if (action) dispatch(action);
    };
    void Linking.getInitialURL()
      .then(open)
      .catch(() => undefined);
    // A link tapped while the native app is already open (the web app reloads instead).
    if (Platform.OS === 'web') return;
    const sub = Linking.addEventListener('url', (event) => open(event.url));
    return () => sub.remove();
  }, []);

  // After sign-in, move the guest cart into the account cart (quantities add, capped at stock).
  const signedInUser = state.session?.user.id;
  useEffect(() => {
    const token = stateRef.current.cartToken;
    if (!signedInUser || !token) return;
    api
      .mergeCart(token)
      .then((cart) => dispatch({ type: 'cart', cartToken: null, count: cart.itemCount }))
      .catch(() => dispatch({ type: 'cart', cartToken: null, count: 0 }));
  }, [api, signedInUser]);

  // Saved product ids for the hearts on product cards.
  useEffect(() => {
    if (!signedInUser) return;
    api
      .wishlist()
      .then((w) => dispatch({ type: 'wishlist', productIds: w.items.map((i) => i.productId) }))
      .catch(() => undefined);
  }, [api, signedInUser]);

  // Saved venue ids for the save buttons on venue pages.
  useEffect(() => {
    if (!signedInUser) return;
    api
      .savedVenues()
      .then((l) => dispatch({ type: 'savedVenues', businessIds: l.items.map((i) => i.businessId) }))
      .catch(() => undefined);
  }, [api, signedInUser]);

  // Push (ADR-0039): register silently after sign-in if the device already allows it, follow
  // token changes, and open a tapped notification's link. Permission is asked only from a button.
  const pushSource = useMemo(() => expoPushSource(), []);
  const pushToken = useRef<string | null>(null);
  const [pushPermission, setPushPermission] = useState<PushPermission | null>(null);
  const runPushSync = useCallback(
    async (ask: boolean) => {
      try {
        const r = await syncPush(api, pushSource, { ask });
        pushToken.current = r.token;
        setPushPermission(r.permission);
      } catch {
        // Offline or the API refused: try again on the next sign-in or token change.
      }
    },
    [api, pushSource],
  );
  useEffect(() => {
    if (!signedInUser) return;
    void runPushSync(false);
    const stopTokens = pushSource.onTokenChange(() => void runPushSync(false));
    return stopTokens;
  }, [signedInUser, pushSource, runPushSync]);
  useEffect(
    () =>
      pushSource.onOpen((link) => {
        const action = link ? actionForLink(link) : null;
        dispatch(action ?? { type: 'navigate', route: '/notifications' });
      }),
    [pushSource],
  );
  const enablePush = useCallback(() => runPushSync(true), [runPushSync]);

  const signOut = useCallback(async () => {
    await stopPush(api, pushToken.current);
    pushToken.current = null;
    const refresh = stateRef.current.session?.tokens.refreshToken;
    if (refresh) await api.logout(refresh).catch(() => undefined);
    await saveRefreshToken(null);
    dispatch({ type: 'signedOut' });
  }, [api]);

  // The language choice is kept: on this browser for a guest, and on the account when signed in,
  // so a reload, the next sign-in and notifications all use it (QA F-BUG-002).
  const sessionLocale = state.session?.user.locale;
  useEffect(() => {
    saveLocale(state.locale);
    applyDocumentLocale(state.locale);
    if (!sessionLocale || sessionLocale === state.locale) return;
    api
      .updateMe({ locale: state.locale })
      .then((user) => dispatch({ type: 'profile', user }))
      .catch(() => undefined);
  }, [api, state.locale, sessionLocale]);

  // Browser back and forward, reload and shareable addresses on the web. Declared after the
  // entry-link effects above, so those read /pay, /demo-enter and /unsubscribe first.
  useWebHistory(state, dispatch);

  const screen = (() => {
    switch (state.route) {
      case '/welcome':
        return <WelcomeScreen />;
      case '/auth':
        return <AuthScreen />;
      case '/auth/verify':
        return <VerifyScreen />;
      case '/auth/reset':
        return <ResetScreen />;
      case '/account':
        return <AccountScreen />;
      case '/account/security':
        return <SecurityScreen />;
      case '/shop/product':
        return <ProductScreen />;
      case '/shop/search':
        return <SearchScreen />;
      case '/services/search':
        return <ServiceSearchScreen />;
      case '/wishlist':
        return <WishlistScreen />;
      case '/shop/categories':
      case '/services/categories':
        return <CategoriesScreen />;
      case '/shop/brands':
        return <BrandsScreen />;
      case '/services/venues':
        return <VenuesScreen />;
      case '/saved-venues':
        return <SavedVenuesScreen />;
      case '/cart':
        return <CartScreen />;
      case '/checkout':
        return <CheckoutScreen />;
      case '/orders':
        return <OrdersScreen />;
      case '/orders/detail':
        return <OrderScreen />;
      case '/services/book':
        return <BookScreen />;
      case '/appointments':
        return <AppointmentsScreen />;
      case '/appointments/detail':
        return <AppointmentScreen />;
      case '/support':
        return <SupportScreen />;
      case '/support/new':
        return <NewTicketScreen />;
      case '/support/detail':
        return <TicketScreen />;
      case '/shopping':
        return <ShoppingScreen />;
      case '/shopping/new':
        return <NewShoppingScreen />;
      case '/shopping/detail':
        return <ShoppingRequestScreen />;
      case '/documents/detail':
        return <DocumentScreen />;
      case '/notifications':
        return <NotificationsScreen />;
      case '/privacy':
        return <PrivacyScreen />;
      case '/legal':
        return <LegalScreen />;
      case '/legal/detail':
        return <LegalDocumentScreen />;
      case '/unsubscribe':
        return <UnsubscribeScreen />;
      case '/pay':
        return <PayScreen />;
      case '/shop/store':
      case '/services/store':
        return <StoreScreen />;
      default:
        return <ModeHome />;
    }
  })();

  if (!fontsLoaded && !fontError) return null;

  return (
    <AppContext.Provider
      value={{
        state,
        dispatch,
        api,
        signOut,
        push: { permission: pushPermission, enable: enablePush },
      }}
    >
      <View style={{ flex: 1 }}>
        <AppStatus />
        <View style={{ flex: 1 }}>
          {state.restoringSession ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator
                color={colors.accent}
                accessibilityLabel={t(state.locale, 'common.loading')}
              />
            </View>
          ) : (
            screen
          )}
        </View>
      </View>
      <DemoSwitcher />
      <StatusBar style="dark" />
    </AppContext.Provider>
  );
}
