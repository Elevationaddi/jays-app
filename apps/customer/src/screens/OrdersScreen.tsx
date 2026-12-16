import type { OrderView } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ShipmentCare } from '../components/AfterSales';
import { Invoices } from '../components/Invoices';
import {
  DirIcon,
  EmptyState,
  Cta,
  Eyebrow,
  ImageSlot,
  Skeleton,
  SkeletonList,
  UnderlineTabs,
} from '../components/joie';
import { Tabs } from '../components/Tabs';
import { Text } from '../components/Text';
import { Totals } from '../components/Totals';
import { Banner, Screen, StatusBadge } from '../components/ui';
import { useApp } from '../context';
import { money } from '../format';

type ListItem = Awaited<ReturnType<ReturnType<typeof useApp>['api']['orders']>>['items'][number];
type Filter = 'all' | 'open' | 'delivered' | 'refunds';

const dateOf = (iso: string, locale: 'en' | 'ar') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  }).format(new Date(iso));

const ref = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;

function matches(o: ListItem, f: Filter): boolean {
  if (f === 'all') return true;
  if (f === 'refunds') return o.status === 'refunded' || o.status === 'partially_refunded';
  const st = o.fulfilmentStatuses;
  if (f === 'delivered') return st.length > 0 && st.every((x) => x === 'delivered');
  return (
    o.status === 'paid' && st.some((x) => x === 'paid' || x === 'processing' || x === 'shipped')
  );
}

/** The customer's orders, newest first (C-17, approved JOIE layout). */
export function OrdersScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [orders, setOrders] = useState<ListItem[] | 'loading' | 'error'>('loading');
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/orders' });
      return;
    }
    api
      .orders({ limit: 50 })
      .then((p) => setOrders(p.items))
      .catch(() => setOrders('error'));
  }, [api, dispatch, state.session]);

  const shown = Array.isArray(orders) ? orders.filter((o) => matches(o, filter)) : [];

  return (
    <Screen bleed footer={<Tabs />}>
      <Pressable
        accessibilityRole="button"
        onPress={() => dispatch({ type: 'navigate', route: '/account' })}
        style={styles.backRow}
      >
        <DirIcon Icon={ArrowLeft} size={22} />
        <Text style={styles.backText}>{tr('account.title')}</Text>
      </Pressable>
      <Text accessibilityRole="header" aria-level={1} style={styles.title}>
        {tr('joie.account.orders')}
      </Text>
      <UnderlineTabs
        style={{ marginTop: 16 }}
        value={filter}
        onChange={setFilter}
        items={[
          { key: 'all', label: tr('joie.orders.all') },
          { key: 'open', label: tr('joie.orders.open') },
          { key: 'delivered', label: tr('joie.orders.delivered') },
          { key: 'refunds', label: tr('joie.orders.returns') },
        ]}
      />
      {orders === 'loading' ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : orders === 'error' ? (
        <View style={styles.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : shown.length === 0 ? (
        <EmptyState
          title={tr('joie.orders.emptyTitle')}
          body={tr('joie.orders.emptyBody')}
          action={
            <Cta
              label={tr('joie.cart.browse')}
              onPress={() => dispatch({ type: 'navigate', route: '/shop' })}
            />
          }
        />
      ) : (
        <View style={styles.list}>
          {shown.map((o) => {
            const status =
              o.status === 'paid' && o.fulfilmentStatuses.length
                ? o.fulfilmentStatuses[0]!
                : o.status;
            const label =
              o.status === 'paid' && o.fulfilmentStatuses.length
                ? tr(`merchantOrderStatus.${o.fulfilmentStatuses[0]!}`)
                : tr(`orderStatus.${o.status}`);
            return (
              <Pressable
                key={o.id}
                accessibilityRole="button"
                onPress={() => dispatch({ type: 'openOrder', orderId: o.id })}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
              >
                <ImageSlot uri={o.preview.imageUrl} style={styles.thumb} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.rowTop}>
                    <Text style={styles.meta}>
                      {ref(o.id)} · {dateOf(o.createdAt, state.locale)}
                    </Text>
                    <StatusBadge status={status} label={label} />
                  </View>
                  <Text style={styles.summary} numberOfLines={2}>
                    {o.preview.titles.map((t) => t[state.locale]).join(', ') || ref(o.id)}
                  </Text>
                  <Text style={styles.meta}>
                    {[
                      o.preview.storeName?.[state.locale],
                      o.merchantCount > 1
                        ? tr('myOrders.stores', { count: o.merchantCount })
                        : null,
                      o.itemCount === 1
                        ? tr('orders.items.one')
                        : tr('orders.items', { count: o.itemCount }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <Text style={styles.total}>{money(o.totalFils, state.locale)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

/** Tracking dots for one seller's shipment (C-18): ordered, processing, shipped, delivered. */
function Timeline({
  shipment,
  placedAt,
}: {
  shipment: OrderView['merchants'][number];
  placedAt: string;
}) {
  const { state, tr } = useApp();
  const f = shipment.fulfillment;
  const steps: { label: string; at: string | null; note?: string }[] = f.canceledAt
    ? [
        { label: tr('joie.orders.ordered'), at: placedAt },
        { label: tr('merchantOrderStatus.canceled'), at: f.canceledAt },
      ]
    : [
        { label: tr('joie.orders.ordered'), at: placedAt },
        { label: tr('merchantOrderStatus.processing'), at: f.processingAt },
        { label: tr('merchantOrderStatus.shipped'), at: f.shippedAt },
        {
          label: tr('merchantOrderStatus.delivered'),
          at: f.deliveredAt,
          note: tr('joie.orders.expected', {
            min: shipment.delivery.minDays,
            max: shipment.delivery.maxDays,
          }),
        },
      ];
  return (
    <View accessibilityRole="list">
      {steps.map((st, i) => {
        const done = st.at !== null;
        const nextDone = Boolean(steps[i + 1]?.at);
        return (
          <View key={st.label} role="listitem" style={styles.step}>
            <View style={{ alignItems: 'center' }}>
              <View
                style={[
                  styles.dot,
                  done
                    ? { backgroundColor: colors.accent, borderColor: colors.accent }
                    : { backgroundColor: colors.surfaceRaised, borderColor: colors.borderStrong },
                ]}
              />
              {i < steps.length - 1 ? (
                <View
                  style={[
                    styles.line,
                    { backgroundColor: nextDone ? colors.accent : colors.border },
                  ]}
                />
              ) : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 6 }}>
              <Text
                style={[
                  styles.stepLabel,
                  done ? { fontWeight: '600' } : { color: colors.textMuted },
                ]}
              >
                {st.label}
              </Text>
              <Text style={styles.stepWhen}>
                {st.at ? dateOf(st.at, state.locale) : (st.note ?? '')}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** One order (C-18): status, a tracking card and lines per store, totals and actions. */
export function OrderScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [order, setOrder] = useState<OrderView | 'loading' | 'error'>('loading');
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!state.orderId) return setOrder('error');
    api
      .order(state.orderId)
      .then(setOrder)
      .catch(() => setOrder('error'));
  }, [api, state.orderId]);
  useEffect(load, [load]);

  // After an action, show what happened and the order as the API now sees it.
  const changed = (next: OrderView | null, message: string) => {
    setNotice(message);
    if (next) setOrder(next);
    else load();
  };

  const back = (
    <Pressable
      accessibilityRole="button"
      onPress={() => dispatch({ type: 'navigate', route: '/orders' })}
      style={styles.backRow}
    >
      <DirIcon Icon={ArrowLeft} size={22} />
      <Text style={styles.backText}>{tr('joie.account.orders')}</Text>
    </Pressable>
  );

  if (order === 'loading' || order === 'error') {
    return (
      <Screen bleed footer={<Tabs />}>
        {back}
        <View style={styles.pad}>
          {order === 'loading' ? (
            <Skeleton style={{ height: 200 }} />
          ) : (
            <Banner kind="error">{tr('common.error')}</Banner>
          )}
        </View>
      </Screen>
    );
  }

  const single = order.merchants.length === 1 ? order.merchants[0] : undefined;
  const firstProduct = order.merchants[0]?.items[0]?.productId;
  const windowDays = Math.max(0, ...order.merchants.map((m) => m.returnPolicy.windowDays));

  return (
    <Screen bleed footer={<Tabs />}>
      {back}
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" aria-level={1} style={styles.orderId}>
            {ref(order.id)}
          </Text>
          <Text style={styles.meta}>
            {tr('joie.orders.placed', { date: dateOf(order.createdAt, state.locale) })}
            {single ? ` · ${single.store.name[state.locale]}` : ''}
          </Text>
        </View>
        {single && order.status === 'paid' ? (
          <StatusBadge status={single.status} label={tr(`merchantOrderStatus.${single.status}`)} />
        ) : (
          <StatusBadge status={order.status} label={tr(`orderStatus.${order.status}`)} />
        )}
      </View>
      {notice ? (
        <View style={styles.pad}>
          <Banner kind="info">{notice}</Banner>
        </View>
      ) : null}

      {order.merchants.map((m) => (
        <View key={m.id} style={{ marginTop: 20 }}>
          <View style={styles.track}>
            <Eyebrow>
              {single
                ? tr('joie.orders.track')
                : `${tr('joie.orders.track')} · ${m.store.name[state.locale]}`}
            </Eyebrow>
            <Timeline shipment={m} placedAt={order.paidAt ?? order.createdAt} />
            {m.fulfillment.trackingNumber ? (
              <View style={styles.courier}>
                <Text style={styles.meta}>
                  {m.fulfillment.carrier ?? tr('joie.orders.courier')}
                </Text>
                <Text style={[styles.strong, { writingDirection: 'ltr' }]}>
                  {m.fulfillment.trackingNumber}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.lines}>
            {m.items.map((i) => (
              <View key={i.id} style={styles.line2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{i.title[state.locale]}</Text>
                  <Text style={styles.meta}>
                    {i.variantName[state.locale]} · × {i.qty}
                  </Text>
                </View>
                <Text style={styles.strong}>{money(i.lineTotalFils, state.locale)}</Text>
              </View>
            ))}
            <Text style={styles.meta}>
              {tr(`delivery.method.${m.delivery.method}`)} ·{' '}
              {tr('orders.deliveryWindow', { min: m.delivery.minDays, max: m.delivery.maxDays })}
            </Text>
            <ShipmentCare orderId={order.id} shipment={m} onChanged={changed} />
          </View>
        </View>
      ))}

      <View style={styles.totals}>
        <Totals t={order} />
        {order.paymentIntentId ? (
          <Text style={styles.meta}>
            {tr('joie.orders.paidCard', {
              ref: `${order.paymentIntentId.slice(0, 8)}…${order.paymentIntentId.slice(-2)}`,
            })}
          </Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Cta
          tone="outline"
          style={styles.action}
          label={tr('joie.orders.support')}
          onPress={() =>
            dispatch({ type: 'newTicket', draft: { type: 'order', orderId: order.id } })
          }
        />
        {firstProduct ? (
          <Cta
            tone="outline"
            style={styles.action}
            label={tr('joie.orders.buyAgain')}
            onPress={() => dispatch({ type: 'openProduct', productId: firstProduct })}
          />
        ) : null}
      </View>
      <View style={styles.pad}>
        <Invoices orderId={order.id} back="/orders/detail" />
      </View>
      <Text style={styles.note}>
        {windowDays > 0
          ? tr('joie.orders.returnsNote', { days: windowDays })
          : tr('joie.product.noReturns')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12 },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 10,
    minHeight: 44,
  },
  backText: { fontSize: 15, color: colors.textMuted },
  title: {
    paddingHorizontal: 20,
    paddingTop: 8,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    color: colors.text,
  },
  list: { marginHorizontal: 20 },
  row: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  thumb: { width: 64, height: 76 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
  meta: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  summary: { fontSize: 15, fontWeight: '500', lineHeight: 20, color: colors.text },
  total: { fontSize: 14, fontWeight: '600', color: colors.text, writingDirection: 'ltr' },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  orderId: { fontSize: 24, fontWeight: '600', lineHeight: 29, color: colors.text },
  track: {
    marginHorizontal: 20,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    padding: 16,
    gap: 14,
  },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, marginTop: 4 },
  line: { width: 2, height: 28 },
  stepLabel: { fontSize: 14, color: colors.text, lineHeight: 18 },
  stepWhen: { fontSize: 12, color: colors.textMuted },
  courier: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  strong: { fontSize: 14, fontWeight: '600', color: colors.text },
  lines: { marginHorizontal: 20, marginTop: 20, gap: 8 },
  line2: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  itemTitle: { fontSize: 14, fontWeight: '500', color: colors.text },
  totals: {
    marginHorizontal: 20,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 6,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginHorizontal: 20, marginTop: 20 },
  action: { flexGrow: 1, flexBasis: '45%', height: 44 },
  note: {
    marginHorizontal: 20,
    marginTop: 16,
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 20,
  },
});
