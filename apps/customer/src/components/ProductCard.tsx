import type { PublicProduct, PublicProductListItem } from '@jays/contracts';
import { colors } from '@jays/ui';
import { useId } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { ImageSlot } from './joie';
import { Text } from './Text';
import { useApp } from '../context';
import { money } from '../format';
import { Heart } from './Heart';
import { productCardLabel } from '../a11y-labels';

/** The tile view of a product detail (recently viewed products are fetched one by one). */
export function toListItem(p: PublicProduct): PublicProductListItem {
  const prices = p.variants.map((v) => v.priceFils);
  const cheapest = [...p.variants].sort((a, b) => a.priceFils - b.priceFils)[0];
  const discounts = p.variants.map((v) => v.discountPercent ?? 0);
  const best = Math.max(0, ...discounts);
  return {
    id: p.id,
    title: p.title,
    brand: p.brand,
    store: p.store,
    categoryId: p.categoryId,
    imageUrl: p.images[0] ?? null,
    priceFromFils: prices.length ? Math.min(...prices) : 0,
    priceToFils: prices.length ? Math.max(...prices) : 0,
    compareAtFils: cheapest?.compareAtFils ?? null,
    discountPercent: best > 0 ? best : null,
    rating: p.rating,
    currency: 'AED',
    inStock: p.inStock,
    publishedAt: p.publishedAt,
  };
}

/** Stars and review count, e.g. "★ 4.6 (12)". */
export function RatingLine({
  rating,
  large,
}: {
  rating: { average: number; count: number } | null;
  large?: boolean;
}) {
  const { state, tr } = useApp();
  if (!rating) return null;
  const average = rating.average.toLocaleString(state.locale === 'ar' ? 'ar-AE' : 'en-AE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <Text
      style={[styles.rating, large && { fontSize: 16 }]}
      accessibilityLabel={tr('rating.label', { average, count: rating.count })}
    >
      ★ {average} <Text style={styles.muted}>({rating.count})</Text>
    </Text>
  );
}

/**
 * A product tile (JOIE design C-02/C-03): 4:5 image with the wishlist heart and a sold-out tag,
 * brand in small capitals, title, price and the struck-through was-price.
 */
export function ProductCard({
  product,
  compact,
  style,
}: {
  product: PublicProductListItem;
  /** The 130 pt square tile of the "Trending now" rail. */
  compact?: boolean;
  /** Overrides the grid width, e.g. inside a wishlist cell. */
  style?: ViewStyle;
}) {
  const { state, dispatch, tr } = useApp();
  const price =
    product.priceFromFils === product.priceToFils
      ? money(product.priceFromFils, state.locale)
      : tr('products.priceFrom', { price: money(product.priceFromFils, state.locale) });
  const title = product.title[state.locale];
  const was = product.compareAtFils ? money(product.compareAtFils, state.locale) : null;
  const open = () => dispatch({ type: 'openProduct', productId: product.id });
  const brand = (product.brand?.name ?? product.store.name)[state.locale];
  const wasText = was ? tr('sale.wasLabel', { price: was }) : null;
  const wasId = `was-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const label = productCardLabel({ title, price });
  // The name repeats the struck-through price exactly as shown (WCAG 2.5.3, F-BUG-014); the
  // spoken "was" comes as the description: a hidden element on web, the hint on phones.
  const fullLabel = productCardLabel({
    soldOut: product.inStock ? null : tr('joie.product.soldOut'),
    brand,
    title,
    price,
    was,
  });
  const wasA11y = wasText
    ? Platform.OS === 'web'
      ? { 'aria-describedby': wasId }
      : { accessibilityHint: wasText }
    : {};
  if (compact)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={open}
        style={({ pressed }) => [styles.compact, pressed && { opacity: 0.85 }]}
      >
        <ImageSlot uri={product.imageUrl} aspect={1} tone="sunken" />
        <Text style={styles.compactTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.compactPrice, styles.ltr]}>{price}</Text>
      </Pressable>
    );
  return (
    <View style={[styles.card, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={fullLabel}
        {...wasA11y}
        onPress={open}
        style={({ pressed }) => [{ gap: 6 }, pressed && { opacity: 0.85 }]}
      >
        <ImageSlot uri={product.imageUrl} aspect={4 / 5} tone="sunken">
          {!product.inStock ? (
            <View style={styles.soldOut}>
              <Text style={styles.soldOutText}>{tr('joie.product.soldOut')}</Text>
            </View>
          ) : null}
        </ImageSlot>
        <Text style={styles.brand} numberOfLines={1}>
          {brand}
        </Text>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.price, styles.ltr]}>
          {price}
          {was ? <Text style={styles.was}> {was}</Text> : null}
        </Text>
        {wasText && Platform.OS === 'web' ? (
          <Text nativeID={wasId} style={styles.hidden}>
            {wasText}
          </Text>
        ) : null}
      </Pressable>
      <View style={styles.heart}>
        <Heart productId={product.id} title={title} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '47.5%', maxWidth: 260 },
  brand: {
    color: colors.textMuted,
    fontSize: 11,
    letterSpacing: 0.44,
    textTransform: 'uppercase',
  },
  title: { color: colors.text, fontSize: 14, fontWeight: '500', lineHeight: 18 },
  rating: { color: colors.text, fontSize: 13, fontWeight: '600' },
  muted: { color: colors.textMuted, fontWeight: '400' },
  price: { color: colors.text, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  ltr: { writingDirection: 'ltr' },
  hidden: { display: 'none' },
  was: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '400',
    textDecorationLine: 'line-through',
  },
  soldOut: {
    position: 'absolute',
    bottom: 8,
    start: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  soldOutText: { fontSize: 11, fontWeight: '600', color: colors.text },
  heart: { position: 'absolute', top: -4, end: -4 },
  compact: { width: 130, gap: 6 },
  compactTitle: { color: colors.text, fontSize: 13, fontWeight: '500', lineHeight: 17 },
  compactPrice: { color: colors.text, fontSize: 13, fontWeight: '600' },
});

export const gridStyle = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 20 },
}).grid;
