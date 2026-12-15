import { colors, typeScale } from '@jays/ui';
import { CalendarDays, House, Search, UserRound } from 'lucide-react-native';
import type { Route } from '../state';
import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import { Text } from './Text';

type Icon = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * Bottom tabs (approved JOIE design): Home, Search, Orders & bookings, Account. The basket lives in
 * the home header. Orders & bookings opens orders in shop mode and appointments in services mode.
 * 56 pt items, lucide icons at 1.5 stroke, 11 pt labels, rosewood when selected.
 */
export function Tabs() {
  const { state, dispatch, tr } = useApp();
  const services = state.mode === 'services';
  const home = services ? '/services' : '/shop';
  const search = services ? '/services/search' : '/shop/search';
  const activity = services ? '/appointments' : '/orders';
  const r = state.route;
  const tab = (route: Route, label: string, Icon: Icon, selected: boolean) => {
    const color = selected ? colors.accent : colors.textMuted;
    return (
      <Pressable
        key={label}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
        onPress={() => dispatch({ type: 'navigate', route })}
        style={({ pressed }) => [styles.tab, pressed && { opacity: 0.85 }]}
      >
        <Icon size={24} color={color} strokeWidth={1.5} />
        <Text style={[styles.label, { color }]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="tablist" style={styles.bar}>
      {tab(home, tr('tab.home'), House, r === '/shop' || r === '/services')}
      {tab(search, tr('joie.tab.search'), Search, r === '/shop/search' || r === '/services/search')}
      {tab(
        activity,
        tr('joie.tab.ordersBookings'),
        CalendarDays,
        r.startsWith('/orders') || r.startsWith('/appointments'),
      )}
      {tab(
        '/account',
        tr('tab.account'),
        UserRound,
        ['/account', '/wishlist', '/support', '/notifications'].includes(r),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 8,
    paddingTop: 10,
    paddingBottom: 12,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: { fontSize: typeScale.tab.size, fontWeight: '500' },
});
