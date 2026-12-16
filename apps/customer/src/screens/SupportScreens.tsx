import type { SupportInfo, TicketView } from '@jays/contracts';
import * as DocumentPicker from 'expo-document-picker';
import { colors, radius } from '@jays/ui';
import { Paperclip, SendHorizontal } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import {
  BackRow,
  ChipRow,
  Cta,
  DirIcon,
  Eyebrow,
  PageTitle,
  Skeleton,
  SkeletonList,
  TAP,
} from '../components/joie';
import { Text, TextInput } from '../components/Text';
import { Tabs } from '../components/Tabs';
import { Banner, Field, Screen, StatusBadge } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import type { Route, TicketDraft } from '../state';

type TicketItem = Omit<TicketView, 'messages' | 'attachments'>;
const TYPES: TicketDraft['type'][] = ['order', 'booking', 'payment', 'account', 'other'];

const stamp = (iso: string, locale: 'en' | 'ar') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  }).format(new Date(iso));

function Back({ route, label }: { route: Route; label: string }) {
  const { dispatch } = useApp();
  return <BackRow label={label} onPress={() => dispatch({ type: 'navigate', route })} />;
}

/** /support: the customer's tickets, newest activity first, and a way to open a new one. */
export function SupportScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [items, setItems] = useState<TicketItem[] | 'error' | null>(null);
  const [info, setInfo] = useState<SupportInfo | null>(null);

  useEffect(() => {
    api
      .supportInfo()
      .then(setInfo)
      .catch(() => setInfo(null));
  }, [api]);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/support' });
      return;
    }
    api
      .myTickets({ limit: 50 })
      .then((p) => setItems(p.items))
      .catch(() => setItems('error'));
  }, [api, dispatch, state.session]);

  // C-21: title with a New request button, the requests, opening hours and common questions.
  return (
    <Screen bleed footer={<Tabs />}>
      <Back route="/account" label={tr('account.title')} />
      <PageTitle
        end={
          <Pressable
            accessibilityRole="button"
            onPress={() => dispatch({ type: 'newTicket', draft: { type: 'other' } })}
            style={st.smallBtn}
          >
            <Text style={st.smallBtnText}>{tr('support.new')}</Text>
          </Pressable>
        }
      >
        {tr('joie.support.title')}
      </PageTitle>
      {items === null ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : items === 'error' ? (
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : items.length === 0 ? (
        <Text style={[st.muted, st.pad]}>{tr('support.empty')}</Text>
      ) : (
        <View style={{ marginHorizontal: 20, marginTop: 12 }}>
          {items.map((t) => (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'openTicket', ticketId: t.id })}
              style={({ pressed }) => [st.ticket, pressed && { opacity: 0.85 }]}
            >
              <View style={st.rowBetween}>
                <Text style={st.meta}>
                  {tr(`ticketType.${t.type}`)} · {stamp(t.lastMessageAt, state.locale)}
                </Text>
                <StatusBadge status={t.status} label={tr(`ticketStatus.${t.status}`)} />
              </View>
              <Text style={st.subject}>{t.subject}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {info ? (
        <View style={st.hours}>
          <Text style={st.body}>
            {tr('support.hours', {
              opens: info.hours.opens,
              closes: info.hours.closes,
              hours: String(info.firstResponseHours),
            })}
          </Text>
          <Text style={st.meta}>
            {info.openNow ? tr('support.openNow') : tr('support.closedNow')}
          </Text>
        </View>
      ) : null}
      <View style={st.faq}>
        <Text style={st.faqTitle}>{tr('joie.support.faq')}</Text>
        {(
          [
            ['joie.support.faqOrder', '/orders'],
            ['joie.support.faqReturn', '/orders'],
            ['joie.support.faqAppt', '/appointments'],
          ] as const
        ).map(([key, route]) => (
          <Pressable
            key={key}
            accessibilityRole="link"
            onPress={() => dispatch({ type: 'navigate', route })}
            style={{ minHeight: 32, justifyContent: 'center' }}
          >
            <Text style={st.faqLink}>{tr(key)}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

/** /support/new: a ticket, prefilled with the order or appointment it came from. */
export function NewTicketScreen() {
  const { state, api, dispatch, tr } = useApp();
  const draft = state.ticketDraft;
  const [type, setType] = useState<TicketDraft['type']>(draft.type);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.session) dispatch({ type: 'requireSignIn', returnTo: '/support' });
  }, [dispatch, state.session]);

  const send = () => {
    setBusy(true);
    setError(null);
    api
      .openTicket({
        type,
        subject: subject.trim(),
        body: body.trim(),
        ...(draft.orderId ? { orderId: draft.orderId } : {}),
        ...(draft.bookingId ? { bookingId: draft.bookingId } : {}),
      })
      .then((t) => dispatch({ type: 'openTicket', ticketId: t.id }))
      .catch((e: unknown) => setError(tr(errorKey(e).key)))
      .finally(() => setBusy(false));
  };

  // C-22: topic chips, what it is about, subject, message, send.
  return (
    <Screen bleed footer={<Tabs />}>
      <Back route="/support" label={tr('joie.support.title')} />
      <PageTitle>{tr('support.new')}</PageTitle>
      <View style={st.form}>
        {draft.orderId ? (
          <Text style={st.meta}>
            {tr('support.aboutOrder', { id: draft.orderId.slice(0, 8).toUpperCase() })}
          </Text>
        ) : draft.bookingId ? (
          <Text style={st.meta}>{tr('support.aboutBooking')}</Text>
        ) : null}
        <Eyebrow>{tr('joie.support.about')}</Eyebrow>
        <ChipRow
          wrap
          label={tr('support.type')}
          value={type}
          onChange={setType}
          items={TYPES.map((t) => ({ key: t, label: tr(`ticketType.${t}`) }))}
        />
        <Field
          label={tr('support.subject')}
          value={subject}
          onChangeText={setSubject}
          placeholder={tr('joie.support.subjectHint')}
          maxLength={200}
        />
        <Field
          label={tr('support.body')}
          value={body}
          onChangeText={setBody}
          placeholder={tr('joie.support.bodyHint')}
          multiline
          maxLength={5000}
          style={{ minHeight: 120, textAlignVertical: 'top', paddingTop: 12 }}
        />
        {error ? <Banner kind="error">{error}</Banner> : null}
        <Cta
          label={tr('support.send')}
          busy={busy}
          disabled={subject.trim().length < 3 || body.trim().length < 1}
          onPress={send}
        />
      </View>
    </Screen>
  );
}

/** /support/detail: the conversation, oldest first, with a reply box. Internal notes never arrive here. */
export function TicketScreen() {
  const { state, api, tr } = useApp();
  const [ticket, setTicket] = useState<TicketView | 'error' | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const load = useCallback(() => {
    if (!state.ticketId) return setTicket('error');
    api
      .myTicket(state.ticketId)
      .then(setTicket)
      .catch(() => setTicket('error'));
  }, [api, state.ticketId]);
  useEffect(load, [load]);

  const [attachNote, setAttachNote] = useState<string | null>(null);
  const attach = async () => {
    if (typeof ticket !== 'object' || !ticket) return;
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png'],
      copyToCacheDirectory: true,
    });
    const file = picked.canceled ? null : picked.assets[0];
    if (!file) return;
    const contentType = file.mimeType as 'application/pdf' | 'image/jpeg' | 'image/png';
    setBusy(true);
    setError(null);
    setAttachNote(null);
    try {
      const bytes = await (await fetch(file.uri)).blob();
      const upload = await api.ticketAttachmentUpload(ticket.id, {
        fileName: file.name,
        contentType,
        sizeBytes: file.size ?? bytes.size,
      });
      await api.upload(upload, bytes);
      setTicket(await api.completeTicketAttachment(ticket.id, upload.id));
      setAttachNote(tr('support.attached'));
    } catch (e: unknown) {
      setError(tr(errorKey(e).key));
    } finally {
      setBusy(false);
    }
  };

  const open = (attachmentId: string) => {
    if (typeof ticket !== 'object' || !ticket) return;
    api
      .ticketAttachment(ticket.id, attachmentId)
      .then((link) => Linking.openURL(link.url))
      .catch((e: unknown) => setError(tr(errorKey(e).key)));
  };

  const send = () => {
    if (typeof ticket !== 'object' || !ticket) return;
    setBusy(true);
    setError(null);
    api
      .replyToTicket(ticket.id, reply.trim())
      .then((t) => {
        setTicket(t);
        setReply('');
        setSent(true);
      })
      .catch((e: unknown) => setError(tr(errorKey(e).key)))
      .finally(() => setBusy(false));
  };

  // C-23: reference and status, subject, the conversation as bubbles, then a reply bar with
  // attach and send.
  const replyBar =
    typeof ticket === 'object' && ticket ? (
      <View style={st.replyBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('support.attach')}
          onPress={() => void attach()}
          disabled={busy}
          hitSlop={8}
          style={TAP}
        >
          <Paperclip size={20} color={colors.textMuted} strokeWidth={1.5} />
        </Pressable>
        <TextInput
          accessibilityLabel={tr('support.reply')}
          value={reply}
          onChangeText={setReply}
          placeholder={tr('joie.support.replyHint')}
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={5000}
          style={st.replyInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('support.send')}
          onPress={send}
          disabled={busy || reply.trim().length < 1}
          style={[st.sendBtn, (busy || reply.trim().length < 1) && { opacity: 0.4 }]}
        >
          <DirIcon Icon={SendHorizontal} size={18} color={colors.onAccent} />
        </Pressable>
      </View>
    ) : undefined;

  return (
    <Screen bleed footer={replyBar ?? <Tabs />}>
      <Back route="/support" label={tr('joie.support.title')} />
      {ticket === null ? (
        <View style={st.pad}>
          <Skeleton style={{ height: 120 }} />
        </View>
      ) : ticket === 'error' ? (
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : (
        <>
          <View style={[st.rowBetween, { paddingHorizontal: 20, paddingTop: 16 }]}>
            <Text style={st.meta}>
              {`TK-${ticket.id.slice(0, 6).toUpperCase()}`} · {tr(`ticketType.${ticket.type}`)}
            </Text>
            <StatusBadge status={ticket.status} label={tr(`ticketStatus.${ticket.status}`)} />
          </View>
          <Text accessibilityRole="header" aria-level={1} style={st.ticketTitle}>
            {ticket.subject}
          </Text>
          {sent ? (
            <View style={st.pad}>
              <Banner kind="info">{tr('support.sent')}</Banner>
            </View>
          ) : null}
          <View style={st.thread}>
            {ticket.messages.map((m) => {
              const mine = m.author === 'customer';
              return (
                <View key={m.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 4 }}>
                  <View style={[st.bubble, mine ? st.bubbleMine : st.bubbleTheirs]}>
                    <Text style={[st.bubbleText, mine && { color: colors.onAccent }]}>
                      {m.body}
                    </Text>
                  </View>
                  <Text style={st.small}>
                    {mine ? tr('support.you') : tr('support.team')} ·{' '}
                    {stamp(m.createdAt, state.locale)}
                  </Text>
                </View>
              );
            })}
          </View>
          {ticket.attachments.length ? (
            <View style={st.section}>
              <Eyebrow>{tr('support.attachments')}</Eyebrow>
              {ticket.attachments.map((a) => (
                <Pressable
                  key={a.id}
                  accessibilityRole="link"
                  onPress={() => open(a.id)}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <Text style={st.faqLink}>
                    {a.fileName} · {Math.ceil(a.sizeBytes / 1024)} KB
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={st.section}>
            {attachNote ? <Banner kind="info">{attachNote}</Banner> : null}
            {ticket.status === 'resolved' ? (
              <Text style={st.meta}>{tr('support.resolvedHint')}</Text>
            ) : null}
            {error ? <Banner kind="error">{error}</Banner> : null}
            <Text style={st.small}>{tr('joie.support.attachLimit')}</Text>
          </View>
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12 },
  section: { paddingHorizontal: 20, marginTop: 16, gap: 8 },
  form: { paddingHorizontal: 20, paddingTop: 16, gap: 14 },
  muted: { fontSize: 14, color: colors.textMuted },
  meta: { fontSize: 13, color: colors.textMuted },
  small: { fontSize: 11, color: colors.textMuted },
  body: { fontSize: 14, color: colors.text, lineHeight: 20 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  smallBtn: {
    height: 36,
    paddingHorizontal: 14,
    backgroundColor: colors.accent,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: { fontSize: 13, fontWeight: '600', color: colors.onAccent },
  ticket: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 4 },
  subject: { fontSize: 15, fontWeight: '500', color: colors.text, lineHeight: 20 },
  hours: { marginHorizontal: 20, marginTop: 20, gap: 4 },
  faq: {
    marginHorizontal: 20,
    marginTop: 20,
    padding: 16,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  faqTitle: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 4 },
  faqLink: {
    fontSize: 13,
    color: colors.accent,
    textDecorationLine: 'underline',
  },
  ticketTitle: {
    paddingHorizontal: 20,
    paddingTop: 6,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    color: colors.text,
  },
  thread: { paddingHorizontal: 20, paddingTop: 16, gap: 14 },
  bubble: { maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 10 },
  bubbleMine: { backgroundColor: colors.ink },
  bubbleTheirs: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bubbleText: { fontSize: 14, lineHeight: 20, color: colors.text },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  replyInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.text,
  },
  sendBtn: {
    width: 40,
    height: 40,
    backgroundColor: colors.accent,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
