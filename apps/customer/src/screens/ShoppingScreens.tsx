import type { ShoppingQuoteView, ShoppingRequestView } from '@jays/contracts';
import { ApiClientError } from '@jays/api-client';
import { colors, radius } from '@jays/ui';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  BackRow,
  ChipRow,
  Cta,
  EmptyState,
  PageTitle,
  Sheet,
  SkeletonList,
} from '../components/joie';
import { Text } from '../components/Text';
import { Tabs } from '../components/Tabs';
import { Banner, Field, Screen, StatusBadge } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { money } from '../format';
import { FALLBACK_EMIRATES } from '../location';

/**
 * Personal shopper and gift requests for customers (ADR-0049 section 7, QA brief of 16 Dec 2026
 * section 10). Shown only while the `personal_shopper` switch is on, which production refuses
 * until the founder authorizes the launch; gift requests also need `luxury_gifting`. No money
 * moves: choosing a quote charges nothing until the approved payment flow exists (M-13).
 */

const day = (iso: string, locale: 'en' | 'ar') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  }).format(new Date(iso));

const rate = (bps: number, locale: 'en' | 'ar') =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(bps / 10_000);

const paused = (e: unknown) => e instanceof ApiClientError && e.code === 'FEATURE_PAUSED';

/** Whether the shopper (and gifting) switches are on; null while loading. */
export function useShopperSwitches() {
  const { api } = useApp();
  const [on, setOn] = useState<{ shopper: boolean; gifting: boolean } | null>(null);
  useEffect(() => {
    api
      .platformStatus()
      .then((s) =>
        setOn({
          shopper: s.features['personal_shopper'] === true,
          gifting: s.features['luxury_gifting'] === true,
        }),
      )
      .catch(() => setOn({ shopper: false, gifting: false }));
  }, [api]);
  return on;
}

/** "Waiting for quotes" only while no quote has arrived; then "Quotes to review". */
function statusLabel(
  r: { status: string; quotes: { status: string }[] },
  tr: ReturnType<typeof useApp>['tr'],
): string {
  if (r.status === 'open' && r.quotes.some((q) => q.status === 'submitted')) {
    return tr('ps.status.quoted');
  }
  return tr(`ps.status.${r.status}` as 'ps.status.open');
}

/** /shopping: the customer's requests, newest first. */
export function ShoppingScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [items, setItems] = useState<ShoppingRequestView[] | 'error' | 'paused' | null>(null);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/shopping' });
      return;
    }
    api
      .myShoppingRequests()
      .then(setItems)
      .catch((e: unknown) => setItems(paused(e) ? 'paused' : 'error'));
  }, [api, dispatch, state.session]);

  return (
    <Screen bleed footer={<Tabs />}>
      <BackRow
        label={tr('account.title')}
        onPress={() => dispatch({ type: 'navigate', route: '/account' })}
      />
      <PageTitle
        end={
          items !== 'paused' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'navigate', route: '/shopping/new' })}
              style={st.smallBtn}
            >
              <Text style={st.smallBtnText}>{tr('ps.new')}</Text>
            </Pressable>
          ) : undefined
        }
      >
        {tr('ps.title')}
      </PageTitle>
      <View style={st.pad}>
        <Text style={st.body}>{tr('ps.intro')}</Text>
        <Banner kind="info">{tr('ps.paymentNote')}</Banner>
      </View>
      {items === null ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : items === 'paused' ? (
        <View style={st.pad}>
          <Banner kind="info">{tr('ps.error.paused')}</Banner>
        </View>
      ) : items === 'error' ? (
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          title={tr('ps.empty')}
          action={
            <Cta
              label={tr('ps.new')}
              onPress={() => dispatch({ type: 'navigate', route: '/shopping/new' })}
            />
          }
        />
      ) : (
        <View style={{ marginHorizontal: 20, marginTop: 12 }}>
          {items.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'openShoppingRequest', requestId: r.id })}
              style={({ pressed }) => [st.card, pressed && { opacity: 0.85 }]}
            >
              <View style={st.rowBetween}>
                <Text style={st.meta}>
                  {tr(`shopper.kind.${r.kind}`)} · {day(r.createdAt, state.locale)}
                </Text>
                <StatusBadge status={r.status} label={statusLabel(r, tr)} />
              </View>
              <Text style={st.subject}>{r.title}</Text>
              <Text style={st.meta}>
                {tr('shopper.budget', { amount: money(r.budgetFils, state.locale) })} ·{' '}
                {tr('ps.quotes')}: {r.quotes.length}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const AED = /^\d{1,7}(\.\d{1,2})?$/;
const toFils = (v: string) => Math.round(Number(v) * 100);

/** /shopping/new: a shopping or gift request. */
export function NewShoppingScreen() {
  const { state, api, dispatch, tr } = useApp();
  const switches = useShopperSwitches();
  const [kind, setKind] = useState<'shopping' | 'gift'>('shopping');
  const [emirate, setEmirate] = useState(state.emirate ?? 'DXB');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [budget, setBudget] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [giftMessage, setGiftMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.session) dispatch({ type: 'requireSignIn', returnTo: '/shopping/new' });
  }, [dispatch, state.session]);

  const dateOk = neededBy.trim() === '' || /^\d{4}-\d{2}-\d{2}$/.test(neededBy.trim());
  const ready =
    title.trim().length >= 3 &&
    details.trim().length >= 10 &&
    AED.test(budget.trim()) &&
    toFils(budget.trim()) >= 100 &&
    dateOk;

  const send = () => {
    setBusy(true);
    setError(null);
    api
      .createShoppingRequest({
        kind,
        emirateCode: emirate,
        title: title.trim(),
        details: details.trim(),
        budgetFils: toFils(budget.trim()),
        ...(neededBy.trim() ? { neededBy: neededBy.trim() } : {}),
        ...(kind === 'gift' && giftMessage.trim() ? { giftMessage: giftMessage.trim() } : {}),
      })
      .then((r) => dispatch({ type: 'openShoppingRequest', requestId: r.id }))
      .catch((e: unknown) => setError(paused(e) ? tr('ps.error.paused') : tr(errorKey(e).key)))
      .finally(() => setBusy(false));
  };

  const kinds: { key: 'shopping' | 'gift'; label: string }[] = [
    { key: 'shopping', label: tr('shopper.kind.shopping') },
    ...(switches?.gifting ? [{ key: 'gift' as const, label: tr('shopper.kind.gift') }] : []),
  ];

  return (
    <Screen bleed footer={<Tabs />}>
      <BackRow
        label={tr('ps.title')}
        onPress={() => dispatch({ type: 'navigate', route: '/shopping' })}
      />
      <PageTitle>{tr('ps.new')}</PageTitle>
      <View style={st.form}>
        {switches && !switches.shopper ? (
          <Banner kind="info">{tr('ps.error.paused')}</Banner>
        ) : null}
        {kinds.length > 1 ? (
          <ChipRow label={tr('ps.kind')} value={kind} onChange={setKind} items={kinds} />
        ) : null}
        {kind === 'gift' ? <Text style={st.meta}>{tr('ps.giftIntro')}</Text> : null}
        <ChipRow
          wrap
          label={tr('ps.emirate')}
          value={emirate}
          onChange={setEmirate}
          items={FALLBACK_EMIRATES.map((e) => ({ key: e.code, label: e.name[state.locale] }))}
        />
        <Field
          label={tr('ps.what')}
          value={title}
          onChangeText={setTitle}
          placeholder={tr('ps.whatHint')}
          maxLength={120}
        />
        <Field
          label={tr('ps.details')}
          value={details}
          onChangeText={setDetails}
          placeholder={tr('ps.detailsHint')}
          multiline
          maxLength={2000}
          style={{ minHeight: 110, textAlignVertical: 'top', paddingTop: 12 }}
        />
        <Field
          label={tr('ps.budget')}
          hint={tr('ps.budgetHint')}
          value={budget}
          onChangeText={setBudget}
          inputMode="decimal"
          keyboardType="decimal-pad"
          ltr
        />
        <Field
          label={tr('ps.neededBy')}
          value={neededBy}
          onChangeText={setNeededBy}
          placeholder="2027-01-15"
          maxLength={10}
          ltr
        />
        {!dateOk ? <Text style={st.errorText}>{tr('ps.error.date')}</Text> : null}
        {kind === 'gift' ? (
          <Field
            label={tr('ps.giftMessage')}
            value={giftMessage}
            onChangeText={setGiftMessage}
            maxLength={300}
          />
        ) : null}
        <Banner kind="info">{tr('ps.paymentNote')}</Banner>
        {error ? <Banner kind="error">{error}</Banner> : null}
        <Cta
          label={tr('ps.send')}
          busy={busy}
          disabled={!ready || switches?.shopper === false}
          onPress={send}
        />
      </View>
    </Screen>
  );
}

function QuoteCard({
  quote,
  canChoose,
  onChoose,
}: {
  quote: ShoppingQuoteView;
  canChoose: boolean;
  onChoose: () => void;
}) {
  const { state, tr } = useApp();
  const m = (n: number) => money(n, state.locale);
  const lines: [string, number][] = [
    [tr('ps.line.goods'), quote.goodsFils],
    [tr('ps.line.labour'), quote.labourFils],
    ...(quote.florist || quote.arrangementFils > 0
      ? ([[tr('ps.line.arrangement'), quote.arrangementFils]] as [string, number][])
      : []),
    [tr('ps.line.delivery'), quote.deliveryFils],
    [tr('ps.line.fee', { rate: rate(quote.feeBps, state.locale) }), quote.feeFils],
  ];
  return (
    <View style={st.card}>
      <View style={st.rowBetween}>
        <Text style={st.subject}>{tr('ps.from', { name: quote.shopper.name[state.locale] })}</Text>
        <StatusBadge status={quote.status} label={tr(`shopper.quote.${quote.status}`)} />
      </View>
      {quote.florist ? (
        <Text style={st.meta}>
          {tr('ps.arrangementBy', { name: quote.florist.name[state.locale] })}
        </Text>
      ) : null}
      {quote.note ? <Text style={st.body}>{quote.note}</Text> : null}
      <View style={{ marginTop: 8, gap: 4 }}>
        {lines.map(([label, amount]) => (
          <View key={label} style={st.rowBetween}>
            <Text style={st.meta}>{label}</Text>
            <Text style={st.meta}>{m(amount)}</Text>
          </View>
        ))}
        <View style={[st.rowBetween, st.totalRow]}>
          <Text style={st.total}>{tr('ps.line.total')}</Text>
          <Text style={st.total}>{m(quote.totalFils)}</Text>
        </View>
      </View>
      {quote.status === 'submitted' ? (
        <Text style={st.meta}>
          {tr('ps.validUntil', { date: day(quote.validUntil, state.locale) })}
        </Text>
      ) : null}
      {canChoose && quote.status === 'submitted' ? (
        <Cta label={tr('ps.choose')} onPress={onChoose} style={{ marginTop: 12 }} />
      ) : null}
      {quote.status === 'accepted' ? <Text style={st.meta}>{tr('ps.chosen')}</Text> : null}
    </View>
  );
}

/** /shopping/detail: one request, its quotes, choosing a quote and cancelling. */
export function ShoppingRequestScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [request, setRequest] = useState<ShoppingRequestView | 'error' | null>(null);
  const [confirm, setConfirm] = useState<
    { kind: 'choose'; quoteId: string } | { kind: 'cancel' } | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!state.shoppingRequestId) return setRequest('error');
    api
      .myShoppingRequest(state.shoppingRequestId)
      .then(setRequest)
      .catch(() => setRequest('error'));
  }, [api, state.shoppingRequestId]);
  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/shopping' });
      return;
    }
    load();
  }, [dispatch, load, state.session]);

  const act = () => {
    if (!confirm || typeof request !== 'object' || !request) return;
    setBusy(true);
    setError(null);
    const call =
      confirm.kind === 'choose'
        ? api.acceptShoppingQuote(request.id, confirm.quoteId)
        : api.cancelShoppingRequest(request.id);
    call
      .then((r) => {
        setRequest(r);
        setConfirm(null);
      })
      .catch((e: unknown) => {
        setConfirm(null);
        setError(tr(errorKey(e).key));
      })
      .finally(() => setBusy(false));
  };

  const r = typeof request === 'object' ? request : null;
  return (
    <Screen bleed footer={<Tabs />}>
      <BackRow
        label={tr('ps.title')}
        onPress={() => dispatch({ type: 'navigate', route: '/shopping' })}
      />
      {request === null ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : request === 'error' || !r ? (
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : (
        <>
          <PageTitle>{r.title}</PageTitle>
          <View style={st.pad}>
            <View style={[st.rowBetween, { marginBottom: 8 }]}>
              <Text style={st.meta}>
                {tr(`shopper.kind.${r.kind}`)} · {r.emirateCode} ·{' '}
                {tr('shopper.budget', { amount: money(r.budgetFils, state.locale) })}
              </Text>
              <StatusBadge status={r.status} label={statusLabel(r, tr)} />
            </View>
            <Text style={st.body}>{r.details}</Text>
            {r.neededBy ? (
              <Text style={st.meta}>
                {tr('ps.neededOn', { date: day(`${r.neededBy}T12:00:00Z`, state.locale) })}
              </Text>
            ) : null}
            {r.giftMessage ? <Text style={st.meta}>“{r.giftMessage}”</Text> : null}
            <Banner kind="info">{tr('ps.paymentNote')}</Banner>
            {error ? <Banner kind="error">{error}</Banner> : null}
            <Text accessibilityRole="header" aria-level={2} style={st.h2}>
              {tr('ps.quotes')}
            </Text>
            {r.quotes.length === 0 ? (
              <Text style={st.meta}>
                {r.status === 'open'
                  ? tr('ps.noQuotes', { date: day(r.expiresAt, state.locale) })
                  : tr('ps.noQuotesClosed')}
              </Text>
            ) : (
              r.quotes.map((q) => (
                <QuoteCard
                  key={q.id}
                  quote={q}
                  canChoose={r.status === 'open'}
                  onChoose={() => setConfirm({ kind: 'choose', quoteId: q.id })}
                />
              ))
            )}
            {r.status === 'open' || r.status === 'accepted' ? (
              <Cta
                tone="outline"
                label={tr('ps.cancel')}
                onPress={() => setConfirm({ kind: 'cancel' })}
                style={{ marginTop: 16 }}
              />
            ) : null}
          </View>
        </>
      )}
      <Sheet
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={tr(confirm?.kind === 'cancel' ? 'ps.cancelTitle' : 'ps.chooseTitle')}
        footer={
          <View style={{ gap: 8 }}>
            <Cta
              label={tr(confirm?.kind === 'cancel' ? 'ps.cancel' : 'ps.choose')}
              busy={busy}
              onPress={act}
            />
            <Cta tone="outline" label={tr('ps.keep')} onPress={() => setConfirm(null)} />
          </View>
        }
      >
        <Text style={st.body}>
          {tr(confirm?.kind === 'cancel' ? 'ps.cancelBody' : 'ps.chooseBody')}
        </Text>
      </Sheet>
    </Screen>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12, gap: 12 },
  form: { paddingHorizontal: 20, marginTop: 12, gap: 14, paddingBottom: 24 },
  body: { fontSize: 15, lineHeight: 22, color: colors.text },
  meta: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  errorText: { fontSize: 13, color: colors.danger },
  subject: { fontSize: 16, lineHeight: 22, color: colors.text, fontWeight: '600', marginTop: 4 },
  h2: { fontSize: 18, lineHeight: 24, color: colors.text, marginTop: 8 },
  total: { fontSize: 15, color: colors.text, fontWeight: '600' },
  totalRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 6,
    marginTop: 4,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    padding: 14,
    marginBottom: 12,
    backgroundColor: colors.surfaceRaised,
    gap: 4,
  },
  smallBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    backgroundColor: colors.accent,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: { fontSize: 13, fontWeight: '600', color: colors.onAccent },
});
