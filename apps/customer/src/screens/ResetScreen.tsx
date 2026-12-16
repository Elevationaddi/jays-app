import type { Challenge } from '@jays/contracts';
import { useState } from 'react';
import { colors } from '@jays/ui';
import { StyleSheet, View } from 'react-native';
import { BackArrow, CodeBoxes, Cta } from '../components/joie';
import { Text } from '../components/Text';
import { Banner, Field, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { saveRefreshToken } from '../secure-session';

/** /auth/reset: request a code, then set a new password (ends other sessions). */
export function ResetScreen() {
  const { dispatch, api, tr } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof errorKey> | null>(null);

  async function run(step: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await step();
    } catch (e) {
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  // C-15: back, title, intro, the account field and Send code; then the code and a new password.
  return (
    <Screen bleed>
      <BackArrow onPress={() => dispatch({ type: 'navigate', route: '/auth' })} />
      <View style={st.body}>
        <Text accessibilityRole="header" aria-level={1} style={st.title}>
          {tr('auth.reset.title')}
        </Text>
        {error ? <Banner kind="error">{tr(error.key, { seconds: error.seconds })}</Banner> : null}
        {!challenge ? (
          <>
            <Text style={st.muted}>{tr('joie.auth.resetIntro')}</Text>
            <Field
              label={tr('auth.identifier')}
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              ltr
            />
            <Cta
              label={tr('auth.reset.send')}
              busy={busy}
              disabled={!identifier}
              onPress={() =>
                void run(async () => setChallenge(await api.requestPasswordReset(identifier)))
              }
            />
          </>
        ) : (
          <>
            <Text style={st.muted}>
              {challenge.delivery === 'assisted'
                ? tr('auth.assisted.reset')
                : tr('auth.verify.sentTo', { destination: `\u2066${challenge.destination}\u2069` })}
            </Text>
            <CodeBoxes value={code} onChange={setCode} label={tr('auth.code')} />
            <Field
              label={tr('auth.newPassword')}
              hint={tr('auth.password.hint')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
            />
            <Cta
              label={tr('auth.reset.submit')}
              busy={busy}
              disabled={code.length !== 6 || password.length < 10}
              onPress={() =>
                void run(async () => {
                  const session = await api.resetPassword(challenge.challengeId, code, password);
                  await saveRefreshToken(session.tokens.refreshToken);
                  dispatch({ type: 'signedIn', user: session.user, tokens: session.tokens });
                })
              }
            />
          </>
        )}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '600', color: colors.text },
  muted: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
});
