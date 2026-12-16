import type {
  CategoryView,
  FeaturedList,
  PublicCampaignList,
  PublicProductListItem,
  PublicServiceListItem,
  PublicStore,
  VenueListItem,
} from '@jays/contracts';
import type { EmirateCode } from '@jays/domain';
import { colors, gutter, radius } from '@jays/ui';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  Band,
  EmptyState,
  Hero,
  HomeHeader,
  ImageSlot,
  LinkRow,
  ModeSegment,
  SearchTrigger,
  SectionHeader,
  SkeletonList,
  UnderlineTabs,
} from '../components/joie';
import { ProductCard, gridStyle, toListItem } from '../components/ProductCard';
import { Tabs } from '../components/Tabs';
import { Text } from '../components/Text';
import { Banner, Button, Screen } from '../components/ui';
import { SponsoredStrip } from '../components/Sponsored';
import { useApp } from '../context';
import { money } from '../format';
import { LegalPendingBanner } from './LegalScreens';

const G = gutter.phone;

type ShopData = {
  categories: CategoryView[];
  stores: PublicStore[];
  featured: FeaturedList['items'];
  campaigns: PublicCampaignList['items'];
  trending: PublicProductListItem[];
};
type ServicesData = {
  categories: CategoryView[];
  stores: PublicStore[];
  venues: VenueListItem[];
  services: PublicServiceListItem[];
  featured: FeaturedList['items'];
  campaigns: PublicCampaignList['items'];
};
type Load<T> = { state: 'loading' } | { state: 'error' } | ({ state: 'ready' } & T);

/** /shop and /services: the approved JOIE home screens (C-02 Shop Products, C-09 Book Services). */
export function ModeHome() {
  const { state } = useApp();
  return state.mode === 'services' ? <ServicesHome /> : <ShopHome />;
}

function useRetry() {
  const [attempt, setAttempt] = useState(0);
  return [attempt, () => setAttempt((n) => n + 1)] as const;
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const { tr } = useApp();
  return (
    <View style={{ paddingHorizontal: G, marginTop: 24 }}>
      <Banner
        kind="error"
        action={<Button variant="secondary" label={tr('common.retry')} onPress={onRetry} />}
      >
        {tr('store.loadError')}
      </Banner>
    </View>
  );
}

/**
 * C-02: header with basket, mode segment, search trigger, category underline tabs, the editorial
 * hero (the live campaign, else the first featured store), best sellers in a 2-column grid, the
 * featured-stores band, the trending rail and the products this device opened recently.
 */
function ShopHome() {
  const { state, api, dispatch, tr, emirateName } = useApp();
  const [load, setLoad] = useState<Load<ShopData>>({ state: 'loading' });
  const [attempt, retry] = useRetry();
  const [category, setCategory] = useState('all');
  const [best, setBest] = useState<PublicProductListItem[] | null>(null);
  const [recent, setRecent] = useState<PublicProductListItem[]>([]);
  const emirate = (state.emirate as EmirateCode | null) ?? undefined;

  useEffect(() => {
    let cancelled = false;
    setLoad({ state: 'loading' });
    Promise.all([
      api.categories('shop'),
      api.stores({ mode: 'shop', limit: 50, ...(emirate ? { emirate } : {}) }),
      api.featured('shop').catch(() => ({ items: [] })),
      api.campaigns({ mode: 'shop', ...(emirate ? { emirate } : {}) }).catch(() => ({ items: [] })),
      api.products({ sort: 'newest', limit: 10 }),
    ])
      .then(([categories, stores, featured, campaigns, trending]) => {
        if (cancelled) return;
        setLoad({
          state: 'ready',
          categories: categories.items.filter((c) => c.depth === 0),
          stores: stores.items,
          featured: featured.items.filter((f) => f.live),
          campaigns: campaigns.items,
          trending: trending.items,
        });
      })
      .catch(() => !cancelled && setLoad({ state: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [api, emirate, attempt]);

  // Best sellers follow the chosen category tab.
  useEffect(() => {
    let cancelled = false;
    setBest(null);
    api
      .products({ sort: 'popular', limit: 4, ...(category !== 'all' ? { category } : {}) })
      .then((r) => !cancelled && setBest(r.items))
      .catch(() => !cancelled && setBest([]));
    return () => {
      cancelled = true;
    };
  }, [api, category, attempt]);

  // Recently viewed products, still on sale, in the order they were opened.
  const recentKey = state.recentProductIds.slice(0, 6).join(',');
  useEffect(() => {
    if (!recentKey) return setRecent([]);
    let cancelled = false;
    Promise.all(
      recentKey.split(',').map((id) =>
        api
          .product(id)
          .then(toListItem)
          .catch(() => null),
      ),
    )
      .then((items) => !cancelled && setRecent(items.filter((p) => p !== null)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, recentKey]);

  const hero = useMemo(() => {
    if (load.state !== 'ready') return null;
    const campaign = load.campaigns[0];
    if (campaign) {
      const storeId = campaign.offers[0]?.businessId;
      const store = load.stores.find((s) => s.id === storeId);
      return {
        title: campaign.title[state.locale],
        line: campaign.subtitle[state.locale] || null,
        uri: store?.bannerUrl ?? null,
        storeId: storeId ?? null,
      };
    }
    const f = load.featured.find((x) => x.kind !== 'product') ?? load.featured[0];
    const store = load.stores.find((s) => s.id === f?.businessId) ?? load.stores[0];
    if (!store) return null;
    return {
      title: store.name[state.locale],
      line: store.description[state.locale] || null,
      uri: store.bannerUrl,
      storeId: store.id,
    };
  }, [load, state.locale]);

  const featuredStores = useMemo(() => {
    if (load.state !== 'ready') return [];
    const ids = [...new Set(load.featured.map((f) => f.businessId))];
    const picked = ids
      .map((id) => load.stores.find((s) => s.id === id))
      .filter((s): s is PublicStore => Boolean(s));
    return (picked.length ? picked : load.stores).slice(0, 4);
  }, [load]);

  const tabs = [
    { key: 'all', label: tr('joie.home.all') },
    ...(load.state === 'ready'
      ? load.categories.map((c) => ({ key: c.id, label: c.name[state.locale] }))
      : []),
  ];

  return (
    <Screen bleed footer={<Tabs />}>
      <HomeHeader basket />
      <ModeSegment />
      <SearchTrigger
        label={tr('joie.search.products')}
        onPress={() => dispatch({ type: 'search', filters: {} })}
      />
      <View style={{ paddingHorizontal: G }}>
        <LegalPendingBanner />
      </View>
      {load.state === 'loading' ? (
        <View style={{ marginTop: 24 }}>
          <SkeletonList />
        </View>
      ) : load.state === 'error' ? (
        <LoadError onRetry={retry} />
      ) : (
        <>
          <UnderlineTabs
            label={tr('categories.title')}
            items={tabs}
            value={category}
            onChange={setCategory}
          />
          <View style={s.tabRule} />
          <LinkRow
            links={[
              {
                key: 'categories',
                label: tr('categories.all'),
                onPress: () => dispatch({ type: 'navigate', route: '/shop/categories' }),
              },
              {
                key: 'brands',
                label: tr('brands.title'),
                onPress: () => dispatch({ type: 'navigate', route: '/shop/brands' }),
              },
            ]}
          />
          {hero ? (
            <Hero
              kicker={tr('joie.home.newThisWeek')}
              title={hero.title}
              line={hero.line}
              link={tr('joie.home.shopCollection')}
              uri={hero.uri}
              onPress={
                hero.storeId
                  ? () => dispatch({ type: 'openStore', mode: 'shop', storeId: hero.storeId! })
                  : undefined
              }
            />
          ) : null}
          <SectionHeader
            title={tr('joie.home.bestSellers')}
            action={tr('joie.home.viewAll')}
            onAction={() =>
              dispatch({
                type: 'search',
                filters: { sort: 'popular', ...(category !== 'all' ? { category } : {}) },
              })
            }
          />
          {best === null ? (
            <View style={{ marginTop: 12 }}>
              <SkeletonList />
            </View>
          ) : best.length === 0 ? (
            <EmptyState title={tr('joie.home.bestSellers')} body={tr('shop.empty')} />
          ) : (
            <View style={[gridStyle, s.grid]}>
              {best.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </View>
          )}
          <SponsoredStrip
            query={{ surface: 'home', mode: 'shop', ...(emirate ? { emirate } : {}) }}
          />
          {featuredStores.length ? (
            <Band
              title={
                emirateName
                  ? tr('joie.home.featuredStores', { emirate: emirateName })
                  : tr('joie.home.featuredStoresAll')
              }
              line={featuredStores.map((x) => x.name[state.locale]).join(' · ')}
              onPress={() =>
                dispatch({ type: 'openStore', mode: 'shop', storeId: featuredStores[0]!.id })
              }
            />
          ) : (
            <EmptyState title={tr('shop.stores')} body={tr('joie.home.emptyShop')} />
          )}
          {load.trending.length ? (
            <>
              <SectionHeader title={tr('joie.home.trending')} />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.rail}
              >
                {load.trending.map((p) => (
                  <ProductCard key={p.id} product={p} compact />
                ))}
              </ScrollView>
            </>
          ) : null}
          {recent.length ? (
            <>
              <SectionHeader title={tr('shop.recentlyViewed')} />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.rail}
              >
                {recent.map((p) => (
                  <ProductCard key={p.id} product={p} compact />
                ))}
              </ScrollView>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

/**
 * C-09: header, mode segment, search trigger, a 3-column grid of service category tiles with Home
 * visits as the dark sixth tile, the home-visits hero, top-rated venues as rows and a rail of
 * popular services.
 */
function ServicesHome() {
  const { state, api, dispatch, tr, emirateName } = useApp();
  const [load, setLoad] = useState<Load<ServicesData>>({ state: 'loading' });
  const [attempt, retry] = useRetry();
  const emirate = (state.emirate as EmirateCode | null) ?? undefined;

  useEffect(() => {
    let cancelled = false;
    setLoad({ state: 'loading' });
    Promise.all([
      api.categories('services'),
      api.stores({ mode: 'services', limit: 50, ...(emirate ? { emirate } : {}) }),
      api.venues({ sort: 'rating', limit: 4, ...(emirate ? { emirate } : {}) }),
      api.searchServices({ sort: 'rating', limit: 12, ...(emirate ? { emirate } : {}) }),
      api.featured('services').catch(() => ({ items: [] })),
      api
        .campaigns({ mode: 'services', ...(emirate ? { emirate } : {}) })
        .catch(() => ({ items: [] })),
    ])
      .then(([categories, stores, venues, services, featured, campaigns]) => {
        if (cancelled) return;
        setLoad({
          state: 'ready',
          categories: categories.items.filter((c) => c.depth === 0),
          stores: stores.items,
          venues: venues.items,
          services: services.items,
          featured: featured.items.filter((f) => f.live),
          campaigns: campaigns.items,
        });
      })
      .catch(() => !cancelled && setLoad({ state: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [api, emirate, attempt]);

  // The hero: the live campaign, else a venue that visits homes, else the top featured venue.
  const hero = useMemo(() => {
    if (load.state !== 'ready') return null;
    const campaign = load.campaigns[0];
    if (campaign) {
      const id = campaign.offers[0]?.businessId ?? null;
      return {
        kicker: tr('joie.home.newThisWeek'),
        title: campaign.title[state.locale],
        line: campaign.subtitle[state.locale] || null,
        id,
        uri: load.stores.find((x) => x.id === id)?.bannerUrl ?? null,
      };
    }
    const home = load.venues.find((v) => v.homeVisits);
    const id = home?.businessId ?? load.featured[0]?.businessId ?? load.stores[0]?.id ?? null;
    const store = load.stores.find((x) => x.id === id);
    if (!id || !store) return null;
    return {
      kicker: home ? tr('joie.home.homeVisits') : tr('joie.home.newThisWeek'),
      title: store.name[state.locale],
      line: store.description[state.locale] || null,
      id,
      uri: store.bannerUrl,
    };
  }, [load, state.locale, tr]);

  const fromPrice = (venueId: string) => {
    if (load.state !== 'ready') return null;
    const prices = load.services.filter((x) => x.venue.id === venueId).map((x) => x.priceFils);
    return prices.length ? Math.min(...prices) : null;
  };

  const tiles =
    load.state === 'ready'
      ? load.categories.slice(0, 5).map((c, i) => ({
          key: c.id,
          label: c.name[state.locale],
          bg: i < 3 ? colors.surfaceCool : '#E6F0F3',
          onPress: () => dispatch({ type: 'searchServices', filters: { category: c.id } }),
        }))
      : [];

  return (
    <Screen bleed footer={<Tabs />}>
      <HomeHeader />
      <ModeSegment />
      <SearchTrigger
        label={tr('joie.search.services')}
        onPress={() => dispatch({ type: 'searchServices', filters: {} })}
      />
      <View style={{ paddingHorizontal: G }}>
        <LegalPendingBanner />
      </View>
      {load.state === 'loading' ? (
        <View style={{ marginTop: 20 }}>
          <SkeletonList />
        </View>
      ) : load.state === 'error' ? (
        <LoadError onRetry={retry} />
      ) : (
        <>
          <View style={s.tiles}>
            {tiles.map((t) => (
              <Pressable
                key={t.key}
                accessibilityRole="button"
                onPress={t.onPress}
                style={({ pressed }) => [
                  s.tile,
                  { backgroundColor: t.bg },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={s.tileText}>{t.label}</Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'searchServices', filters: { location: 'home' } })}
              style={({ pressed }) => [
                s.tile,
                { backgroundColor: colors.ink },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={[s.tileText, { color: colors.onAccent }]}>
                {tr('joie.home.homeVisits')}
              </Text>
            </Pressable>
          </View>
          <LinkRow
            links={[
              {
                key: 'categories',
                label: tr('categories.all'),
                onPress: () => dispatch({ type: 'navigate', route: '/services/categories' }),
              },
            ]}
          />
          {hero ? (
            <Hero
              tone="cool"
              aspect={350 / 196}
              kicker={hero.kicker}
              title={hero.title}
              line={hero.line}
              uri={hero.uri}
              onPress={
                hero.id
                  ? () => dispatch({ type: 'openStore', mode: 'services', storeId: hero.id! })
                  : undefined
              }
            />
          ) : null}
          <SponsoredStrip
            query={{ surface: 'home', mode: 'services', ...(emirate ? { emirate } : {}) }}
          />
          <SectionHeader
            title={
              emirateName
                ? tr('joie.home.topRated', { emirate: emirateName })
                : tr('joie.home.topRatedAll')
            }
            action={tr('joie.home.viewAll')}
            onAction={() => dispatch({ type: 'navigate', route: '/services/venues' })}
          />
          {load.venues.length === 0 ? (
            <EmptyState title={tr('services.venues')} body={tr('joie.home.emptyServices')} />
          ) : (
            <View style={s.venueList}>
              {load.venues.map((v) => {
                const store = load.stores.find((x) => x.id === v.businessId);
                const from = fromPrice(v.businessId);
                return (
                  <Pressable
                    key={v.businessId}
                    accessibilityRole="button"
                    onPress={() =>
                      dispatch({ type: 'openStore', mode: 'services', storeId: v.businessId })
                    }
                    style={({ pressed }) => [s.venueRow, pressed && { opacity: 0.85 }]}
                  >
                    <ImageSlot
                      uri={store?.bannerUrl ?? store?.logoUrl}
                      tone="cool"
                      style={s.venueThumb}
                    />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={s.venueName}>{v.name[state.locale]}</Text>
                      <Text style={s.venueMeta} numberOfLines={1}>
                        {v.branch.area} ·{' '}
                        {v.homeVisits ? tr('joie.home.homeVisits') : tr('joie.home.atSalon')}
                      </Text>
                      {v.ratingAverage !== null ? (
                        <Text style={s.venueMeta}>
                          <Text style={s.strong}>{v.ratingAverage.toFixed(1)}</Text>{' '}
                          {tr('joie.home.reviews', { count: v.ratingCount })}
                        </Text>
                      ) : null}
                      {from !== null ? (
                        <Text style={[s.venueMeta, s.strong]}>
                          {tr('joie.home.from', { price: money(from, state.locale) })}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          {load.services.length ? (
            <>
              <SectionHeader title={tr('joie.home.popularServices')} />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.rail}
              >
                {load.services.slice(0, 6).map((x) => (
                  <Pressable
                    key={x.id}
                    accessibilityRole="button"
                    onPress={() =>
                      dispatch({ type: 'openService', venueId: x.venue.id, serviceId: x.id })
                    }
                    style={({ pressed }) => [s.serviceCard, pressed && { opacity: 0.85 }]}
                  >
                    <Text style={s.serviceTitle} numberOfLines={2}>
                      {x.title[state.locale]}
                    </Text>
                    <Text style={s.venueMeta} numberOfLines={1}>
                      {x.venue.name[state.locale]}
                    </Text>
                    <Text style={[s.venueMeta, { marginTop: 'auto' }]}>
                      {tr('joie.home.min', { minutes: x.durationMin })} ·{' '}
                      <Text style={[s.strong, s.ltr]}>{money(x.priceFils, state.locale)}</Text>
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  tabRule: { height: 0 },
  grid: { marginTop: 12, paddingHorizontal: G },
  rail: { paddingHorizontal: G, gap: 12, marginTop: 12 },
  tiles: {
    marginTop: 20,
    paddingHorizontal: G,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    width: '31.6%',
    aspectRatio: 1,
    padding: 10,
    justifyContent: 'flex-end',
    borderRadius: radius.xs,
  },
  tileText: { fontSize: 13, fontWeight: '600', color: colors.text },
  venueList: {
    marginTop: 12,
    marginHorizontal: G,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  venueRow: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  venueThumb: { width: 84, height: 84 },
  venueName: { fontSize: 16, fontWeight: '600', color: colors.text },
  venueMeta: { fontSize: 13, color: colors.textMuted },
  strong: { color: colors.text, fontWeight: '600' },
  ltr: { writingDirection: 'ltr' },
  serviceCard: {
    width: 176,
    minHeight: 112,
    padding: 12,
    gap: 4,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  serviceTitle: { fontSize: 15, fontWeight: '600', color: colors.text, lineHeight: 20 },
});
