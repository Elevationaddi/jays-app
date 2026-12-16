/**
 * The card payment page and its result (C-30, approved JOIE layout), shared by checkout and the
 * booking flow: a white page with the secure-payment line, what is being paid for, the amount in
 * 32 pt, then the payment controls, or the warm "waiting for the bank" box once submitted. The
 * order or appointment is only confirmed by the provider's signed webhook, so the result page is
 * shown from the server's final status, never assumed.
 */
import { colors } from '@jays/ui';
import { CircleAlert, CircleCheck, Lock } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import { money } from '../format';
import { Cta } from './joie';
import { Text } from './Text';
import { Banner } from './ui';

export function PayPage({
  forLabel,
  amountFils,
  windowLine,
  waiting,
  waitingLine,
  error,
  children,
}: {
  forLabel: string;
  amountFils: number;
  windowLine?: string | null;
  waiting: boolean;
  waitingLine: string;
  error?: string | null;
  children?: ReactNode;
}) {
  const { state, tr } = useApp();
  return (
    <View style={s.page}>
      <View style={s.secure}>
        <Lock size={14} color={colors.success} strokeWidth={1.5} />
        <Text style={s.secureText}>{tr('joie.pay.secure')}</Text>
      </View>
      <View style={{ marginTop: 24, gap: 4 }}>
        <Text style={s.muted}>{forLabel}</Text>
        <Text style={s.amount}>{money(amountFils, state.locale)}</Text>
      </View>
      {waiting ? (
        <View style={s.waiting} accessibilityLiveRegion="polite">
          <Text style={s.waitingText}>{tr('joie.pay.waiting')}</Text>
          <Text style={s.muted}>{waitingLine}</Text>
        </View>
      ) : (
        <View style={{ marginTop: 24, gap: 12 }}>
          {windowLine ? <Text style={s.muted}>{windowLine}</Text> : null}
          {children}
          {error ? <Banner kind="error">{error}</Banner> : null}
          <Text style={s.testNote}>{tr('joie.pay.testNote')}</Text>
        </View>
      )}
    </View>
  );
}

export function PayResult({
  ok,
  title,
  body,
  primary,
  secondary,
  children,
}: {
  ok: boolean;
  title: string;
  body: string;
  primary: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  children?: ReactNode;
}) {
  return (
    <View style={s.page}>
      <View style={s.done}>
        {ok ? (
          <CircleCheck size={40} color={colors.success} strokeWidth={1.5} />
        ) : (
          <CircleAlert size={40} color={colors.danger} strokeWidth={1.5} />
        )}
        <Text accessibilityRole="header" aria-level={1} style={s.doneTitle}>
          {title}
        </Text>
        <Text style={s.doneBody}>{body}</Text>
        {children}
        <Cta style={{ alignSelf: 'stretch', marginTop: 16 }} {...primary} />
        {secondary ? <Cta tone="outline" style={{ alignSelf: 'stretch' }} {...secondary} /> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceRaised, padding: 20, minHeight: 700 },
  secure: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  secureText: { fontSize: 13, color: colors.textMuted },
  muted: { color: colors.textMuted, fontSize: 14 },
  amount: { fontSize: 32, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  testNote: { fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18 },
  waiting: { marginTop: 24, padding: 14, backgroundColor: colors.surfaceWarm, gap: 4 },
  waitingText: { fontSize: 13, color: colors.warning, textAlign: 'center' },
  done: { alignItems: 'center', gap: 8, paddingTop: 60 },
  doneTitle: { fontSize: 28, fontWeight: '600', color: colors.text, marginTop: 8 },
  doneBody: { fontSize: 15, color: colors.textMuted, textAlign: 'center', lineHeight: 22 },
});
