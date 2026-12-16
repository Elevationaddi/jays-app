import { colors, radius } from '@jays/ui';
import {
  Bell,
  CalendarDays,
  FileText,
  Heart,
  Languages,
  LifeBuoy,
  Package,
  Shield,
  ShieldCheck,
  Store,
  ShoppingBag,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Cta, ListRow, TAP } from '../components/joie';
import { Tabs } from '../components/Tabs';
import { DISPLAY, Text } from '../components/Text';
import { Screen } from '../components/ui';
import { useApp } from '../context';
import { FALLBACK_EMIRATES } from '../location';
import { useShopperSwitches } from './ShoppingScreens';

/**
 * /account (C-16, approved JOIE layout): profile card with initials, order and appointment
 * counters, the settings list and sign out. Shared by both modes; personal data needs sign-in.
 * Saved cards are not listed: payments are simulated and no card is stored (ADR-0041).
 */
export function AccountScreen() {
  const { state, api, dispatch, tr, signOut } = useApp();
  const user = state.session?.user;
  const switches = useShopperSwitches();
  const [unread, setUnread] = useState(0);
  const [counts, setCounts] = useState<{ orders: string; bookings: string } | null>(null);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api
      .notifications({ limit: 1 })
      .then((p) => !cancelled && setUnread(p.unread))
      .catch(() => !cancelled && setUnread(0));
    Promise.all([api.orders({ limit: 50 }), api.bookings({ scope: 'upcoming', limit: 50 })])
      .then(([o, b]) => {
        if (cancelled) return;
        setCounts({
          orders: `${o.items.length}${o.nextCursor ? '+' : ''}`,
          bookings: `${b.items.length}${b.nextCursor ? '+' : ''}`,
        });
      })
      .catch(() => !cancelled && setCounts(null));
    return () => {
      cancelled = true;
    };
  }, [api, user]);
  const emirate = FALLBACK_EMIRATES.find((e) => e.code === (user?.emirate ?? state.emirate));
  const name = user ? (user.displayName ?? user.email ?? user.phone ?? '') : '';
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

  return (
    <Screen bleed footer={<Tabs />}>
      <Text accessibilityRole="header" aria-level={1} style={styles.title}>
        {tr('account.title')}
      </Text>
      {user ? (
        <>
          <View style={styles.profile}>
            <View style={styles.avatar}>
              <Text style={styles.initials}>{initials || '·'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.contact}>
                {[user.email, user.phone].filter(Boolean).join(' · ')}
                {emirate ? ` · ${emirate.name[state.locale]}` : ''}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'navigate', route: '/account/security' })}
              hitSlop={10}
              style={TAP}
            >
              <Text style={styles.edit}>{tr('joie.account.edit')}</Text>
            </Pressable>
          </View>
          <View style={styles.tiles}>
            <Pressable
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'navigate', route: '/orders' })}
              style={[styles.tile, { backgroundColor: colors.surfaceWarm }]}
            >
              <Text style={styles.tileNum}>{counts?.orders ?? '–'}</Text>
              <Text style={[styles.tileLabel, { color: colors.warning }]}>
                {tr('joie.account.orders')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'navigate', route: '/appointments' })}
              style={[styles.tile, { backgroundColor: colors.surfaceCool }]}
            >
              <Text style={styles.tileNum}>{counts?.bookings ?? '–'}</Text>
              <Text style={[styles.tileLabel, { color: colors.info }]}>
                {tr('joie.account.upcoming')}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={styles.guest}>
          <Text style={styles.contact}>{tr('account.signInPrompt')}</Text>
          <Cta
            label={tr('common.signIn')}
            onPress={() => dispatch({ type: 'requireSignIn', returnTo: '/account' })}
          />
        </View>
      )}
      <View style={styles.list}>
        {user ? (
          <>
            <ListRow
              icon={Package}
              label={tr('joie.account.orders')}
              onPress={() => dispatch({ type: 'navigate', route: '/orders' })}
            />
            <ListRow
              icon={CalendarDays}
              label={tr('joie.account.appointments')}
              onPress={() => dispatch({ type: 'navigate', route: '/appointments' })}
            />
            <ListRow
              icon={Heart}
              label={tr('joie.account.wishlist')}
              value={state.wishlist?.length ? String(state.wishlist.length) : undefined}
              onPress={() => dispatch({ type: 'navigate', route: '/wishlist' })}
            />
            <ListRow
              icon={Store}
              label={tr('joie.account.savedVenues')}
              value={state.savedVenues?.length ? String(state.savedVenues.length) : undefined}
              onPress={() => dispatch({ type: 'navigate', route: '/saved-venues' })}
            />
            <ListRow
              icon={Bell}
              label={tr('joie.account.notifications')}
              badge={unread}
              onPress={() => dispatch({ type: 'navigate', route: '/notifications' })}
            />
            {switches?.shopper ? (
              <ListRow
                icon={ShoppingBag}
                label={tr('ps.title')}
                onPress={() => dispatch({ type: 'navigate', route: '/shopping' })}
              />
            ) : null}
            <ListRow
              icon={LifeBuoy}
              label={tr('joie.account.support')}
              onPress={() => dispatch({ type: 'navigate', route: '/support' })}
            />
          </>
        ) : null}
        <ListRow
          icon={Languages}
          label={tr('joie.account.language')}
          value={tr('joie.account.languageValue')}
          onPress={() =>
            dispatch({ type: 'setLocale', locale: state.locale === 'ar' ? 'en' : 'ar' })
          }
        />
        {user ? (
          <>
            <ListRow
              icon={ShieldCheck}
              label={tr('joie.account.security')}
              onPress={() => dispatch({ type: 'navigate', route: '/account/security' })}
            />
            <ListRow
              icon={Shield}
              label={tr('joie.account.privacy')}
              onPress={() => dispatch({ type: 'navigate', route: '/privacy' })}
            />
          </>
        ) : null}
        <ListRow
          icon={FileText}
          label={tr('joie.account.legal')}
          onPress={() => dispatch({ type: 'navigate', route: '/legal' })}
        />
      </View>
      {user ? (
        <Cta tone="outline" style={styles.signOut} label={tr('common.signOut')} onPress={signOut} />
      ) : null}
      <Text style={styles.foot}>{tr('account.business')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    paddingHorizontal: 20,
    paddingTop: 16,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    color: colors.text,
  },
  profile: {
    marginHorizontal: 20,
    marginTop: 16,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    padding: 16,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontFamily: DISPLAY, fontSize: 22, fontWeight: '600', color: colors.surfaceWarm },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  contact: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  edit: { fontSize: 13, fontWeight: '600', color: colors.accent },
  tiles: { flexDirection: 'row', gap: 12, marginHorizontal: 20, marginTop: 20 },
  tile: { flex: 1, padding: 16, gap: 2 },
  tileNum: { fontSize: 24, fontWeight: '600', color: colors.text },
  tileLabel: { fontSize: 13 },
  guest: { marginHorizontal: 20, marginTop: 16, gap: 12 },
  list: {
    marginHorizontal: 20,
    marginTop: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  signOut: { marginHorizontal: 20, marginTop: 24 },
  foot: {
    marginTop: 12,
    marginHorizontal: 20,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
