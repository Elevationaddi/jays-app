import type { PublicProduct, PublicProductListItem, ReviewSummary } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { ArrowLeft, Minus, Plus } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { DISPLAY, Text } from '../components/Text';
import { Heart } from '../components/Heart';
import { BackHeader, Cta, DirIcon, Eyebrow, ImageSlot, Skeleton, TAP } from '../components/joie';
import { ProductCard } from '../components/ProductCard';
import { SponsoredStrip } from '../components/Sponsored';
import { Banner, Screen } from '../components/ui';
import { FALLBACK_EMIRATES } from '../location';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { money } from '../format';

/**
 * Product detail (C-05, approved JOIE layout): live, approved content only. Stock shown is a yes/no (plus "only a few left"):
 * nothing is held until the order is placed, so the screen never promises a count.
 */
export function ProductScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [product, setProduct] = useState<PublicProduct | 'loading' | 'error'>('loading');
  const [variantId, setVariantId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { width: windowWidth } = useWindowDimensions();
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [related, setRelated] = useState<PublicProductListItem[]>([]);
  const [reviews, setReviews] = useState<ReviewSummary | null>(null);
  const [alerts, setAlerts] = useState<string[]>([]);
  const [alerting, setAlerting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRelated([]);
    setReviews(null);
    if (!state.productId) return;
    api
      .relatedProducts(state.productId)
      .then((r) => !cancelled && setRelated(r.items))
      .catch(() => undefined);
    api
      .productReviews(state.productId, { limit: 3 })
      .then((r) => !cancelled && setReviews(r))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, state.productId]);

  const signedIn = Boolean(state.session);
  useEffect(() => {
    if (!signedIn) return setAlerts([]);
    let cancelled = false;
    api
      .stockAlerts()
      .then((a) => !cancelled && setAlerts(a.items.map((i) => i.variantId)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, signedIn]);

  useEffect(() => {
    let cancelled = false;
    setProduct('loading');
    if (!state.productId) return setProduct('error');
    api
      .product(state.productId)
      .then((p) => {
        if (cancelled) return;
        setProduct(p);
        setVariantId((p.variants.find((v) => v.inStock) ?? p.variants[0])?.id ?? null);
      })
      .catch(() => !cancelled && setProduct('error'));
    return () => {
      cancelled = true;
    };
  }, [api, state.productId]);

  const variant =
    typeof product === 'object' ? product.variants.find((v) => v.id === variantId) : undefined;

  /** Back-in-stock alert for the selected sold-out option. */
  async function toggleAlert() {
    if (!variant) return;
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/shop/product' });
      return;
    }
    setAlerting(true);
    setNotice(null);
    try {
      const watching = alerts.includes(variant.id);
      const next = watching
        ? await api.removeStockAlert(variant.id)
        : await api.addStockAlert(variant.id);
      setAlerts(next.items.map((i) => i.variantId));
      setNotice({ kind: 'info', text: tr(watching ? 'alert.removed' : 'alert.added') });
    } catch (error) {
      setNotice({ kind: 'error', text: tr(errorKey(error).key) });
    } finally {
      setAlerting(false);
    }
  }

  async function add() {
    if (!variant) return;
    setAdding(true);
    setNotice(null);
    try {
      const cart = await api.cart(state.cartToken);
      const existing = cart.groups.flatMap((g) => g.lines).find((l) => l.variantId === variant.id);
      const next = await api.putCartItem(
        variant.id,
        (existing?.qty ?? 0) + 1,
        cart.cartToken ?? state.cartToken,
      );
      dispatch({ type: 'cart', cartToken: next.cartToken ?? null, count: next.itemCount });
      setNotice({ kind: 'info', text: tr('shop.added') });
    } catch (error) {
      setNotice({ kind: 'error', text: tr(errorKey(error).key) });
    } finally {
      setAdding(false);
    }
  }

  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [more, setMore] = useState<PublicProductListItem[]>([]);
  const storeId = typeof product === 'object' ? product.store.id : null;
  useEffect(() => {
    if (!storeId) return setMore([]);
    let cancelled = false;
    api
      .products({ store: storeId, limit: 10 })
      .then((r) => !cancelled && setMore(r.items.filter((p) => p.id !== state.productId)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, storeId, state.productId]);

  const back = () => dispatch({ type: 'navigate', route: '/shop' });
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const alertOn = variant ? alerts.includes(variant.id) : false;

  const footer =
    typeof product === 'object' && variant ? (
      <View style={styles.footer}>
        {notice ? <Banner kind={notice.kind}>{notice.text}</Banner> : null}
        {notice?.kind === 'info' && notice.text === tr('shop.added') ? (
          <Cta
            tone="outline"
            label={tr('joie.product.viewBasket')}
            onPress={() => dispatch({ type: 'navigate', route: '/cart' })}
          />
        ) : null}
        {variant.inStock ? (
          <Cta
            label={tr('joie.product.addToBasket', {
              price: money(variant.priceFils, state.locale),
            })}
            onPress={() => void add()}
            busy={adding}
          />
        ) : (
          <Cta
            tone={alertOn ? 'outline' : 'dark'}
            label={tr(alertOn ? 'alert.cancel' : 'alert.notifyMe')}
            onPress={() => void toggleAlert()}
            busy={alerting}
          />
        )}
      </View>
    ) : undefined;

  if (product === 'loading' || product === 'error')
    return (
      <Screen bleed>
        <BackHeader onBack={back} />
        {product === 'loading' ? (
          <View role="progressbar" accessibilityLabel={tr('common.loading')}>
            <Skeleton style={{ width: '100%', aspectRatio: 390 / 420, maxHeight: 560 }} />
            <View style={{ padding: 20, gap: 10 }}>
              <Skeleton style={{ height: 14, width: '40%' }} />
              <Skeleton style={{ height: 28, width: '80%' }} />
              <Skeleton style={{ height: 20, width: '30%' }} />
            </View>
          </View>
        ) : (
          <View style={{ padding: 20 }}>
            <Banner kind="error">{tr('store.loadError')}</Banner>
          </View>
        )}
      </Screen>
    );

  const images = product.images.length ? product.images : [null];
  const zone =
    product.delivery.find((z) => z.emirate === state.emirate) ?? product.delivery[0] ?? null;
  const emirateLabel = (code: string) =>
    FALLBACK_EMIRATES.find((e) => e.code === code)?.name[state.locale] ?? code;

  return (
    <Screen bleed footer={footer}>
      {/* C-05: full-bleed gallery with floating back and wishlist buttons and page marks. */}
      <View>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) =>
            setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, windowWidth)))
          }
          scrollEventThrottle={16}
        >
          {images.map((uri, i) => (
            <ImageSlot
              key={uri ?? i}
              uri={uri}
              tone="sunken"
              style={{ width: windowWidth, aspectRatio: 390 / 420, maxHeight: 560 }}
            />
          ))}
        </ScrollView>
        <View style={styles.floating}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('store.back')}
            onPress={back}
            style={styles.disc}
          >
            <DirIcon Icon={ArrowLeft} size={20} />
          </Pressable>
          <Heart
            productId={product.id}
            title={product.title[state.locale]}
            size="large"
            onError={(text) => setNotice({ kind: 'error', text })}
          />
        </View>
        {images.length > 1 ? (
          <View
            style={styles.dots}
            accessibilityLabel={tr('joie.product.gallery', {
              index: page + 1,
              count: images.length,
            })}
          >
            {images.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  {
                    width: i === page ? 16 : 8,
                    backgroundColor: i === page ? colors.ink : colors.borderStrong,
                  },
                ]}
              />
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.head}>
        <View style={styles.storeRow}>
          <Pressable
            accessibilityRole="link"
            onPress={() => dispatch({ type: 'openStore', mode: 'shop', storeId: product.store.id })}
            hitSlop={8}
            style={[TAP, { flexShrink: 1 }]}
          >
            <Text style={styles.storeName} numberOfLines={1}>
              {(product.brand?.name ?? product.store.name)[state.locale]}
            </Text>
          </Pressable>
          {variant ? (
            <Text
              style={[
                styles.stock,
                {
                  color: !variant.inStock
                    ? colors.danger
                    : variant.lowStock
                      ? colors.warning
                      : colors.success,
                },
              ]}
            >
              {!variant.inStock
                ? tr('joie.product.soldOut')
                : variant.lowStock
                  ? tr('shop.lowStock')
                  : tr('joie.product.inStock')}
            </Text>
          ) : null}
        </View>
        <Text accessibilityRole="header" aria-level={1} style={styles.title}>
          {product.title[state.locale]}
        </Text>
        {product.brand ? (
          <Text style={styles.meta}>
            {tr('shop.by', { store: product.store.name[state.locale] })}
          </Text>
        ) : null}
        {product.rating ? (
          <Text style={styles.meta}>
            <Text style={styles.strong}>{product.rating.average.toFixed(1)}</Text> ·{' '}
            {tr('joie.product.reviewsCount', { count: product.rating.count })}
          </Text>
        ) : null}
        {variant ? (
          <Text style={styles.price}>
            <Text style={variant.compareAtFils ? { color: colors.danger } : null}>
              {money(variant.priceFils, state.locale)}
            </Text>
            {variant.compareAtFils ? (
              <Text
                style={styles.was}
                accessibilityLabel={tr('sale.wasLabel', {
                  price: money(variant.compareAtFils, state.locale),
                })}
              >
                {' '}
                {money(variant.compareAtFils, state.locale)}
              </Text>
            ) : null}
            <Text style={styles.vat}> {tr('joie.product.inclVat')}</Text>
          </Text>
        ) : null}
      </View>

      {product.variants.length > 1 ? (
        <View style={styles.variantsBlock}>
          <Eyebrow>{tr('joie.product.option')}</Eyebrow>
          <View style={styles.variants} accessibilityRole="radiogroup">
            {product.variants.map((v) => {
              const selected = v.id === variantId;
              return (
                <Pressable
                  key={v.id}
                  accessibilityRole="radio"
                  aria-checked={selected}
                  aria-disabled={!v.inStock}
                  onPress={() => setVariantId(v.id)}
                  style={[styles.variant, selected && styles.variantOn]}
                >
                  <Text
                    style={[
                      styles.variantText,
                      selected && { color: colors.onAccent },
                      !v.inStock && !selected && styles.struck,
                    ]}
                  >
                    {v.name[state.locale]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {variant && !variant.inStock ? (
            <Text style={styles.oos}>
              {tr('joie.product.oos', { option: variant.name[state.locale] })} ·{' '}
              <Text style={styles.link} onPress={() => void toggleAlert()}>
                {alertOn ? tr('alert.cancel') : tr('joie.product.notifyBack')}
              </Text>
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.accordions}>
        <Accordion
          label={tr('joie.product.description')}
          open={open.desc !== false}
          onToggle={() => setOpen((o) => ({ ...o, desc: o.desc === false }))}
        >
          <Text style={styles.body}>{product.description[state.locale]}</Text>
          <Text style={[styles.body, { marginTop: 8 }]}>{tr('shop.stockNote')}</Text>
        </Accordion>
        <Accordion
          label={
            zone
              ? tr('joie.product.deliveryRow', {
                  emirate: emirateLabel(zone.emirate),
                  min: zone.minDays,
                  max: zone.maxDays,
                  fee: zone.feeFils ? money(zone.feeFils, state.locale) : tr('money.free'),
                })
              : tr('shop.delivery')
          }
          open={Boolean(open.delivery)}
          onToggle={() => toggle('delivery')}
        >
          {product.delivery.map((z) => (
            <Text key={z.emirate} style={styles.body}>
              {tr('shop.deliveryTo', {
                emirate: emirateLabel(z.emirate),
                fee: z.feeFils ? money(z.feeFils, state.locale) : tr('money.free'),
                min: z.minDays,
                max: z.maxDays,
              })}
            </Text>
          ))}
        </Accordion>
        <Accordion
          label={
            product.returns.returnable
              ? tr('joie.product.returnsRow', { days: product.returns.windowDays })
              : tr('joie.product.noReturns')
          }
          open={Boolean(open.returns)}
          onToggle={() => toggle('returns')}
        >
          <Text style={styles.body}>
            {product.returns.returnable
              ? tr('returns.policy', { days: product.returns.windowDays })
              : tr('returns.notReturnable')}
          </Text>
          {product.returns.note?.[state.locale] ? (
            <Text style={styles.body}>{product.returns.note[state.locale]}</Text>
          ) : null}
        </Accordion>
      </View>

      <View style={styles.block}>
        <View style={styles.sectionRow}>
          <Text accessibilityRole="header" aria-level={2} style={styles.section}>
            {reviews && reviews.count
              ? tr('product.reviewsTitle', { count: reviews.count })
              : tr('joie.product.reviews')}
          </Text>
          {state.session ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => dispatch({ type: 'navigate', route: '/orders' })}
              hitSlop={8}
              style={TAP}
            >
              <Text style={styles.link}>{tr('joie.product.writeReview')}</Text>
            </Pressable>
          ) : null}
        </View>
        {reviews && reviews.count > 0 ? (
          reviews.items.map((r) => (
            <View key={r.id} style={styles.review}>
              <View style={styles.reviewHead}>
                <Text style={styles.strong}>{r.author ?? ''}</Text>
              </View>
              <Text
                style={styles.stars}
                accessibilityLabel={tr('rating.stars', { rating: r.rating })}
              >
                {'★'.repeat(r.rating)}
                {'☆'.repeat(5 - r.rating)}
              </Text>
              {r.body ? <Text style={styles.reviewBody}>{r.body}</Text> : null}
              {r.reply ? (
                <View style={styles.reply}>
                  <Text style={styles.replyText}>
                    <Text style={styles.strong}>{product.store.name[state.locale]}: </Text>
                    {r.reply.body}
                  </Text>
                </View>
              ) : null}
            </View>
          ))
        ) : (
          <Text style={styles.meta}>{tr('joie.product.reviewsCount', { count: 0 })}</Text>
        )}
      </View>

      {more.length ? (
        <View style={styles.block}>
          <Text accessibilityRole="header" aria-level={2} style={styles.section}>
            {tr('joie.product.moreFrom', { store: product.store.name[state.locale] })}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12 }}
          >
            {more.map((p) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {related.length ? (
        <View style={styles.block}>
          <Text accessibilityRole="header" aria-level={2} style={styles.section}>
            {tr('shop.related')}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12 }}
          >
            {related.map((p) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View style={styles.block}>
        <SponsoredStrip
          flush
          query={{ surface: 'recommendations', mode: 'shop', excludeBusinessId: product.store.id }}
        />
      </View>
    </Screen>
  );
}

/** A disclosure row with a plus / minus, as the design's description, delivery and returns rows. */
function Accordion({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.acc}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        onPress={onToggle}
        style={styles.accHead}
      >
        <Text style={styles.accLabel}>{label}</Text>
        {open ? (
          <Minus size={18} color={colors.text} strokeWidth={1.5} />
        ) : (
          <Plus size={18} color={colors.text} strokeWidth={1.5} />
        )}
      </Pressable>
      {open ? <View style={styles.accBody}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  floating: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  disc: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { position: 'absolute', bottom: 16, end: 20, flexDirection: 'row', gap: 5 },
  dot: { height: 2 },
  head: { paddingHorizontal: 20, paddingTop: 18, gap: 6 },
  storeRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
  storeName: {
    fontSize: 12,
    color: colors.textMuted,
    letterSpacing: 0.72,
    textTransform: 'uppercase',
    textDecorationLine: 'underline',
  },
  stock: { fontSize: 12, fontWeight: '600' },
  title: {
    fontFamily: DISPLAY,
    fontSize: 28,
    lineHeight: 31,
    fontWeight: '500',
    color: colors.text,
  },
  meta: { fontSize: 13, color: colors.textMuted },
  strong: { color: colors.text, fontWeight: '600' },
  price: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.text,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  was: {
    fontSize: 14,
    fontWeight: '400',
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  vat: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
  variantsBlock: { paddingHorizontal: 20, paddingTop: 18, gap: 10 },
  variants: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  variant: {
    minHeight: 42,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  variantOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  variantText: { color: colors.text, fontSize: 14, fontWeight: '500' },
  struck: { textDecorationLine: 'line-through', color: colors.textMuted },
  oos: { fontSize: 12, color: colors.textMuted },
  link: { color: colors.accent, fontWeight: '600', fontSize: 13 },
  accordions: {
    marginHorizontal: 20,
    marginTop: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  acc: { borderBottomWidth: 1, borderBottomColor: colors.border },
  accHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    minHeight: 50,
  },
  accLabel: { flex: 1, fontSize: 15, color: colors.text },
  accBody: { paddingBottom: 14, gap: 6 },
  body: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  block: { paddingHorizontal: 20, paddingTop: 22, gap: 12 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  section: { fontFamily: DISPLAY, fontSize: 22, fontWeight: '500', color: colors.text },
  review: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, gap: 4 },
  reviewHead: { flexDirection: 'row', justifyContent: 'space-between' },
  stars: { color: colors.accent, letterSpacing: 2, fontSize: 13 },
  reviewBody: { fontSize: 14, lineHeight: 21, color: colors.text },
  reply: { marginTop: 6, padding: 12, backgroundColor: colors.surfaceSunken },
  replyText: { fontSize: 13, lineHeight: 19, color: colors.text },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
