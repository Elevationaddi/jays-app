import type {
  BrandView,
  CategoryView,
  ProductFacets,
  ProductSort,
  PublicProductListItem,
} from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { ArrowLeft, ChevronDown, Search, SlidersHorizontal } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  ChipRow,
  Cta,
  DirIcon,
  EmptyState,
  Eyebrow,
  ListRow,
  Sheet,
  SkeletonList,
  Toggle,
  HiddenHeading,
  TAP,
} from '../components/joie';
import { Text, TextInput } from '../components/Text';
import { gridStyle, ProductCard } from '../components/ProductCard';
import { Tabs } from '../components/Tabs';
import { Banner, Button, Field, Screen } from '../components/ui';
import { SponsoredStrip } from '../components/Sponsored';
import { useApp } from '../context';
import type { SearchFilters } from '../state';

const SORTS: ProductSort[] = ['newest', 'popular', 'rating', 'discount', 'price_asc', 'price_desc'];
const PAGE = 20;

/** "12.50" to fils; blank or unreadable is no limit. */
function toFils(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}
const toAed = (fils: number | undefined) => (fils === undefined ? '' : String(fils / 100));

/**
 * /shop/search (C-03, approved JOIE layout): text search over product titles and brands, with category, brand, price, stock,
 * sale and rating filters in a bottom sheet, and six sorts. Counts come from the server.
 */
export function SearchScreen() {
  const { state, api, dispatch, tr, rtl, emirateName } = useApp();
  const f = state.search;
  const [text, setText] = useState(f.q ?? '');
  const [min, setMin] = useState(toAed(f.minPriceFils));
  const [max, setMax] = useState(toAed(f.maxPriceFils));
  const [allCategories, setAllCategories] = useState<CategoryView[]>([]);
  const [brands, setBrands] = useState<BrandView[]>([]);
  const categories = allCategories.filter((x) => x.depth === 0);
  const [facets, setFacets] = useState<ProductFacets | null>(null);
  const [items, setItems] = useState<PublicProductListItem[] | 'loading' | 'error'>('loading');
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const set = (patch: Partial<SearchFilters>) =>
    dispatch({ type: 'search', filters: { ...f, ...patch } });
  const params = {
    q: f.q,
    category: f.category,
    brand: f.brand,
    onSale: f.onSale || undefined,
    availability: f.inStock ? ('in_stock' as const) : undefined,
    minRating: f.minRating,
    minPriceFils: f.minPriceFils,
    maxPriceFils: f.maxPriceFils,
  };
  const key = JSON.stringify([params, f.sort]);

  useEffect(() => {
    api
      .categories('shop')
      .then((c) => setAllCategories(c.items))
      .catch(() => setAllCategories([]));
    api
      .brands()
      .then((b) => setBrands(b.items))
      .catch(() => setBrands([]));
  }, [api]);

  // Category and brand pages are this screen with that filter: the title names it, and a
  // category lists its subcategories (and a subcategory its siblings) to narrow down.
  const current = allCategories.find((c) => c.id === f.category) ?? null;
  const parent = current?.parentId
    ? (allCategories.find((c) => c.id === current.parentId) ?? null)
    : current;
  const subcategories = parent ? allCategories.filter((c) => c.parentId === parent.id) : [];
  const brand = brands.find((b) => b.id === f.brand) ?? null;
  const heading = current
    ? current.name[state.locale]
    : brand && !f.q
      ? brand.name[state.locale]
      : tr('search.title');

  useEffect(() => {
    let cancelled = false;
    setItems('loading');
    Promise.all([
      api.products({ ...params, sort: f.sort ?? 'newest', limit: PAGE }),
      api.productFacets(params),
    ])
      .then(([page, counts]) => {
        if (cancelled) return;
        setItems(page.items);
        setCursor(page.nextCursor);
        setFacets(counts);
      })
      .catch(() => !cancelled && setItems('error'));
    return () => {
      cancelled = true;
    };
  }, [api, key, attempt]);

  async function loadMore() {
    if (!cursor || typeof items !== 'object') return;
    setMore(true);
    try {
      const page = await api.products({ ...params, sort: f.sort ?? 'newest', limit: PAGE, cursor });
      setItems([...items, ...page.items]);
      setCursor(page.nextCursor);
    } catch {
      setAttempt((n) => n + 1);
    } finally {
      setMore(false);
    }
  }

  const applyText = () => set({ q: text.trim() || undefined });
  const [sheet, setSheet] = useState<'filters' | 'sort' | null>(null);
  const activeFilters =
    [f.brand, f.onSale, f.inStock, f.minRating].filter(Boolean).length +
    (f.minPriceFils !== undefined || f.maxPriceFils !== undefined ? 1 : 0);
  const clearFilters = () => {
    setMin('');
    setMax('');
    dispatch({
      type: 'search',
      filters: { q: f.q, category: f.category, ...(f.sort ? { sort: f.sort } : {}) },
    });
  };
  const count = facets?.total ?? (typeof items === 'object' ? items.length : 0);

  return (
    <Screen bleed footer={<Tabs />}>
      <HiddenHeading>{tr('search.title')}</HiddenHeading>
      {/* C-03: back arrow and the live search field outlined in rosewood. */}
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('store.back')}
          onPress={() => dispatch({ type: 'navigate', route: '/shop' })}
          hitSlop={10}
          style={TAP}
        >
          <DirIcon Icon={ArrowLeft} size={22} />
        </Pressable>
        <View style={styles.field}>
          <Search size={18} color={colors.textMuted} strokeWidth={1.5} />
          <TextInput
            accessibilityLabel={tr('search.query')}
            value={text}
            onChangeText={setText}
            onSubmitEditing={applyText}
            returnKeyType="search"
            maxLength={100}
            placeholder={heading === tr('search.title') ? tr('joie.search.allProducts') : heading}
            placeholderTextColor={colors.text}
            style={[styles.input, { textAlign: rtl ? 'right' : 'left' }]}
          />
          {text || f.q ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setText('');
                set({ q: undefined });
              }}
              hitSlop={10}
              style={TAP}
            >
              <Text style={styles.clear}>{tr('joie.search.clear')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => setSheet('filters')}
          style={({ pressed }) => [styles.filterChip, pressed && { opacity: 0.85 }]}
        >
          <SlidersHorizontal size={16} color={colors.text} strokeWidth={1.5} />
          <Text style={styles.chipText}>
            {activeFilters
              ? tr('joie.search.filtersCount', { count: activeFilters })
              : tr('search.filters')}
          </Text>
        </Pressable>
        {[
          { id: 'all', label: tr('joie.home.all') },
          ...categories.map((c) => ({ id: c.id, label: c.name[state.locale] })),
        ].map((c) => {
          const on = (parent?.id ?? 'all') === c.id;
          return (
            <Pressable
              key={c.id}
              accessibilityRole="radio"
              aria-checked={on}
              onPress={() => set({ category: c.id === 'all' ? undefined : c.id })}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && { color: colors.onAccent }]}>{c.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {subcategories.length > 0 && parent ? (
        <View style={{ marginTop: 10 }}>
          <ChipRow
            label={tr('categories.sub')}
            value={f.category ?? parent.id}
            onChange={(c) => set({ category: c })}
            items={[
              {
                key: parent.id,
                label: tr('categories.allIn', { name: parent.name[state.locale] }),
              },
              ...subcategories.map((c) => ({ key: c.id, label: c.name[state.locale] })),
            ]}
          />
        </View>
      ) : null}

      {f.q && f.q.trim().length >= 2 ? (
        <View style={{ marginHorizontal: 20 }}>
          <SponsoredStrip
            query={{
              surface: 'search',
              mode: 'shop',
              q: f.q.trim(),
              ...(state.emirate ? { emirate: state.emirate } : {}),
            }}
          />
        </View>
      ) : f.category ? (
        <View style={{ marginHorizontal: 20 }}>
          <SponsoredStrip query={{ surface: 'category', mode: 'shop', categoryId: f.category }} />
        </View>
      ) : null}
      <View style={styles.meta}>
        <Text style={styles.metaText} accessibilityLiveRegion="polite">
          {[tr('joie.search.results', { count }), emirateName].filter(Boolean).join(' · ')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={tr('search.sort')}
          onPress={() => setSheet('sort')}
          style={[TAP, styles.sort]}
          hitSlop={8}
        >
          <Text style={styles.sortText}>{tr(`search.sort.${f.sort ?? 'newest'}`)}</Text>
          <ChevronDown size={14} color={colors.text} strokeWidth={1.5} />
        </Pressable>
      </View>

      {items === 'loading' ? (
        <View style={{ marginTop: 14 }}>
          <SkeletonList />
        </View>
      ) : items === 'error' ? (
        <View style={{ paddingHorizontal: 20, marginTop: 14 }}>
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
      ) : items.length === 0 ? (
        <EmptyState
          title={tr('search.empty')}
          action={
            activeFilters ? (
              <Cta tone="outline" label={tr('joie.search.clearAll')} onPress={clearFilters} />
            ) : undefined
          }
        />
      ) : (
        <>
          <View style={[gridStyle, styles.grid]}>
            {items.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </View>
          {cursor ? (
            <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
              <Cta
                tone="outline"
                label={tr('search.more')}
                busy={more}
                onPress={() => void loadMore()}
              />
            </View>
          ) : null}
        </>
      )}

      <Sheet open={sheet === 'sort'} onClose={() => setSheet(null)} title={tr('search.sort')}>
        <View accessibilityRole="radiogroup">
          {SORTS.map((x) => (
            <ListRow
              key={x}
              label={tr(`search.sort.${x}`)}
              value={(f.sort ?? 'newest') === x ? '✓' : undefined}
              onPress={() => {
                set({ sort: x });
                setSheet(null);
              }}
            />
          ))}
        </View>
      </Sheet>

      <Sheet
        open={sheet === 'filters'}
        onClose={() => setSheet(null)}
        title={tr('search.filters')}
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Cta
              tone="outline"
              style={{ flex: 1 }}
              label={tr('joie.search.clearAll')}
              onPress={clearFilters}
            />
            <Cta
              style={{ flex: 1 }}
              label={tr('joie.search.showResults')}
              onPress={() => {
                set({ minPriceFils: toFils(min), maxPriceFils: toFils(max) });
                setSheet(null);
              }}
            />
          </View>
        }
      >
        <Eyebrow>{tr('joie.search.price')}</Eyebrow>
        <View style={styles.priceRow}>
          <View style={{ flex: 1 }}>
            <Field
              label={tr('search.minPrice')}
              value={min}
              onChangeText={setMin}
              keyboardType="decimal-pad"
              ltr
              placeholder={facets && facets.priceMinFils !== null ? toAed(facets.priceMinFils) : ''}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label={tr('search.maxPrice')}
              value={max}
              onChangeText={setMax}
              keyboardType="decimal-pad"
              ltr
              placeholder={facets && facets.priceMaxFils !== null ? toAed(facets.priceMaxFils) : ''}
            />
          </View>
        </View>
        <Toggle
          label={tr('search.inStock')}
          value={Boolean(f.inStock)}
          onChange={(v) => set({ inStock: v || undefined })}
        />
        <Toggle
          label={facets ? `${tr('search.onSale')} (${facets.onSaleCount})` : tr('search.onSale')}
          value={Boolean(f.onSale)}
          onChange={(v) => set({ onSale: v || undefined })}
        />
        <Toggle
          label={tr('search.fourStars')}
          value={f.minRating === 4}
          onChange={(v) => set({ minRating: v ? 4 : undefined })}
        />
        {facets && (facets.brands.length > 0 || f.brand) ? (
          <>
            <Eyebrow>{tr('joie.search.store')}</Eyebrow>
            <ChipRow
              wrap
              label={tr('search.brand')}
              value={f.brand ?? 'all'}
              onChange={(b) => set({ brand: b === 'all' ? undefined : b })}
              items={[
                { key: 'all', label: tr('search.allBrands') },
                ...facets.brands.map((b) => ({
                  key: b.id,
                  label: `${b.name[state.locale]} (${b.count})`,
                })),
              ]}
            />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  field: {
    flex: 1,
    height: 44,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  input: { flex: 1, fontSize: 15, color: colors.text, height: 40 },
  clear: { fontSize: 13, color: colors.textMuted },
  chips: { paddingHorizontal: 20, gap: 8, marginTop: 14 },
  filterChip: {
    height: 40,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chip: {
    height: 40,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontSize: 14, fontWeight: '500', color: colors.text },
  meta: {
    marginHorizontal: 20,
    marginTop: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaText: { fontSize: 13, color: colors.textMuted },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  sortText: { fontSize: 13, fontWeight: '600', color: colors.text },
  grid: { marginTop: 14, paddingHorizontal: 20 },
  priceRow: { flexDirection: 'row', gap: 12 },
});
