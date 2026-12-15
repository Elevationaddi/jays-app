import { DEMO_PERSONA_LABELS, DEMO_SWITCH_PERSONAS } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { DEMO_ENABLED, DEMO_PORTAL_URL } from '../demo';
import { Text } from './Text';

/**
 * Staging-only switcher (ADR-0050), web build only. Every link goes through the protected demo
 * portal, which checks the operator's portal sign-in before opening another demo account.
 */
export function DemoSwitcher() {
  const [open, setOpen] = useState(false);
  if (!DEMO_ENABLED || !DEMO_PORTAL_URL || Platform.OS !== 'web') return null;
  const go = (path: string) => {
    (globalThis as { location?: Location }).location?.assign(`${DEMO_PORTAL_URL}${path}`);
  };
  const links: [string, string][] = [
    ['Return to Demo Portal', '/demo-portal'],
    ...DEMO_SWITCH_PERSONAS.map((p): [string, string] => [
      `Switch to ${DEMO_PERSONA_LABELS[p]}`,
      `/demo-portal/go/${p}`,
    ]),
  ];
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {open ? (
        <View style={styles.menu} accessibilityRole="menu">
          <Text style={styles.note}>Staging demo · fictional data</Text>
          {links.map(([label, path]) => (
            <Pressable
              key={path}
              accessibilityRole="link"
              onPress={() => go(path)}
              style={({ pressed }) => [styles.item, pressed && styles.hover]}
            >
              <Text style={styles.itemText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Demo accounts"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={styles.pill}
      >
        <Text style={styles.pillText}>{open ? 'Close' : 'Demo'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    right: 12,
    bottom: 76,
    alignItems: 'flex-end',
    zIndex: 1000,
  },
  pill: {
    backgroundColor: colors.surfaceDark,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#2D120D',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  pillText: { color: colors.textOnDark, fontWeight: '600', fontSize: 14 },
  menu: {
    backgroundColor: colors.surfaceDark,
    borderRadius: radius.md,
    padding: 6,
    marginBottom: 8,
    minWidth: 230,
  },
  note: { color: colors.surfaceCool, fontSize: 12, paddingHorizontal: 12, paddingVertical: 6 },
  item: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8 },
  hover: { backgroundColor: 'rgba(251,249,244,0.12)' },
  itemText: { color: colors.textOnDark, fontSize: 14 },
});
