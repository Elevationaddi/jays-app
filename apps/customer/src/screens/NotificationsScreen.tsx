import { colors } from '@jays/ui';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { BackRow, EmptyState, PageTitle, SkeletonList, Toggle } from '../components/joie';
import { Text } from '../components/Text';
import { Tabs } from '../components/Tabs';
import { Banner, Screen } from '../components/ui';
import { useApp } from '../context';
import { actionForLink } from '../state';

type Page = Awaited<ReturnType<ReturnType<typeof useApp>['api']['notifications']>>;

/** /notifications: in-app messages, newest first. Opening the list marks them read. */
export function NotificationsScreen() {
  const { state, api, dispatch, tr, push } = useApp();
  const [page, setPage] = useState<Page | 'error' | null>(null);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/notifications' });
      return;
    }
    let cancelled = false;
    api
      .notifications({ limit: 50 })
      .then(async (p) => {
        if (cancelled) return;
        setPage(p);
        // Unread items keep their highlight on this visit; the server records them as read.
        if (p.unread > 0) await api.markNotificationsRead().catch(() => undefined);
      })
      .catch(() => {
        if (!cancelled) setPage('error');
      });
    return () => {
      cancelled = true;
    };
  }, [api, dispatch, state.session]);

  const when = (iso: string) =>
    new Intl.DateTimeFormat(state.locale === 'ar' ? 'ar-AE' : 'en-AE', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Dubai',
    }).format(new Date(iso));

  const markAll = () => {
    if (typeof page !== 'object' || !page) return;
    const now = new Date().toISOString();
    void api.markNotificationsRead().catch(() => undefined);
    setPage({
      ...page,
      unread: 0,
      items: page.items.map((n) => ({ ...n, readAt: n.readAt ?? now })),
    });
  };

  // C-25: title with "Mark all read", the device switch, then the messages with unread dots.
  return (
    <Screen bleed footer={<Tabs />}>
      <BackRow
        label={tr('account.title')}
        onPress={() => dispatch({ type: 'navigate', route: '/account' })}
      />
      <PageTitle
        end={
          typeof page === 'object' && page && page.items.some((n) => !n.readAt) ? (
            <Pressable accessibilityRole="button" onPress={markAll} hitSlop={8}>
              <Text style={st.link}>{tr('joie.inbox.markAll')}</Text>
            </Pressable>
          ) : undefined
        }
      >
        {tr('inbox.title')}
      </PageTitle>
      {push.permission ? (
        <View style={st.push} accessibilityRole="summary">
          {push.permission === 'unsupported' ? (
            <Text style={st.pushTitle}>{tr('push.title')}</Text>
          ) : (
            <Toggle
              label={tr('push.title')}
              value={push.permission === 'granted'}
              onChange={() =>
                push.permission === 'undetermined'
                  ? void push.enable()
                  : void Linking.openSettings().catch(() => undefined)
              }
            />
          )}
          <Text style={st.meta}>{tr(`push.status.${push.permission}`)}</Text>
        </View>
      ) : null}
      {page === null ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : page === 'error' ? (
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : page.items.length === 0 ? (
        <EmptyState title={tr('joie.orders.emptyTitle')} body={tr('inbox.empty')} />
      ) : (
        <View style={st.list}>
          {page.items.map((n) => {
            const open = n.link ? actionForLink(n.link) : null;
            const unread = !n.readAt;
            return (
              <Pressable
                key={n.id}
                accessibilityRole={open ? 'button' : 'text'}
                accessibilityHint={open ? tr('inbox.open') : undefined}
                disabled={!open}
                onPress={() => open && dispatch(open)}
                style={({ pressed }) => [st.item, pressed && { opacity: 0.85 }]}
              >
                <View
                  style={[st.dot, { backgroundColor: unread ? colors.accent : 'transparent' }]}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[st.title, unread && { fontWeight: '600' }]}>{n.title}</Text>
                  <Text style={st.body}>{n.body}</Text>
                  <Text style={st.small}>{when(n.createdAt)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12 },
  link: { fontSize: 13, fontWeight: '600', color: colors.accent },
  push: {
    marginHorizontal: 20,
    marginTop: 16,
    padding: 14,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  pushTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  list: { marginHorizontal: 20, marginTop: 12 },
  item: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  title: { fontSize: 14, fontWeight: '500', color: colors.text },
  body: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  small: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
});
