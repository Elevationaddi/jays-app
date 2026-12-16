import {
  colors,
  gutter,
  minTouchTarget,
  radius,
  space,
  toneColors,
  toneOf,
  touchTarget,
  typeScale,
  typography,
} from '@jays/ui';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  type TextInputProps,
  View,
} from 'react-native';
import { DISPLAY, Text, TextInput } from './Text';
import { IS_STAGING } from '../api';
import { useApp } from '../context';

export function Screen({
  children,
  footer,
  bleed,
}: {
  children: ReactNode;
  footer?: ReactNode;
  /** Edge-to-edge content (JOIE home and detail screens set their own gutters). */
  bleed?: boolean;
}) {
  const { rtl, tr } = useApp();
  return (
    // The screen is the page's main landmark for screen readers (QA accessibility pass).
    <SafeAreaView role="main" style={[styles.screen, { direction: rtl ? 'rtl' : 'ltr' }]}>
      {IS_STAGING ? (
        <Text accessibilityRole="text" style={styles.stagingNotice}>
          {tr('staging.notice')}
        </Text>
      ) : null}
      <ScrollView
        contentContainerStyle={bleed ? styles.bleed : styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {footer}
    </SafeAreaView>
  );
}

/** Screen title; `display` sets it in the serif display face (welcome and editorial titles). */
export function Title({ children, display }: { children: ReactNode; display?: boolean }) {
  return (
    <Text
      accessibilityRole="header"
      aria-level={1}
      style={[styles.title, display && styles.displayTitle]}
    >
      {children}
    </Text>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted ? styles.muted : null]}>{children}</Text>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      aria-disabled={Boolean(disabled || busy)}
      aria-busy={Boolean(busy)}
      accessibilityHint={accessibilityHint}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'ghost' && styles.buttonGhost,
        (disabled || busy) && styles.buttonDisabled,
        pressed && { opacity: 0.85 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'primary' ? colors.onAccent : colors.accent} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            variant === 'secondary' && { color: colors.text },
            variant === 'ghost' && { color: colors.accent },
            (disabled || busy) && { color: colors.disabledText },
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  ltr,
  style,
  ...input
}: TextInputProps & { label: string; hint?: string; ltr?: boolean }) {
  const { rtl } = useApp();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={colors.textTertiary}
        style={[
          styles.input,
          {
            textAlign: ltr || !rtl ? 'left' : 'right',
            writingDirection: ltr ? 'ltr' : rtl ? 'rtl' : 'ltr',
          },
          style,
        ]}
        {...input}
      />
      {hint ? <Text style={[styles.body, styles.muted, { fontSize: 14 }]}>{hint}</Text> : null}
    </View>
  );
}

export function Banner({
  kind,
  children,
  action,
}: {
  kind: 'error' | 'info';
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, kind === 'error' ? styles.bannerError : styles.bannerInfo]}
    >
      <Text
        style={[
          styles.body,
          { fontSize: 14, color: kind === 'error' ? colors.danger : colors.warning },
        ]}
      >
        {children}
      </Text>
      {action}
    </View>
  );
}

/** A status pill. The colour follows the status tone; the label always says the status in words. */
export function StatusBadge({ status, label }: { status: string; label: string }) {
  const { fg, bg } = toneColors[toneOf(status)];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Checkbox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={value}
      onPress={() => onChange(!value)}
      style={styles.check}
    >
      <View style={[styles.box, value && styles.boxOn]}>
        {value ? <Text style={{ color: colors.onAccent, fontWeight: '600' }}>✓</Text> : null}
      </View>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  stagingNotice: {
    backgroundColor: colors.surfaceWarm,
    color: colors.warning,
    fontSize: 12,
    fontWeight: '500',
    paddingHorizontal: gutter.phone,
    paddingVertical: 6,
    textAlign: 'center',
  },
  content: {
    paddingHorizontal: gutter.phone,
    paddingTop: space[4],
    paddingBottom: space[7],
    gap: space[4],
  },
  bleed: { paddingBottom: space[6] },
  title: {
    color: colors.text,
    fontSize: typeScale.title.size,
    lineHeight: typeScale.title.size * typeScale.title.lineHeight,
    fontWeight: '600',
  },
  displayTitle: {
    fontFamily: DISPLAY,
    fontSize: 34,
    lineHeight: 37,
    fontWeight: '500',
  },
  body: {
    color: colors.text,
    fontSize: typography.minBodySize,
    lineHeight: typeScale.body.size * typeScale.body.lineHeight,
  },
  muted: { color: colors.textMuted },
  button: {
    minHeight: touchTarget.button,
    borderRadius: radius.xs,
    backgroundColor: colors.accent,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[5],
  },
  buttonSecondary: { backgroundColor: colors.surfaceRaised, borderColor: colors.ink },
  buttonGhost: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 0 },
  buttonDisabled: { backgroundColor: colors.disabledBg, borderColor: colors.disabledBg },
  buttonText: { color: colors.onAccent, fontSize: typeScale.button.size, fontWeight: '600' },
  // JOIE status tag (C-17 to C-20): square, 2 pt radius, 12/600.
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 12, fontWeight: '600' },
  field: { gap: 6 },
  label: { color: colors.text, fontSize: 14, fontWeight: '500' },
  input: {
    minHeight: touchTarget.button,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 14,
    fontSize: typography.minBodySize,
    color: colors.text,
  },
  banner: { borderRadius: radius.xs, paddingHorizontal: 16, paddingVertical: 14, gap: space[2] },
  bannerError: { backgroundColor: colors.dangerBg },
  bannerInfo: { backgroundColor: colors.surfaceWarm },
  check: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: minTouchTarget },
  box: {
    width: 20,
    height: 20,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  boxOn: { backgroundColor: colors.ink },
});
