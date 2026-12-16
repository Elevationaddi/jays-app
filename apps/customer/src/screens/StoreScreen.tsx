import type {
  PublicProductListItem,
  PublicStore,
  PublicVenue,
  ReviewSummary,
} from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { ArrowLeft, ArrowRight, Heart as HeartIcon, MapPin } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { DirIcon, EmptyState, ImageSlot, Sheet, Skeleton, UnderlineTabs } from '../components/joie';
import { ProductCard, gridStyle } from '../components/ProductCard';
import { SponsoredStrip } from '../components/Sponsored';
import { DISPLAY, Text } from '../components/Text';
import { Banner, Screen } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { money } from '../format';
import { FALLBACK_EMIRATES } from '../location';

/**
 * A public storefront (C-04 store, C-11 venue; approved JOIE layouts): approved, live content
 * only. A store that is suspended or not yet approved answers 404, so it shows the same "could not
 * load" state as a missing one.
 */
export function StoreScreen() {
  const { state, api, dispatch, tr } = useApp();
  const mode = state.mode === 'services' ? 'services' : 'shop';
  const storeId = state.storeByMode[mode];
  const [store, setStore] = useState<PublicStore | 'loading' | 'error'>('loading');
  const [products, setProducts] = useState<PublicProductListItem[]>([]);
  const [venue, setVenue] = useState<PublicVenue | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStore('loading');
    setVenue(null);
    setProducts([]);
    if (!storeId) {
      setStore('error');
      return;
    }
    api
      .store(storeId)
      .then((s) => {
        if (!cancelled) setStore(s);
      })
      .then(() => (mode === 'shop' ? api.products({ store: storeId, limit: 50 }) : null))
      .then((p) => {
        if (!cancelled && p) setProducts(p.items);
      })
      // A venue without bookable services answers 404; the store page still shows.
      .then(() => (mode === 'services' ? api.venue(storeId).catch(() => null) : null))
      .then((v) => {
        if (!cancelled) setVenue(v);
      })
      .catch(() => {
        if (!cancelled) setStore('error');
      });
    return () => {
      cancelled = true;
    };
  }, [api, storeId, mode]);

  const back = () => dispatch({ type: 'navigate', route: mode === 'shop' ? '/shop' : '/services' });

  if (store === 'loading' || store === 'error')
    return (
      <Screen bleed>
        <Cover onBack={back} height={200} />
        {store === 'loading' ? (
          <View
            role="progressbar"
            style={{ padding: 20, gap: 10 }}
            accessibilityLabel={tr('common.loading')}
          >
            <Skeleton style={{ height: 30, width: '70%' }} />
            <Skeleton style={{ height: 14, width: '50%' }} />
            <Skeleton style={{ height: 14, width: '90%' }} />
          </View>
        ) : (
          <View style={{ padding: 20 }}>
            <Banner kind="error">{tr('store.loadError')}</Banner>
          </View>
        )}
      </Screen>
    );

  return mode === 'services' ? (
    <VenueView store={store} venue={venue} onBack={back} />
  ) : (
    <ShopView store={store} products={products} onBack={back} />
  );
}

function Cover({
  uri,
  onBack,
  height,
  end,
}: {
  uri?: string | null;
  onBack: () => void;
  height: number;
  end?: React.ReactNode;
}) {
  const { tr } = useApp();
  return (
    <ImageSlot uri={uri} tone="cool" style={{ height }}>
      <View style={styles.floating}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('store.back')}
          onPress={onBack}
          style={styles.disc}
        >
          <DirIcon Icon={ArrowLeft} size={20} />
        </Pressable>
        {end}
      </View>
    </ImageSlot>
  );
}

const emirateName = (code: string | null | undefined, locale: 'en' | 'ar') =>
  FALLBACK_EMIRATES.find((e) => e.code === code)?.name[locale] ?? '';

/** C-04: cover, serif name, kind and emirate, verified mark, about text, the also-books band, tabs. */
function ShopView({
  store,
  products,
  onBack,
}: {
  store: PublicStore;
  products: PublicProductListItem[];
  onBack: () => void;
}) {
  const { state, dispatch, tr } = useApp();
  const [tab, setTab] = useState<'products' | 'about'>('products');
  const both = store.modes.includes('services');
  return (
    <Screen bleed>
      <Cover uri={store.bannerUrl} onBack={onBack} height={200} />
      <View style={styles.head}>
        <Text accessibilityRole="header" aria-level={1} style={styles.name}>
          {store.name[state.locale]}
        </Text>
        <Text style={styles.meta}>
          {[
            tr(both ? 'joie.store.salonAndShop' : 'joie.store.shop'),
            emirateName(store.emirate, state.locale),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Text style={[styles.meta, styles.verified]}>{tr('joie.store.verified')}</Text>
        {store.description[state.locale] ? (
          <Text style={styles.blurb}>{store.description[state.locale]}</Text>
        ) : null}
      </View>
      {both ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => dispatch({ type: 'openStore', mode: 'services', storeId: store.id })}
          style={({ pressed }) => [styles.band, pressed && { opacity: 0.85 }]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.bandTitle}>{tr('joie.store.alsoBooks')}</Text>
            <Text style={styles.bandLine}>{tr('joie.store.openVenue')}</Text>
          </View>
          <DirIcon Icon={ArrowRight} size={18} />
        </Pressable>
      ) : null}
      <View style={styles.tabs}>
        <UnderlineTabs
          style={{ marginTop: 0, paddingHorizontal: 0, gap: 24 }}
          value={tab}
          onChange={setTab}
          items={[
            { key: 'products', label: tr('joie.store.products', { count: products.length }) },
            { key: 'about', label: tr('joie.store.about') },
          ]}
        />
      </View>
      {tab === 'products' ? (
        products.length ? (
          <View style={[gridStyle, styles.grid]}>
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </View>
        ) : (
          <EmptyState title={tr('shop.noProducts')} />
        )
      ) : (
        <View style={styles.about}>
          <Text style={styles.blurb}>{store.description[state.locale]}</Text>
        </View>
      )}
    </Screen>
  );
}

/** "Open until 21:00" from today's hours at the first branch (UAE time). */
function openLine(venue: PublicVenue, tr: ReturnType<typeof useApp>['tr']): string | null {
  const branch = venue.branches[0];
  if (!branch) return null;
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: branch.timezone })
    .format(new Date())
    .slice(0, 3);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(day);
  const today = branch.hours.filter((h) => h.weekday === weekday);
  if (!today.length) return tr('joie.store.closedToday');
  const close = today
    .map((h) => h.end)
    .sort()
    .at(-1)!;
  return tr('joie.store.openUntil', { time: close.slice(0, 5) });
}

/**
 * C-11: gallery, serif name, kind, area and where, rating and today's hours, action buttons
 * (directions, save, shop products), then Services, Staff, Reviews and Portfolio tabs.
 */
function VenueView({
  store,
  venue,
  onBack,
}: {
  store: PublicStore;
  venue: PublicVenue | null;
  onBack: () => void;
}) {
  const { state, api, dispatch, tr } = useApp();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<'services' | 'staff' | 'reviews' | 'portfolio'>('services');
  const [reviews, setReviews] = useState<ReviewSummary | null>(null);
  const [address, setAddress] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saved = state.savedVenues?.includes(store.id) ?? false;

  useEffect(() => {
    if (tab !== 'reviews' || reviews) return;
    api
      .venueReviews(store.id, { limit: 10 })
      .then(setReviews)
      .catch(() => setReviews({ average: null, count: 0, items: [], nextCursor: null }));
  }, [api, tab, reviews, store.id]);

  async function toggleSave() {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: state.route });
      return;
    }
    setSaveBusy(true);
    setSaveError(null);
    try {
      const list = saved ? await api.unsaveVenue(store.id) : await api.saveVenue(store.id);
      dispatch({ type: 'savedVenues', businessIds: list.items.map((i) => i.businessId) });
    } catch (e) {
      setSaveError(tr(errorKey(e).key));
    } finally {
      setSaveBusy(false);
    }
  }

  const branch = venue?.branches[0];
  const images = venue?.portfolio.slice(0, 6).map((p) => p.imageUrl) ?? [];
  const homeToo = venue?.services.some((s) => s.locationMode !== 'in_venue');
  const staffNames = (serviceId: string) =>
    venue?.staff
      .filter((m) => m.serviceIds.includes(serviceId))
      .map((m) => m.displayName.split(' (')[0])
      .join(', ') || tr('joie.store.anyone');
  const policy = venue?.services[0];

  return (
    <Screen bleed>
      <View>
        {images.length > 1 ? (
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
            {images.map((uri, i) => (
              <ImageSlot key={uri ?? i} uri={uri} tone="cool" style={{ width, height: 230 }} />
            ))}
          </ScrollView>
        ) : (
          <ImageSlot uri={images[0] ?? store.bannerUrl} tone="cool" style={{ height: 230 }} />
        )}
        <View style={[styles.floating, { position: 'absolute' }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('store.back')}
            onPress={onBack}
            style={styles.disc}
          >
            <DirIcon Icon={ArrowLeft} size={20} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr(saved ? 'venues.saved' : 'venues.save')}
            accessibilityHint={tr(saved ? 'venues.unsaveNamed' : 'venues.saveNamed', {
              name: store.name[state.locale],
            })}
            aria-pressed={saved}
            aria-busy={saveBusy}
            disabled={saveBusy}
            onPress={() => void toggleSave()}
            style={styles.disc}
          >
            <HeartIcon
              size={20}
              color={saved ? colors.accent : colors.text}
              fill={saved ? colors.accent : 'transparent'}
              strokeWidth={1.5}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.head}>
        <Text accessibilityRole="header" aria-level={1} style={styles.name}>
          {store.name[state.locale]}
        </Text>
        <Text style={styles.meta}>
          {[
            tr(store.modes.includes('shop') ? 'joie.store.salonAndShop' : 'joie.store.salon'),
            branch ? `${branch.area}, ${emirateName(branch.emirate, state.locale)}` : null,
            tr(homeToo ? 'joie.store.homeToo' : 'joie.store.atSalon'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Text style={styles.meta}>
          {venue?.rating ? (
            <>
              <Text style={styles.strong}>{venue.rating.average.toFixed(1)}</Text>{' '}
              {tr('joie.home.reviews', { count: venue.rating.count })} ·{' '}
            </>
          ) : null}
          {venue ? <Text style={styles.verified}>{openLine(venue, tr)}</Text> : null}
        </Text>
        {saveError ? <Banner kind="error">{saveError}</Banner> : null}
        <View style={styles.actions}>
          {branch ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAddress(true)}
              style={({ pressed }) => [styles.action, pressed && { opacity: 0.85 }]}
            >
              <MapPin size={16} color={colors.text} strokeWidth={1.5} />
              <Text style={styles.actionText}>{tr('joie.store.directions')}</Text>
            </Pressable>
          ) : null}
          {store.modes.includes('shop') ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => dispatch({ type: 'openStore', mode: 'shop', storeId: store.id })}
              style={({ pressed }) => [
                styles.action,
                styles.actionWarm,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={[styles.actionText, { color: colors.warning }]}>
                {tr('joie.store.openShop')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.tabs}>
        <UnderlineTabs
          style={{ marginTop: 0, paddingHorizontal: 0, gap: 24 }}
          value={tab}
          onChange={setTab}
          items={[
            { key: 'services' as const, label: tr('joie.store.services') },
            { key: 'staff' as const, label: tr('joie.store.staff') },
            { key: 'reviews' as const, label: tr('joie.store.reviews') },
            ...(venue?.portfolio.length
              ? [{ key: 'portfolio' as const, label: tr('joie.store.portfolio') }]
              : []),
          ]}
        />
      </View>

      {!venue || venue.services.length === 0 ? (
        <EmptyState title={tr('venue.none')} />
      ) : tab === 'services' ? (
        <View style={styles.list}>
          {venue.services.map((s) => (
            <View key={s.id} style={styles.serviceRow}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.serviceTitle}>{s.title[state.locale]}</Text>
                <Text style={styles.meta}>
                  {tr('joie.home.min', { minutes: s.durationMin })} · {staffNames(s.id)}
                </Text>
                {s.locationMode !== 'in_venue' ? (
                  <Text style={styles.meta}>{tr(`venue.location.${s.locationMode}`)}</Text>
                ) : null}
              </View>
              <View style={styles.serviceEnd}>
                <Text style={styles.price}>{money(s.priceFils, state.locale)}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${tr('venue.book')}: ${s.title[state.locale]}`}
                  onPress={() => dispatch({ type: 'startBooking', serviceId: s.id })}
                  style={({ pressed }) => [styles.book, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.bookText}>{tr('venue.book')}</Text>
                </Pressable>
              </View>
            </View>
          ))}
          {policy ? (
            <Text style={[styles.meta, { marginTop: 16, lineHeight: 20 }]}>
              {tr('joie.store.cancelPolicy', {
                hours: policy.cancelCutoffHours,
                percent: Math.round(100 - policy.lateCancelRefundBps / 100),
              })}
            </Text>
          ) : null}
        </View>
      ) : tab === 'staff' ? (
        <View style={styles.list}>
          {venue.staff.map((m) => (
            <View key={m.id} style={styles.staffRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{m.displayName.slice(0, 1)}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.serviceTitle}>{m.displayName}</Text>
                {m.bio?.[state.locale] ? (
                  <Text style={styles.meta} numberOfLines={2}>
                    {m.bio[state.locale]}
                  </Text>
                ) : null}
                {m.rating ? (
                  <Text style={styles.meta}>
                    <Text style={styles.strong}>{m.rating.average.toFixed(1)}</Text>{' '}
                    {tr('joie.home.reviews', { count: m.rating.count })}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : tab === 'reviews' ? (
        <View style={styles.list}>
          {reviews === null ? (
            <Skeleton style={{ height: 60, marginTop: 12 }} />
          ) : reviews.items.length === 0 ? (
            <Text style={[styles.meta, { paddingVertical: 16 }]}>{tr('joie.store.noReviews')}</Text>
          ) : (
            reviews.items.map((r) => (
              <View key={r.id} style={styles.review}>
                <Text style={styles.strong}>{r.author ?? ''}</Text>
                <Text style={styles.stars}>
                  {'★'.repeat(r.rating)}
                  {'☆'.repeat(5 - r.rating)}
                </Text>
                {r.body ? <Text style={styles.reviewBody}>{r.body}</Text> : null}
                {r.reply ? (
                  <View style={styles.reply}>
                    <Text style={styles.replyText}>
                      <Text style={styles.strong}>{store.name[state.locale]}: </Text>
                      {r.reply.body}
                    </Text>
                  </View>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : (
        <View style={[styles.portfolio]}>
          {venue.portfolio.map((p) => (
            <ImageSlot
              key={p.id}
              uri={p.imageUrl}
              aspect={1}
              tone="cool"
              style={styles.portfolioItem}
            />
          ))}
        </View>
      )}

      <View style={{ marginHorizontal: 20 }}>
        <SponsoredStrip
          flush
          query={{ surface: 'recommendations', mode: 'services', excludeBusinessId: store.id }}
        />
      </View>

      <Sheet open={address} onClose={() => setAddress(false)} title={tr('joie.store.address')}>
        {venue?.branches.map((b) => (
          <View key={b.id} style={{ gap: 4 }}>
            <Text style={styles.serviceTitle}>{b.name[state.locale]}</Text>
            <Text style={styles.blurb}>
              {[b.building, b.street, b.area, emirateName(b.emirate, state.locale)]
                .filter(Boolean)
                .join(', ')}
            </Text>
          </View>
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  floating: {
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
  head: { paddingHorizontal: 20, paddingTop: 18, gap: 6 },
  name: {
    fontFamily: DISPLAY,
    fontSize: 30,
    lineHeight: 33,
    fontWeight: '500',
    color: colors.text,
  },
  meta: { fontSize: 14, color: colors.textMuted },
  strong: { color: colors.text, fontWeight: '600' },
  verified: { color: colors.success, fontWeight: '600' },
  blurb: { fontSize: 14, lineHeight: 21, color: colors.textMuted, marginTop: 4 },
  band: {
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: colors.surfaceCool,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bandTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  bandLine: { fontSize: 13, color: colors.info },
  tabs: {
    marginHorizontal: 20,
    marginTop: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  grid: { marginTop: 16, paddingHorizontal: 20 },
  about: { paddingHorizontal: 20, paddingTop: 12 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  action: {
    height: 40,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceRaised,
  },
  actionWarm: { backgroundColor: colors.surfaceWarm, borderColor: colors.surfaceWarm },
  actionText: { fontSize: 14, fontWeight: '600', color: colors.text },
  list: { marginHorizontal: 20 },
  serviceRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    alignItems: 'center',
  },
  serviceTitle: { fontSize: 16, fontWeight: '500', color: colors.text },
  serviceEnd: { alignItems: 'flex-end', gap: 8 },
  price: { fontSize: 15, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  book: {
    height: 34,
    paddingHorizontal: 16,
    backgroundColor: colors.accent,
    borderRadius: radius.xs,
    justifyContent: 'center',
  },
  bookText: { color: colors.onAccent, fontSize: 13, fontWeight: '600' },
  staffRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 18, fontWeight: '600', color: colors.accent },
  review: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 12, gap: 4 },
  stars: { color: colors.accent, letterSpacing: 2, fontSize: 13 },
  reviewBody: { fontSize: 14, lineHeight: 21, color: colors.text },
  reply: { marginTop: 6, padding: 12, backgroundColor: colors.surfaceSunken },
  replyText: { fontSize: 13, lineHeight: 19, color: colors.text },
  portfolio: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  portfolioItem: { width: '31.5%' },
});
