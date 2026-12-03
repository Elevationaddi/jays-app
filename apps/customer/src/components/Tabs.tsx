import { colors, touchTarget, typeScale } from '@jays/ui';
import { CalendarDays, House, Package, ShoppingBag, User } from 'lucide-react-native';
import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import { Text } from './Text';

type Icon = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * Bottom tabs (JOIE design, ADR-0047): the mode's home, cart and orders (shop) or appointments
 * (services), account. 56 pt items, lucide icons at 1.5 stroke, 11 pt labels.
 */
export function Tabs() {
  const { state, dispatch, tr } = useApp();
  const home = state.mode === 'services' ? '/services' : '/shop';
  const tab = (
    route: '/shop' | '/services' | '/account' | '/cart' | '/orders' | '/appointments',
    label: string,
    Icon: Icon,
    badge?: number,
  ) => {
    const selected =
      state.route === route ||
      state.route.startsWith(`${route}/`) ||
      (route === '/cart' && state.route === '/checkout');
    const color = selected ? colors.accent : colors.textMuted;
    return (
      <Pressable
        key={route}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={badge ? `${label} (${badge})` : label}
        onPress={() => dispatch({ type: 'navigate', route })}
        style={({ pressed }) => [styles.tab, pressed && { opacity: 0.85 }]}
      >
        <View>
          <Icon size={24} color={color} strokeWidth={1.5} />
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.label, { color }]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="tablist" style={styles.bar}>
      {tab(home, tr('tab.home'), House)}
      {state.mode !== 'services'
        ? tab('/cart', tr('cart.title'), ShoppingBag, state.cartCount || undefined)
        : tab('/appointments', tr('tab.appointments'), CalendarDays)}
      {state.mode !== 'services' ? tab('/orders', tr('myOrders.title'), Package) : null}
      {tab('/account', tr('tab.account'), User)}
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
    paddingTop: 6,
    paddingBottom: 6,
  },
  tab: {
    flex: 1,
    minHeight: touchTarget.tabBarItem,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: { fontSize: typeScale.tab.size, fontWeight: '500' },
  badge: {
    position: 'absolute',
    top: -4,
    end: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.onAccent, fontSize: 10, fontWeight: '600', lineHeight: 12 },
});
