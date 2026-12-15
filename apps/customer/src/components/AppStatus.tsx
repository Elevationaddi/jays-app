import { colors, radius, touchTarget } from '@jays/ui';
import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import {
  applyUpdate,
  isOnline,
  onConnectivityChange,
  onUpdateReady,
  updateReady,
} from '../web-runtime';
import { Text } from './Text';

/**
 * App-wide status strip: "you are offline" while the device has no connection, and "a new version
 * is ready" with a reload button when the web app has downloaded an update. Screens keep their own
 * error and retry states for failed requests. The strip sits above the screen, in the layout,
 * so it never covers the header or the language switch.
 */
export function AppStatus() {
  const { tr, rtl } = useApp();
  const [online, setOnline] = useState(isOnline);
  const [update, setUpdate] = useState(updateReady);
  useEffect(() => onConnectivityChange(() => setOnline(isOnline())), []);
  useEffect(() => onUpdateReady(() => setUpdate(true)), []);
  if (online && !update) return null;
  return (
    <SafeAreaView style={[styles.wrap, { direction: rtl ? 'rtl' : 'ltr' }]}>
      {!online ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.offline}>
          <Text style={styles.text}>{tr('common.offline')}</Text>
        </View>
      ) : null}
      {update ? (
        <View accessibilityRole="alert" style={styles.update}>
          <Text style={[styles.text, { flex: 1 }]}>{tr('app.updateReady')}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={applyUpdate}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.buttonText}>{tr('app.updateReload')}</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.ink, gap: 4 },
  offline: {
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  update: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  text: { color: colors.textOnDark, fontSize: 14, lineHeight: 20 },
  button: {
    minHeight: touchTarget.button,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  buttonText: { color: colors.ink, fontWeight: '600', fontSize: 14 },
});
