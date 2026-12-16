import type { UserSession } from '@jays/contracts';
import type { MutableNotificationType } from '@jays/domain';
import { MUTABLE_NOTIFICATION_TYPES } from '@jays/domain';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { cardStyles as s } from '../components/Picker';
import { Tabs } from '../components/Tabs';
import { Banner, Body, Button, Checkbox, Field, Screen, Title } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';

/**
 * /account/security (C-35, ADR-0043): change my password (my other devices are signed out), see
 * and sign out my devices, and mute optional in-app notifications. Orders, bookings, refunds,
 * support and security notices always arrive and cannot be muted.
 */
export function SecurityScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [sessions, setSessions] = useState<UserSession[] | null>(null);
  const [muted, setMuted] = useState<MutableNotificationType[] | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof errorKey> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, prefs] = await Promise.all([api.mySessions(), api.notificationPreferences()]);
    setSessions(list.items);
    setMuted(prefs.muted);
  }, [api]);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/account/security' });
      return;
    }
    load().catch((e) => setError(errorKey(e)));
  }, [dispatch, load, state.session]);

  async function run(step: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await step());
    } catch (e) {
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  const when = (iso: string) =>
    new Intl.DateTimeFormat(state.locale === 'ar' ? 'ar-AE' : 'en-AE', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Dubai',
    }).format(new Date(iso));

  return (
    <Screen footer={<Tabs />}>
      <View style={{ alignItems: 'flex-start' }}>
        <Button
          variant="ghost"
          label={`${state.locale === 'ar' ? '→' : '←'} ${tr('account.title')}`}
          onPress={() => dispatch({ type: 'navigate', route: '/account' })}
        />
      </View>
      <Title>{tr('account.security')}</Title>
      {error ? <Banner kind="error">{tr(error.key, { seconds: error.seconds })}</Banner> : null}
      {notice ? <Banner kind="info">{notice}</Banner> : null}

      <Text style={s.text} accessibilityRole="header" aria-level={2}>
        {tr('account.password')}
      </Text>
      <Field
        label={tr('account.currentPassword')}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
        ltr
      />
      <Field
        label={tr('auth.newPassword')}
        hint={tr('account.passwordHint')}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
        ltr
      />
      <View style={{ alignItems: 'flex-start' }}>
        <Button
          label={tr('account.changePassword')}
          busy={busy}
          disabled={!current || next.length < 10}
          onPress={() =>
            run(async () => {
              const r = await api.changePassword({ currentPassword: current, newPassword: next });
              setCurrent('');
              setNext('');
              await load();
              return tr('account.passwordChanged', { n: r.signedOutOtherSessions });
            })
          }
        />
      </View>

      <Text style={s.text} accessibilityRole="header" aria-level={2}>
        {tr('account.devices')}
      </Text>
      <Body muted>{tr('account.devicesHint')}</Body>
      {(sessions ?? []).map((d) => (
        <View key={d.id} style={s.card}>
          <Text style={s.text}>
            {d.current ? tr('account.thisDevice') : tr('account.otherDevice')}
          </Text>
          <Body muted>{tr('account.lastUsed', { when: when(d.lastUsedAt) })}</Body>
          {!d.current ? (
            <View style={{ alignItems: 'flex-start' }}>
              <Button
                variant="secondary"
                label={tr('account.signOutDevice')}
                busy={busy}
                onPress={() =>
                  run(async () => {
                    await api.revokeMySession(d.id);
                    await load();
                    return tr('account.deviceSignedOut');
                  })
                }
              />
            </View>
          ) : null}
        </View>
      ))}

      <Text style={s.text} accessibilityRole="header" aria-level={2}>
        {tr('account.notifications')}
      </Text>
      <Body muted>{tr('account.notificationsHint')}</Body>
      {muted
        ? MUTABLE_NOTIFICATION_TYPES.map((t) => (
            <Checkbox
              key={t}
              label={tr(`account.notify.${t}`)}
              value={!muted.includes(t)}
              onChange={(on) =>
                run(async () => {
                  const nextMuted = on ? muted.filter((m) => m !== t) : [...muted, t];
                  const saved = await api.saveNotificationPreferences({ muted: nextMuted });
                  setMuted(saved.muted);
                  return tr('account.notificationsSaved');
                })
              }
            />
          ))
        : null}
    </Screen>
  );
}
