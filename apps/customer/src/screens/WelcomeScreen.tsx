import type { Emirate } from '@jays/contracts';
import type { Mode } from '@jays/domain';
import { colors, minTouchTarget, radius } from '@jays/ui';
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { MapPin } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { DISPLAY, Text } from '../components/Text';
import { Cta, ImageSlot, Sheet, Wordmark, TAP } from '../components/joie';
import { Banner, Button, Screen } from '../components/ui';
import { useApp } from '../context';
import { FALLBACK_EMIRATES, nearestEmirate } from '../location';

/**
 * /welcome (C-01, approved JOIE design): wordmark and language, editorial image, serif headline,
 * the emirate with a Change link that opens a bottom sheet (manual list always works, location is
 * optional), and the two mode buttons side by side.
 */
export function WelcomeScreen() {
  const { state, dispatch, api, tr } = useApp();
  const [emirates, setEmirates] = useState<Emirate[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [locationNote, setLocationNote] = useState<'denied' | 'unavailable' | 'matched' | null>(
    null,
  );
  const [locating, setLocating] = useState(false);

  const load = useCallback(() => {
    setOffline(false);
    api
      .emirates()
      .then((r) => setEmirates(r.items))
      .catch(() => {
        setOffline(true);
        setEmirates(FALLBACK_EMIRATES);
      });
  }, [api]);
  useEffect(load, [load]);

  async function useLocation() {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationNote('denied');
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      dispatch({
        type: 'setEmirate',
        emirate: nearestEmirate(position.coords.latitude, position.coords.longitude),
      });
      setLocationNote('matched');
    } catch {
      setLocationNote('unavailable');
    } finally {
      setLocating(false);
    }
  }

  const [sheet, setSheet] = useState(false);
  const emirate = (emirates ?? FALLBACK_EMIRATES).find((e) => e.code === state.emirate);

  return (
    <Screen bleed>
      <View style={styles.page}>
        <View style={styles.header}>
          <Wordmark />
          <Pressable
            accessibilityRole="button"
            accessibilityHint={tr('language.label')}
            onPress={() =>
              dispatch({ type: 'setLocale', locale: state.locale === 'ar' ? 'en' : 'ar' })
            }
            style={({ pressed }) => [styles.lang, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.langText}>{tr('language.switch')}</Text>
          </Pressable>
        </View>
        <ImageSlot aspect={350 / 300} style={{ marginTop: 22 }} />
        <Text accessibilityRole="header" aria-level={1} style={styles.title}>
          {tr('joie.welcome.title')}
        </Text>
        <Text style={styles.body}>{tr('joie.welcome.body')}</Text>
        <View style={styles.emirateRow}>
          <MapPin size={18} color={colors.accent} strokeWidth={1.5} />
          <Text style={styles.emirateText}>
            {emirate ? emirate.name[state.locale] : tr('welcome.emirate.choose')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityHint={tr('welcome.emirate.choose')}
            onPress={() => setSheet(true)}
            hitSlop={10}
            style={TAP}
          >
            <Text style={styles.change}>{tr('joie.welcome.change')}</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1, minHeight: 20 }} />
        <View style={styles.modes}>
          {(['shop', 'services'] as Mode[]).map((mode) => (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityHint={tr(
                mode === 'shop' ? 'mode.shop.description' : 'mode.services.description',
              )}
              onPress={() => dispatch({ type: 'chooseMode', mode })}
              style={({ pressed }) => [
                styles.mode,
                { backgroundColor: mode === 'shop' ? colors.accent : colors.ink },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={styles.modeText}>
                {tr(mode === 'shop' ? 'mode.shop' : 'mode.services')}
              </Text>
            </Pressable>
          ))}
        </View>
        {!state.session ? (
          <View style={styles.signIn}>
            <Text style={styles.signInText}>{tr('joie.welcome.haveAccount')}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'requireSignIn', returnTo: '/welcome' })}
              hitSlop={10}
              style={TAP}
            >
              <Text style={styles.signInLink}>{tr('common.signIn')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={tr('joie.welcome.chooseEmirate')}
        footer={<Cta label={tr('joie.welcome.done')} onPress={() => setSheet(false)} />}
      >
        {offline ? (
          <Banner
            kind="info"
            action={<Button variant="secondary" label={tr('common.retry')} onPress={load} />}
          >
            {tr('common.offline')}
          </Banner>
        ) : null}
        {locationNote ? (
          <Banner kind="info">
            {tr(
              locationNote === 'denied'
                ? 'welcome.location.denied'
                : locationNote === 'matched'
                  ? 'welcome.location.matched'
                  : 'welcome.location.unavailable',
            )}
          </Banner>
        ) : null}
        <View accessibilityRole="radiogroup" accessibilityLabel={tr('welcome.emirate.choose')}>
          {(emirates ?? []).map((e) => {
            const selected = state.emirate === e.code;
            return (
              <Pressable
                key={e.code}
                accessibilityRole="radio"
                aria-checked={selected}
                onPress={() => dispatch({ type: 'setEmirate', emirate: e.code })}
                style={styles.option}
              >
                <Text style={[styles.optionText, selected && { fontWeight: '600' }]}>
                  {e.name[state.locale]}
                </Text>
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Button
          variant="secondary"
          label={tr('welcome.location.use')}
          busy={locating}
          onPress={useLocation}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 720, paddingHorizontal: 20, paddingBottom: 28 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  lang: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.xs,
    paddingHorizontal: 10,
    minHeight: minTouchTarget - 12,
    justifyContent: 'center',
  },
  langText: { fontSize: 13, color: colors.text },
  title: {
    fontFamily: DISPLAY,
    fontSize: 34,
    lineHeight: 37,
    fontWeight: '500',
    color: colors.text,
    marginTop: 24,
  },
  body: { fontSize: 15, lineHeight: 22, color: colors.textMuted, marginTop: 10 },
  emirateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  emirateText: { fontSize: 14, color: colors.text },
  change: {
    fontSize: 14,
    color: colors.accent,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  modes: { flexDirection: 'row', gap: 12, marginTop: 20 },
  mode: {
    flex: 1,
    height: 56,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: { color: colors.onAccent, fontSize: 15, fontWeight: '600' },
  signIn: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 16 },
  signInText: { fontSize: 14, color: colors.textMuted },
  signInLink: { fontSize: 14, color: colors.accent, fontWeight: '600' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  optionText: { fontSize: 16, color: colors.text },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
});
