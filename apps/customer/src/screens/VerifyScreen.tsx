import { useEffect, useState } from 'react';
import { colors } from '@jays/ui';
import { Pressable, StyleSheet, View } from 'react-native';
import { BackArrow, CodeBoxes, Cta, TAP } from '../components/joie';
import { Text } from '../components/Text';
import { Banner, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { saveRefreshToken } from '../secure-session';

/** /auth/verify: enter the 6-digit code; resend after the cooldown. */
export function VerifyScreen() {
  const { state, dispatch, api, tr } = useApp();
  const challenge = state.auth.challenge;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof errorKey> | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!challenge) return null;
  const wait = Math.max(0, Math.ceil((Date.parse(challenge.resendAvailableAt) - now) / 1000));

  async function submit() {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      const session = await api.verify(challenge.challengeId, code);
      await saveRefreshToken(session.tokens.refreshToken);
      dispatch({ type: 'signedIn', user: session.user, tokens: session.tokens });
    } catch (e) {
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!challenge) return;
    try {
      dispatch({ type: 'challenge', challenge: await api.resend(challenge.challengeId) });
    } catch (e) {
      setError(errorKey(e));
    }
  }

  // C-14: back, title, where the code went, six boxes, expiry and resend, Continue.
  const expires = Math.max(0, Math.ceil((Date.parse(challenge.expiresAt) - now) / 1000));
  return (
    <Screen bleed>
      <BackArrow onPress={() => dispatch({ type: 'navigate', route: '/auth' })} />
      <View style={st.body}>
        <Text accessibilityRole="header" aria-level={1} style={st.title}>
          {tr('auth.verify.title')}
        </Text>
        {challenge.delivery === 'assisted' ? (
          <Banner kind="info">{tr('auth.assisted.verify')}</Banner>
        ) : (
          <Text style={st.muted}>
            {tr('auth.verify.sentTo', { destination: `\u2066${challenge.destination}\u2069` })}
          </Text>
        )}
        {error ? <Banner kind="error">{tr(error.key, { seconds: error.seconds })}</Banner> : null}
        <CodeBoxes value={code} onChange={setCode} label={tr('auth.code')} />
        <View style={st.row}>
          <Text style={st.small}>
            {expires > 0
              ? `${Math.floor(expires / 60)}:${String(expires % 60).padStart(2, '0')}`
              : ''}
          </Text>
          {challenge.delivery === 'assisted' ? null : (
            <Pressable
              accessibilityRole="button"
              disabled={wait > 0}
              onPress={() => void resend()}
              hitSlop={8}
              style={TAP}
            >
              <Text style={[st.link, wait > 0 && { color: colors.textMuted }]}>
                {wait > 0
                  ? tr('auth.verify.resendIn', { seconds: wait })
                  : tr('auth.verify.resend')}
              </Text>
            </Pressable>
          )}
        </View>
        <Cta
          label={tr('common.continue')}
          onPress={() => void submit()}
          busy={busy}
          disabled={code.length !== 6}
        />
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '600', color: colors.text },
  muted: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  small: { fontSize: 12, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  link: { fontSize: 12, fontWeight: '600', color: colors.accent },
});
