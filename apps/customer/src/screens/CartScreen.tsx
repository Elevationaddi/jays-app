import type { CartView } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Cta, DirIcon, EmptyState, ImageSlot, SkeletonList, TAP } from '../components/joie';
import { Text } from '../components/Text';
import { Tabs } from '../components/Tabs';
import { Banner, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { money } from '../format';

/**
 * The basket (C-07, approved JOIE layout), grouped by store. Prices here are current list prices; the binding price is the
 * checkout quote. Lines that cannot be bought are marked and block checkout.
 */
export function CartScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [cart, setCart] = useState<CartView | 'loading' | 'error'>('loading');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(
    (c: CartView) => {
      setCart(c);
      dispatch({
        type: 'cart',
        cartToken: c.cartToken ?? (state.session ? null : state.cartToken),
        count: c.itemCount,
      });
    },
    [dispatch, state.session, state.cartToken],
  );

  useEffect(() => {
    let cancelled = false;
    api
      .cart(state.session ? null : state.cartToken)
      .then((c) => !cancelled && apply(c))
      .catch(() => !cancelled && setCart('error'));
    return () => {
      cancelled = true;
    };
  }, [api, state.session]);

  async function change(variantId: string, qty: number) {
    setBusy(variantId);
    setError(null);
    try {
      const token = state.session ? null : state.cartToken;
      apply(
        qty > 0
          ? await api.putCartItem(variantId, qty, token)
          : await api.removeCartItem(variantId, token),
      );
    } catch (e) {
      setError(tr(errorKey(e).key));
    } finally {
      setBusy(null);
    }
  }

  const checkout = () =>
    state.session
      ? dispatch({ type: 'navigate', route: '/checkout' })
      : dispatch({ type: 'requireSignIn', returnTo: '/checkout' });

  const ready = typeof cart === 'object' && cart.groups.length > 0;
  return (
    <Screen
      bleed
      footer={
        ready ? (
          <View style={styles.footer}>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{tr('money.subtotal')}</Text>
              <Text style={styles.sumValue}>{money(cart.subtotalFils, state.locale)}</Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{tr('joie.checkout.delivery')}</Text>
              <Text style={styles.sumLabel}>{tr('joie.cart.deliveryAtCheckout')}</Text>
            </View>
            <View style={[styles.sumRow, styles.totalRow]}>
              <Text style={styles.total}>
                {tr('joie.cart.total')} <Text style={styles.vat}>{tr('joie.product.inclVat')}</Text>
              </Text>
              <Text style={styles.total}>{money(cart.subtotalFils, state.locale)}</Text>
            </View>
            {!state.session ? <Text style={styles.sumLabel}>{tr('cart.signIn')}</Text> : null}
            <Cta
              label={tr('joie.cart.checkout', { price: money(cart.subtotalFils, state.locale) })}
              onPress={checkout}
              disabled={!cart.checkoutReady}
            />
          </View>
        ) : (
          <Tabs />
        )
      }
    >
      {/* C-07: "Continue shopping", the serif-free 28 pt title, store groups, notice, sticky total. */}
      <Pressable
        accessibilityRole="button"
        onPress={() => dispatch({ type: 'navigate', route: '/shop' })}
        style={styles.backRow}
      >
        <DirIcon Icon={ArrowLeft} size={22} />
        <Text style={styles.backText}>{tr('joie.cart.continue')}</Text>
      </Pressable>
      <Text accessibilityRole="header" aria-level={1} style={styles.title}>
        {tr('joie.cart.title')}
      </Text>
      {cart === 'loading' ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : cart === 'error' ? (
        <View style={styles.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : cart.groups.length === 0 ? (
        <View style={styles.emptyBox}>
          <EmptyState
            title={tr('joie.cart.emptyTitle')}
            body={tr('joie.cart.emptyBody')}
            action={
              <Cta
                style={{ alignSelf: 'stretch', marginTop: 8 }}
                label={tr('joie.cart.browse')}
                onPress={() => dispatch({ type: 'navigate', route: '/shop' })}
              />
            }
          />
        </View>
      ) : (
        <>
          {error ? (
            <View style={styles.pad}>
              <Banner kind="error">{error}</Banner>
            </View>
          ) : null}
          {!cart.checkoutReady ? (
            <View style={styles.pad}>
              <Banner kind="error">{tr('cart.notReady')}</Banner>
            </View>
          ) : null}
          {cart.groups.map((g) => (
            <View key={g.store.id} style={styles.group}>
              <View style={styles.groupHead}>
                <Text style={styles.store} accessibilityRole="header" aria-level={2}>
                  {g.store.name[state.locale]}
                </Text>
                <Text style={styles.muted}>{money(g.subtotalFils, state.locale)}</Text>
              </View>
              {g.lines.map((l) => (
                <View key={l.variantId} style={styles.line}>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={l.title[state.locale]}
                    onPress={() => dispatch({ type: 'openProduct', productId: l.productId })}
                  >
                    <ImageSlot uri={l.imageUrl} tone="sunken" style={styles.thumb} />
                  </Pressable>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.name}>{l.title[state.locale]}</Text>
                    <Text style={styles.muted}>{l.variantName[state.locale]}</Text>
                    {l.priceSeenFils !== l.unitPriceFils ? (
                      <Text style={styles.muted}>
                        {tr('cart.priceChanged', { price: money(l.priceSeenFils, state.locale) })}
                      </Text>
                    ) : null}
                    {l.issues
                      .filter((i) => i !== 'price_changed')
                      .map((i) => (
                        <Text key={i} style={styles.issue}>
                          {tr(`cartIssue.${i}`)}
                        </Text>
                      ))}
                    <View style={styles.qtyRow}>
                      <View style={styles.stepperBox}>
                        <Stepper
                          label="−"
                          a11y={`${tr('cart.qty')} −`}
                          disabled={busy !== null}
                          onPress={() => void change(l.variantId, l.qty - 1)}
                        />
                        <Text style={styles.qty} accessibilityLabel={`${tr('cart.qty')}: ${l.qty}`}>
                          {l.qty}
                        </Text>
                        <Stepper
                          label="+"
                          a11y={`${tr('cart.qty')} +`}
                          disabled={busy !== null}
                          onPress={() => void change(l.variantId, l.qty + 1)}
                        />
                      </View>
                      <Text style={styles.lineTotal}>{money(l.lineTotalFils, state.locale)}</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void change(l.variantId, 0)}
                      disabled={busy !== null}
                      hitSlop={8}
                      style={[TAP, { alignSelf: 'flex-start' }]}
                    >
                      <Text style={styles.remove}>{tr('cart.remove')}</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ))}
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{tr('joie.cart.notice')}</Text>
          </View>
        </>
      )}
    </Screen>
  );
}

function Stepper({
  label,
  a11y,
  onPress,
  disabled,
}: {
  label: string;
  a11y: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      onPress={onPress}
      style={[styles.stepper, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.stepperText}>{label}</Text>
    </Pressable>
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
  emptyBox: { margin: 20, marginTop: 32, borderWidth: 1, borderColor: colors.border },
  group: { paddingHorizontal: 20, paddingTop: 20 },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 8 },
  store: { fontSize: 13, fontWeight: '600', color: colors.text },
  line: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  thumb: { width: 84, height: 100 },
  name: { color: colors.text, fontSize: 15, fontWeight: '500', lineHeight: 20 },
  muted: { color: colors.textMuted, fontSize: 13 },
  issue: { color: colors.danger, fontSize: 13 },
  qtyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
  },
  qty: { minWidth: 24, textAlign: 'center', fontSize: 15, fontWeight: '600', color: colors.text },
  stepper: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  stepperText: { fontSize: 18, color: colors.text, fontWeight: '600' },
  lineTotal: { fontSize: 15, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  remove: { fontSize: 13, color: colors.textMuted, textDecorationLine: 'underline' },
  notice: { marginHorizontal: 20, marginTop: 20, padding: 14, backgroundColor: colors.surfaceWarm },
  noticeText: { fontSize: 13, color: colors.warning, lineHeight: 19 },
  footer: {
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 8,
  },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { fontSize: 14, color: colors.textMuted },
  sumValue: { fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  total: { fontSize: 16, fontWeight: '600', color: colors.text },
  vat: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
});
