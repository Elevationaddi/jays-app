import type { ConsentRecord, Privacy, UnsubscribeResult } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { DISPLAY, Text } from '../components/Text';
import { Tabs } from '../components/Tabs';
import { Banner, Field, Screen } from '../components/ui';
import {
  BackRow,
  Cta,
  Eyebrow,
  ListRow,
  PageTitle,
  Skeleton,
  Toggle,
  Wordmark,
  TAP,
} from '../components/joie';
import { useApp } from '../context';
import { errorKey } from '../errors';

const CHANNELS = ['email', 'sms', 'push'] as const;
type Channel = (typeof CHANNELS)[number];

const day = (iso: string, locale: 'en' | 'ar') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  }).format(new Date(iso));

/** Saves the export as a file on the web and opens the share sheet on a phone. */
async function saveExport(json: string) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jays-my-data.json';
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  await Share.share({ message: json });
}

/**
 * /privacy: marketing consent per channel (D15), order and appointment update channels (D14),
 * consent history, data export and account deletion (ADR-0019). Every toggle saves straight away.
 */
export function PrivacyScreen() {
  const { state, api, dispatch, tr } = useApp();
  const L = state.locale;
  const [privacy, setPrivacy] = useState<Privacy | 'error' | null>(null);
  const [history, setHistory] = useState<ConsentRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(() => {
    Promise.all([api.privacy(), api.consentHistory({ limit: 20 })])
      .then(([p, h]) => {
        setPrivacy(p);
        setHistory(h.items);
      })
      .catch(() => setPrivacy('error'));
  }, [api]);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/privacy' });
      return;
    }
    load();
  }, [dispatch, load, state.session]);

  const run = (task: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    task()
      .then((n) => setNotice(n))
      .catch((e: unknown) => {
        const { key } = errorKey(e);
        setError(tr(key));
      })
      .finally(() => setBusy(false));
  };

  const toggle = (group: 'marketing' | 'notifications', c: Channel, value: boolean) =>
    run(async () => {
      const p = await api.updatePrivacy({ [group]: { [c]: value }, locale: L });
      setPrivacy(p);
      if (group === 'marketing') setHistory((await api.consentHistory({ limit: 20 })).items);
      return tr('privacy.saved');
    });

  const exportData = () =>
    run(async () => {
      const data = await api.exportMyData();
      await saveExport(JSON.stringify(data, null, 2));
      return tr('privacy.exportReady');
    });

  const requestDeletion = () =>
    run(async () => {
      const p = await api.requestAccountDeletion(password, reason.trim() || undefined);
      setPrivacy(p);
      setDeleting(false);
      setPassword('');
      setReason('');
      return null;
    });

  const keepAccount = () =>
    run(async () => {
      setPrivacy(await api.cancelAccountDeletion());
      return tr('privacy.deleteKept');
    });

  // C-26: consents as switches, consent history, your data, and the danger zone.
  return (
    <Screen bleed footer={<Tabs />}>
      <BackRow
        label={tr('account.title')}
        onPress={() => dispatch({ type: 'navigate', route: '/account' })}
      />
      <PageTitle>{tr('joie.privacy.title')}</PageTitle>
      {privacy === null ? (
        <View style={st.pad}>
          <Skeleton style={{ height: 200 }} />
        </View>
      ) : privacy === 'error' ? (
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : (
        <>
          {notice ? (
            <View style={st.pad}>
              <Banner kind="info">{notice}</Banner>
            </View>
          ) : null}
          {error ? (
            <View style={st.pad}>
              <Banner kind="error">{error}</Banner>
            </View>
          ) : null}

          <View style={st.section}>
            <Eyebrow>{tr('privacy.marketingTitle')}</Eyebrow>
            <Text style={st.meta}>{tr('privacy.marketingHint')}</Text>
            {CHANNELS.map((c) => (
              <Toggle
                key={c}
                label={tr(`privacy.channel.${c}`)}
                value={privacy.marketing[c]}
                onChange={(v) => !busy && toggle('marketing', c, v)}
              />
            ))}
          </View>

          <View style={st.section}>
            <Eyebrow>{tr('privacy.notifyTitle')}</Eyebrow>
            <Text style={st.meta}>{tr('privacy.notifyHint')}</Text>
            {CHANNELS.map((c) => (
              <Toggle
                key={c}
                label={tr(`privacy.channel.${c}`)}
                value={privacy.notifications[c]}
                onChange={(v) => !busy && toggle('notifications', c, v)}
              />
            ))}
          </View>

          <View style={st.section}>
            <Eyebrow>{tr('privacy.history')}</Eyebrow>
            {history.length === 0 ? (
              <Text style={st.meta}>{tr('privacy.historyEmpty')}</Text>
            ) : (
              history.map((r) => (
                <Text key={r.id} style={st.meta}>
                  {tr(`privacy.channel.${r.purpose.replace('marketing_', '') as Channel}`)} ·{' '}
                  {r.granted ? tr('privacy.granted') : tr('privacy.withdrawn')} ·{' '}
                  {tr(`privacy.source.${r.source}`)} · {day(r.createdAt, L)}
                </Text>
              ))
            )}
          </View>

          <View style={st.section}>
            <Eyebrow>{tr('joie.privacy.yourData')}</Eyebrow>
            <View style={st.dataRow}>
              <View style={{ flex: 1 }}>
                <Text style={st.rowTitle}>{tr('privacy.export')}</Text>
                <Text style={st.meta}>{tr('privacy.exportHint')}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={exportData}
                disabled={busy}
                hitSlop={8}
                style={TAP}
              >
                <Text style={st.link}>{tr('joie.privacy.request')}</Text>
              </Pressable>
            </View>
            <ListRow
              label={tr('legal.title')}
              onPress={() => dispatch({ type: 'navigate', route: '/legal' })}
            />
          </View>

          <View style={st.section}>
            <Eyebrow style={{ color: colors.danger }}>{tr('joie.privacy.danger')}</Eyebrow>
            <View style={st.danger}>
              <Text style={st.rowTitle}>{tr('privacy.deleteTitle')}</Text>
              {privacy.deletion ? (
                <>
                  <Text style={st.body}>
                    {tr('privacy.deleteScheduled', { date: day(privacy.deletion.scheduledFor, L) })}
                  </Text>
                  {privacy.deletion.postponedReason ? (
                    <Text style={st.meta}>
                      {tr('privacy.deletePostponed', {
                        reason: tr(`privacy.blocker.${privacy.deletion.postponedReason}`),
                      })}
                    </Text>
                  ) : null}
                  <Cta label={tr('privacy.deleteKeep')} busy={busy} onPress={keepAccount} />
                </>
              ) : (
                <>
                  <Text style={st.meta}>
                    {tr('privacy.deleteHint', { days: String(privacy.deletionGraceDays) })}
                  </Text>
                  {deleting ? (
                    <>
                      <Field
                        label={tr('privacy.deletePassword')}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry
                        autoComplete="current-password"
                      />
                      <Field
                        label={tr('privacy.deleteReason')}
                        value={reason}
                        onChangeText={setReason}
                        maxLength={1000}
                      />
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy || password.length === 0}
                        onPress={requestDeletion}
                        style={[st.dangerBtn, (busy || !password) && { opacity: 0.5 }]}
                      >
                        <Text style={st.dangerText}>{tr('privacy.deleteConfirm')}</Text>
                      </Pressable>
                      <Cta
                        tone="outline"
                        label={tr('common.cancel')}
                        onPress={() => setDeleting(false)}
                      />
                    </>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setDeleting(true)}
                      style={st.dangerBtn}
                    >
                      <Text style={st.dangerText}>{tr('privacy.deleteStart')}</Text>
                    </Pressable>
                  )}
                </>
              )}
            </View>
          </View>
        </>
      )}
    </Screen>
  );
}

/** /unsubscribe: one-click withdrawal from a marketing message, no sign-in needed. */
export function UnsubscribeScreen() {
  const { state, api, dispatch, tr } = useApp();
  const token = state.unsubscribeToken ?? '';
  const [check, setCheck] = useState<UnsubscribeResult | 'invalid' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .checkUnsubscribe(token)
      .then(setCheck)
      .catch(() => setCheck('invalid'));
  }, [api, token]);

  const confirm = () => {
    setBusy(true);
    setError(null);
    api
      .unsubscribe(token)
      .then(setCheck)
      .catch((e: unknown) => setError(tr(errorKey(e).key)))
      .finally(() => setBusy(false));
  };

  const channel = check && check !== 'invalid' ? tr(`unsubscribe.channel.${check.channel}`) : '';

  // C-29: wordmark, serif question, the channel, one button. No sign-in needed.
  return (
    <Screen bleed>
      <View style={st.unsub}>
        <Wordmark size={20} />
        <Text accessibilityRole="header" aria-level={1} style={st.unsubTitle}>
          {tr('unsubscribe.title')}
        </Text>
        {check === null ? (
          <Skeleton style={{ height: 80 }} />
        ) : check === 'invalid' ? (
          <Banner kind="error">{tr('unsubscribe.invalid')}</Banner>
        ) : check.done ? (
          <Banner kind="info">{tr('unsubscribe.done', { channel })}</Banner>
        ) : (
          <>
            <Text style={st.body}>{tr('unsubscribe.prompt', { channel })}</Text>
            {error ? <Banner kind="error">{error}</Banner> : null}
            <Cta label={tr('unsubscribe.confirm')} busy={busy} onPress={confirm} />
          </>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => dispatch({ type: 'navigate', route: '/welcome' })}
          style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center' }}
        >
          <Text style={st.link}>{tr('common.continue')}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12 },
  section: { paddingHorizontal: 20, paddingTop: 20, gap: 8 },
  meta: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  body: { fontSize: 14, color: colors.text, lineHeight: 20 },
  rowTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  link: { fontSize: 13, fontWeight: '600', color: colors.accent },
  dataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  danger: {
    padding: 16,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  dangerBtn: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerText: { fontSize: 14, fontWeight: '600', color: colors.danger },
  unsub: { paddingHorizontal: 20, paddingTop: 40, gap: 14 },
  unsubTitle: {
    fontFamily: DISPLAY,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '500',
    color: colors.text,
  },
});
