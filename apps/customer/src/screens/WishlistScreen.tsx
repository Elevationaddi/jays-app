import type { Wishlist } from '@jays/contracts';
import { colors, spacing } from '@jays/ui';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Cta, DirIcon, EmptyState, Eyebrow, SkeletonList, TAP } from '../components/joie';
import { Text } from '../components/Text';
import { ProductCard } from '../components/ProductCard';
import { Tabs } from '../components/Tabs';
import { Banner, Button, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';

/** /wishlist: saved products. Ones no longer on sale stay listed until removed. */
export function WishlistScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [list, setList] = useState<Wishlist | 'loading' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/wishlist' });
      return;
    }
    let cancelled = false;
    setList('loading');
    api
      .wishlist()
      .then((w) => {
        if (cancelled) return;
        setList(w);
        dispatch({ type: 'wishlist', productIds: w.items.map((i) => i.productId) });
      })
      .catch(() => !cancelled && setList('error'));
    return () => {
      cancelled = true;
    };
  }, [api, dispatch, state.session, attempt]);

  // Hearts on the cards change the saved ids; keep this list in step without refetching.
  const shown =
    typeof list === 'object' && state.wishlist
      ? list.items.filter((i) => state.wishlist?.includes(i.productId))
      : typeof list === 'object'
        ? list.items
        : [];

  async function remove(productId: string) {
    setError(null);
    try {
      const w = await api.removeFromWishlist(productId);
      setList(w);
      dispatch({ type: 'wishlist', productIds: w.items.map((i) => i.productId) });
    } catch (e) {
      setError(tr(errorKey(e).key));
    }
  }

  // "Add to basket" (C-06): a product with one option in stock goes straight in; otherwise the
  // product page opens so the customer chooses (the list carries no variants).
  async function addToBasket(productId: string) {
    setError(null);
    setNotice(null);
    setAdding(productId);
    try {
      const p = await api.product(productId);
      const open = p.variants.filter((v) => v.inStock);
      if (p.variants.length !== 1 || open.length !== 1) {
        dispatch({ type: 'openProduct', productId });
        return;
      }
      const variant = open[0]!;
      const cart = await api.cart(state.cartToken);
      const existing = cart.groups.flatMap((g) => g.lines).find((l) => l.variantId === variant.id);
      const next = await api.putCartItem(
        variant.id,
        (existing?.qty ?? 0) + 1,
        cart.cartToken ?? state.cartToken,
      );
      dispatch({ type: 'cart', cartToken: next.cartToken ?? null, count: next.itemCount });
      setNotice(tr('shop.added'));
    } catch (e) {
      setError(tr(errorKey(e).key));
    } finally {
      setAdding(null);
    }
  }

  const available = shown.filter((i) => i.product);
  const gone = shown.filter((i) => !i.product);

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
        {tr('wishlist.title')}
      </Text>
      {typeof list === 'object' ? (
        <Text style={styles.count}>{tr('joie.wish.count', { count: shown.length })}</Text>
      ) : null}
      {error ? (
        <View style={styles.pad}>
          <Banner kind="error">{error}</Banner>
        </View>
      ) : null}
      {notice ? (
        <View style={styles.pad}>
          <Banner
            kind="info"
            action={
              <Button
                variant="secondary"
                label={tr('joie.product.viewBasket')}
                onPress={() => dispatch({ type: 'navigate', route: '/cart' })}
              />
            }
          >
            {notice}
          </Banner>
        </View>
      ) : null}
      {list === 'loading' ? (
        <View style={{ marginTop: 16 }}>
          <SkeletonList />
        </View>
      ) : list === 'error' ? (
        <View style={styles.pad}>
          <Banner
            kind="error"
            action={
              <Button
                variant="secondary"
                label={tr('common.retry')}
                onPress={() => setAttempt((n) => n + 1)}
              />
            }
          >
            {tr('store.loadError')}
          </Banner>
        </View>
      ) : shown.length === 0 ? (
        <EmptyState
          title={tr('joie.wish.emptyTitle')}
          body={tr('wishlist.empty')}
          action={
            <Cta
              label={tr('wishlist.browse')}
              onPress={() => dispatch({ type: 'search', filters: {} })}
            />
          }
        />
      ) : (
        <>
          <View style={styles.grid}>
            {available.map((i) =>
              i.product ? (
                <View key={i.productId} style={styles.cell}>
                  <ProductCard product={i.product} style={{ width: '100%' }} />
                  <Cta
                    tone="outline"
                    style={styles.add}
                    label={tr('joie.wish.add')}
                    busy={adding === i.productId}
                    disabled={!i.product.inStock}
                    onPress={() => void addToBasket(i.productId)}
                  />
                </View>
              ) : null,
            )}
          </View>
          {gone.length > 0 ? (
            <View style={styles.section}>
              <Eyebrow>{tr('wishlist.unavailable')}</Eyebrow>
              {gone.map((i) => (
                <View key={i.productId} style={styles.gone}>
                  <Text style={[styles.count, { paddingHorizontal: 0, flex: 1 }]}>
                    {tr('wishlist.unavailableItem')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void remove(i.productId)}
                    hitSlop={8}
                    style={TAP}
                  >
                    <Text style={styles.link}>{tr('wishlist.removeShort')}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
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
  count: { paddingHorizontal: 20, paddingTop: 4, fontSize: 14, color: colors.textMuted },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 16,
    rowGap: 20,
    paddingHorizontal: 20,
    marginTop: 16,
  },
  cell: { width: '47.5%', gap: 8 },
  add: { height: 40 },
  section: { paddingHorizontal: 20, marginTop: 24, gap: 8 },
  gone: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[1],
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  link: { fontSize: 13, fontWeight: '600', color: colors.accent, fontFamily: undefined },
});
