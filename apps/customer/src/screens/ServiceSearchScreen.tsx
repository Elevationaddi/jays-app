import type { CategoryView, PublicServiceListItem, ServiceSort } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { ArrowLeft, Search, SlidersHorizontal } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  ChipRow,
  Cta,
  DirIcon,
  EmptyState,
  Eyebrow,
  ImageSlot,
  Sheet,
  SkeletonList,
  Toggle,
  HiddenHeading,
  TAP,
} from '../components/joie';
import { Text, TextInput } from '../components/Text';
import { RatingLine } from '../components/ProductCard';
import { Tabs } from '../components/Tabs';
import { Banner, Button, Screen } from '../components/ui';
import { SponsoredStrip } from '../components/Sponsored';
import { useApp } from '../context';
import { money } from '../format';
import { currentPosition, distanceLabel } from '../position';
import type { ServiceFilters } from '../state';

const SORTS: ServiceSort[] = ['relevance', 'popular', 'rating', 'price_asc', 'price_desc'];
const NEAR_SORTS: ServiceSort[] = ['distance', ...SORTS];
const PAGE = 20;

/**
 * /services/search (C-10, approved JOIE layout; phase 8.7): bookable services across venues in the customer's emirate, by
 * text, at the venue or at home, rating, and five sorts. Tapping a result opens its booking page.
 */
export function ServiceSearchScreen() {
  const { state, api, dispatch, tr, rtl, emirateName } = useApp();
  const f = state.serviceSearch;
  const [text, setText] = useState(f.q ?? '');
  const [items, setItems] = useState<PublicServiceListItem[] | 'loading' | 'error'>('loading');
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const set = (patch: Partial<ServiceFilters>) =>
    dispatch({ type: 'searchServices', filters: { ...f, ...patch } });
  const near = f.lat !== undefined && f.lng !== undefined;
  const [locating, setLocating] = useState(false);
  const [categories, setCategories] = useState<CategoryView[]>([]);
  useEffect(() => {
    let cancelled = false;
    api
      .categories('services')
      .then((c) => !cancelled && setCategories(c.items.filter((i) => i.depth === 0)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api]);
  const categoryName = categories.find((c) => c.id === f.category)?.name[state.locale] ?? null;
  const [locationNote, setLocationNote] = useState<'denied' | 'unavailable' | null>(null);
  const params = {
    q: f.q,
    category: f.category,
    lat: f.lat,
    lng: f.lng,
    radiusKm: f.radiusKm,
    location: f.location,
    minRating: f.minRating,
    emirate: state.emirate ?? undefined,
    sort:
      f.sort === 'distance' && !near ? ('relevance' as const) : (f.sort ?? ('relevance' as const)),
  };
  const key = JSON.stringify(params);

  useEffect(() => {
    let cancelled = false;
    setItems('loading');
    api
      .searchServices({ ...params, limit: PAGE })
      .then((page) => {
        if (cancelled) return;
        setItems(page.items);
        setCursor(page.nextCursor);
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
      const page = await api.searchServices({ ...params, limit: PAGE, cursor });
      setItems([...items, ...page.items]);
      setCursor(page.nextCursor);
    } catch {
      setAttempt((n) => n + 1);
    } finally {
      setMore(false);
    }
  }

  const applyText = () => set({ q: text.trim() || undefined });

  async function useMyLocation() {
    setLocating(true);
    setLocationNote(null);
    const r = await currentPosition();
    setLocating(false);
    if (r.status === 'ok') set({ lat: r.lat, lng: r.lng, sort: 'distance' });
    else setLocationNote(r.status);
  }

  const [sheet, setSheet] = useState(false);
  const filterCount =
    [f.minRating, near ? 1 : null].filter(Boolean).length +
    (f.sort && f.sort !== 'relevance' ? 1 : 0);
  const sortLabel = tr(`serviceSearch.sort.${params.sort}`);

  return (
    <Screen bleed footer={<Tabs />}>
      <HiddenHeading>{tr('serviceSearch.title')}</HiddenHeading>
      {/* C-10: back arrow and the live search field. */}
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('store.back')}
          onPress={() => dispatch({ type: 'navigate', route: '/services' })}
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
            placeholder={categoryName ?? tr('joie.search.allServices')}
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
          onPress={() => setSheet(true)}
          style={({ pressed }) => [styles.filterChip, pressed && { opacity: 0.85 }]}
        >
          <SlidersHorizontal size={16} color={colors.text} strokeWidth={1.5} />
          <Text style={styles.chipText}>
            {filterCount
              ? tr('joie.search.filtersCount', { count: filterCount })
              : tr('search.filters')}
          </Text>
        </Pressable>
        {[
          { id: 'all', label: tr('joie.home.all') },
          ...categories.map((c) => ({ id: c.id, label: c.name[state.locale] })),
        ].map((c) => {
          const on = (f.category ?? 'all') === c.id;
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

      {/* Quick filters: where, nearby and rating, as the small tags of the design. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tags}
      >
        {(
          [
            ['venue', tr('joie.search.atVenue')],
            ['home', tr('joie.search.atHome')],
          ] as const
        ).map(([key, label]) => {
          const on = f.location === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="checkbox"
              aria-checked={on}
              onPress={() => set({ location: on ? undefined : key })}
              style={[styles.tag, on && styles.tagOn]}
            >
              <Text style={[styles.tagText, on && { color: colors.info }]}>{label}</Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="checkbox"
          aria-checked={near}
          aria-busy={locating}
          onPress={() =>
            near
              ? set({
                  lat: undefined,
                  lng: undefined,
                  radiusKm: undefined,
                  sort: f.sort === 'distance' ? undefined : f.sort,
                })
              : void useMyLocation()
          }
          style={[styles.tag, near && styles.tagOn]}
        >
          <Text style={[styles.tagText, near && { color: colors.info }]}>
            {tr('joie.search.nearMe')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="checkbox"
          aria-checked={f.minRating === 4}
          onPress={() => set({ minRating: f.minRating === 4 ? undefined : 4 })}
          style={[styles.tag, f.minRating === 4 && styles.tagOn]}
        >
          <Text style={[styles.tagText, f.minRating === 4 && { color: colors.info }]}>4+ ★</Text>
        </Pressable>
      </ScrollView>
      {locationNote ? (
        <View style={{ paddingHorizontal: 20, marginTop: 12 }}>
          <Banner kind="info">
            {tr(locationNote === 'denied' ? 'near.denied' : 'near.unavailable')}
          </Banner>
        </View>
      ) : null}

      {f.q && f.q.trim().length >= 2 ? (
        <View style={{ marginHorizontal: 20 }}>
          <SponsoredStrip
            query={{
              surface: 'search',
              mode: 'services',
              q: f.q.trim(),
              ...(state.emirate ? { emirate: state.emirate } : {}),
            }}
          />
        </View>
      ) : f.category ? (
        <View style={{ marginHorizontal: 20 }}>
          <SponsoredStrip
            query={{ surface: 'category', mode: 'services', categoryId: f.category }}
          />
        </View>
      ) : null}
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {[
          typeof items === 'object' ? tr('joie.search.results', { count: items.length }) : null,
          emirateName,
          tr('joie.search.sortedBy', { sort: sortLabel }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>

      {items === 'loading' ? (
        <View style={{ marginTop: 12 }}>
          <SkeletonList />
        </View>
      ) : items === 'error' ? (
        <View style={{ paddingHorizontal: 20, marginTop: 12 }}>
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
        <EmptyState title={tr('serviceSearch.empty')} />
      ) : (
        <View style={styles.list}>
          {items.map((x) => (
            <ServiceRow key={x.id} service={x} />
          ))}
          {cursor ? (
            <Cta
              tone="outline"
              style={{ marginTop: 16 }}
              label={tr('search.more')}
              busy={more}
              onPress={() => void loadMore()}
            />
          ) : null}
        </View>
      )}

      <Sheet open={sheet} onClose={() => setSheet(false)} title={tr('search.filters')}>
        <Eyebrow>{tr('search.sort')}</Eyebrow>
        <ChipRow
          wrap
          label={tr('search.sort')}
          value={params.sort}
          onChange={(sort) => set({ sort })}
          items={(near ? NEAR_SORTS : SORTS).map((x) => ({
            key: x,
            label: tr(`serviceSearch.sort.${x}`),
          }))}
        />
        {near ? (
          <>
            <Eyebrow>{tr('near.radius')}</Eyebrow>
            <ChipRow
              wrap
              label={tr('near.radius')}
              value={String(f.radiusKm ?? 0)}
              onChange={(v) => set({ radiusKm: v === '0' ? undefined : Number(v) })}
              items={[
                { key: '0', label: tr('near.anyDistance') },
                { key: '5', label: tr('near.withinKm', { km: 5 }) },
                { key: '10', label: tr('near.withinKm', { km: 10 }) },
                { key: '25', label: tr('near.withinKm', { km: 25 }) },
              ]}
            />
          </>
        ) : null}
        <Eyebrow>{tr('book.where')}</Eyebrow>
        <ChipRow
          wrap
          label={tr('book.where')}
          value={f.location ?? 'any'}
          onChange={(v) => set({ location: v === 'any' ? undefined : v })}
          items={[
            { key: 'any', label: tr('serviceSearch.anywhere') },
            { key: 'venue', label: tr('book.atVenue') },
            { key: 'home', label: tr('book.atHome') },
          ]}
        />
        <Toggle
          label={tr('search.fourStars')}
          value={f.minRating === 4}
          onChange={(v) => set({ minRating: v ? 4 : undefined })}
        />
        <Cta label={tr('joie.search.showResults')} onPress={() => setSheet(false)} />
      </Sheet>
    </Screen>
  );
}

/** A result row (C-10): thumbnail, service, venue and area, duration and where; price and Book. */
function ServiceRow({ service: s }: { service: PublicServiceListItem }) {
  const { state, dispatch, tr } = useApp();
  const where =
    s.locationMode === 'home'
      ? tr('joie.search.atHome')
      : s.locationMode === 'in_venue'
        ? tr('joie.search.atVenue')
        : tr('joie.search.salonOrHome');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${s.title[state.locale]}, ${s.venue.name[state.locale]}, ${money(s.priceFils, state.locale)}`}
      onPress={() => dispatch({ type: 'openService', venueId: s.venue.id, serviceId: s.id })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
    >
      <ImageSlot uri={s.imageUrl ?? s.venue.logoUrl} tone="cool" style={styles.thumb} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.title}>{s.title[state.locale]}</Text>
        <Text style={styles.muted}>
          {s.distanceMetres !== null && s.distanceMetres !== undefined
            ? `${s.venue.name[state.locale]} · ${distanceLabel(s.distanceMetres, state.locale)}`
            : s.venue.name[state.locale]}
        </Text>
        <Text style={styles.muted}>
          {[
            tr('joie.home.min', { minutes: s.durationMin }),
            where,
            s.addonCount > 0 ? tr('serviceSearch.addons', { count: s.addonCount }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <RatingLine rating={s.rating} />
      </View>
      <View style={styles.end}>
        <Text style={styles.price}>{money(s.priceFils, state.locale)}</Text>
        <Text style={styles.book}>{tr('joie.search.book')}</Text>
      </View>
    </Pressable>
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
  tags: { paddingHorizontal: 20, gap: 8, marginTop: 14 },
  tag: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    justifyContent: 'center',
  },
  tagOn: { backgroundColor: colors.surfaceCool, borderColor: colors.surfaceCool },
  tagText: { fontSize: 13, fontWeight: '500', color: colors.text },
  meta: { marginHorizontal: 20, marginTop: 16, fontSize: 13, color: colors.textMuted },
  list: { marginHorizontal: 20, marginTop: 8 },
  row: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  thumb: { width: 72, height: 72 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600', lineHeight: 20 },
  muted: { color: colors.textMuted, fontSize: 13 },
  end: { alignItems: 'flex-end', justifyContent: 'space-between' },
  price: { fontSize: 16, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  book: { fontSize: 13, fontWeight: '600', color: colors.accent },
});
