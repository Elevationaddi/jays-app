import { ApiClientError } from '@jays/api-client';
import { colors } from '@jays/ui';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BackArrow, Cta, UnderlineTabs, Wordmark, TAP } from '../components/joie';
import { Text } from '../components/Text';
import { Banner, Checkbox, Field, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { saveRefreshToken } from '../secure-session';

/** /auth: sign in or create an account with email or mobile number. */
export function AuthScreen() {
  const { state, dispatch, api, tr } = useApp();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [channel, setChannel] = useState<'email' | 'phone'>('email');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState({ email: false, sms: false, push: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof errorKey> | null>(null);
  // Two-step sign-in (ADR-0046): the code field appears once the API asks for it.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [show, setShow] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signin') {
        const result = await api.login(contact, password, needsCode ? code.trim() : undefined);
        if (result.status === 'verification_required')
          dispatch({ type: 'challenge', challenge: result.challenge });
        else {
          await saveRefreshToken(result.tokens.refreshToken);
          dispatch({ type: 'signedIn', user: result.user, tokens: result.tokens });
        }
      } else {
        const challenge = await api.register({
          ...(channel === 'email' ? { email: contact } : { phone: contact }),
          password,
          locale: state.locale,
          acceptTerms: terms as true,
          marketing,
        });
        dispatch({ type: 'challenge', challenge });
      }
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'TWO_FACTOR_REQUIRED') setNeedsCode(true);
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  // C-13 (approved JOIE layout): back arrow, wordmark, Sign in / Register tabs, the fields with
  // a Show toggle on the password, the main button and a note on when sign-in is asked for.
  return (
    <Screen bleed>
      <BackArrow onPress={() => dispatch({ type: 'navigate', route: state.auth.returnTo })} />
      <View style={st.body}>
        <Wordmark size={24} />
        <UnderlineTabs
          style={{ paddingHorizontal: 0 }}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
          items={[
            { key: 'signin', label: tr('joie.auth.signInTab') },
            { key: 'register', label: tr('joie.auth.registerTab') },
          ]}
        />
        <Text accessibilityRole="header" aria-level={1} style={st.srOnly}>
          {tr(mode === 'signin' ? 'auth.signIn.title' : 'auth.register.title')}
        </Text>
        {error ? <Banner kind="error">{tr(error.key, { seconds: error.seconds })}</Banner> : null}
        <Field
          label={
            mode === 'signin'
              ? tr('auth.identifier')
              : channel === 'email'
                ? tr('auth.email')
                : tr('auth.phone')
          }
          hint={mode === 'register' && channel === 'phone' ? tr('auth.phone.hint') : undefined}
          value={contact}
          onChangeText={setContact}
          autoCapitalize="none"
          autoComplete={channel === 'phone' && mode === 'register' ? 'tel' : 'username'}
          keyboardType={channel === 'phone' && mode === 'register' ? 'phone-pad' : 'email-address'}
          ltr
        />
        {mode === 'register' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setChannel(channel === 'email' ? 'phone' : 'email')}
            style={st.linkHit}
          >
            <Text style={st.link}>
              {channel === 'email' ? tr('auth.usePhone') : tr('auth.useEmail')}
            </Text>
          </Pressable>
        ) : null}
        <View>
          <Field
            label={tr('auth.password')}
            hint={mode === 'register' ? tr('auth.password.hint') : undefined}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            style={{ paddingEnd: 64 }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setShow(!show)}
            hitSlop={8}
            style={[TAP, st.show]}
          >
            <Text style={st.showText}>{show ? tr('joie.auth.hide') : tr('joie.auth.show')}</Text>
          </Pressable>
        </View>
        {mode === 'signin' && needsCode ? (
          <Field
            label={tr('auth.twoFactor.code')}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
            ltr
          />
        ) : null}
        {mode === 'signin' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => dispatch({ type: 'navigate', route: '/auth/reset' })}
            style={st.linkHit}
          >
            <Text style={st.link}>{tr('auth.forgot')}</Text>
          </Pressable>
        ) : (
          <View style={{ gap: 4 }}>
            <Checkbox label={tr('auth.terms')} value={terms} onChange={setTerms} />
            <Text style={st.note}>{tr('auth.marketing')}</Text>
            {(['email', 'sms', 'push'] as const).map((c) => (
              <Checkbox
                key={c}
                label={tr(`auth.marketing.${c}`)}
                value={marketing[c]}
                onChange={(v) => setMarketing({ ...marketing, [c]: v })}
              />
            ))}
          </View>
        )}
        <Cta
          label={tr(mode === 'signin' ? 'joie.auth.signInTab' : 'auth.register.title')}
          onPress={() => void submit()}
          busy={busy}
          disabled={!contact || !password || (mode === 'register' && !terms)}
        />
        <Text style={st.note}>{tr('joie.auth.privacyNote')}</Text>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  linkHit: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { fontSize: 13, fontWeight: '600', color: colors.accent },
  show: { position: 'absolute', end: 14, top: 38 },
  showText: { fontSize: 13, fontWeight: '600', color: colors.text },
  note: { fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18 },
});
