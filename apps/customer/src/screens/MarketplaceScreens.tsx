import type {
  FeaturedList,
  BrandView,
  CategoryView,
  PublicCampaignList,
  SavedVenueList,
  VenuePage,
} from '@jays/contracts';
import { colors, minTouchTarget, radius, spacing } from '@jays/ui';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { ModeSwitch } from '../components/ModeSwitch';
import { Chips } from '../components/Picker';
import { RatingLine } from '../components/ProductCard';
import { Tabs } from '../components/Tabs';
import { Banner, Body, Button, Screen, Title } from '../components/ui';
import { useApp } from '../context';
import { errorKey } from '../errors';
import { money } from '../format';
import { currentPosition, distanceLabel } from '../position';

/**
 * Marketplace completion screens (ADR-0042): category and brand directories, location-based
 * venue discovery (a list, no map: no maps account is used, ADR-0041), saved venues, and the
 * campaign strip on the mode homes.
 */

function BackTo({ route, label }: { route: Parameters<typeof navigate>[1]; label: string }) {
  const { state, dispatch } = useApp();
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Button
        variant="ghost"
        label={`${state.locale === 'ar' ? '→' : '←'} ${label}`}
        onPress={() => navigate(dispatch, route)}
      />
    </View>
  );
}
function navigate(
  dispatch: ReturnType<typeof useApp>['dispatch'],
  route: '/shop' | '/services' | '/account',
) {
  dispatch({ type: 'navigate', route });
}

function LoadError({ retry }: { retry: () => void }) {
  const { tr } = useApp();
  return (
    <Banner
      kind="error"
      action={<Button variant="secondary" label={tr('common.retry')} onPress={retry} />}
    >
      {tr('store.loadError')}
    </Banner>
  );
}

/** /shop/categories and /services/categories: every category with its subcategories. */
export function CategoriesScreen() {
  const { state, api, dispatch, tr } = useApp();
  const mode = state.mode === 'services' ? 'services' : 'shop';
  const [items, setItems] = useState<CategoryView[] | 'loading' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setItems('loading');
    api
      .categories(mode)
      .then((c) => !cancelled && setItems(c.items))
      .catch(() => !cancelled && setItems('error'));
    return () => {
      cancelled = true;
    };
  }, [api, mode, attempt]);

  const open = (categoryId: string) =>
    mode === 'shop'
      ? dispatch({ type: 'search', filters: { category: categoryId } })
      : dispatch({ type: 'searchServices', filters: { category: categoryId } });

  const roots = typeof items === 'object' ? items.filter((c) => c.depth === 0) : [];
  return (
    <Screen footer={<Tabs />}>
      <ModeSwitch />
      <BackTo route={mode === 'shop' ? '/shop' : '/services'} label={tr('store.back')} />
      <Title>{tr('categories.all')}</Title>
      {items === 'loading' ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel={tr('common.loading')} />
      ) : items === 'error' ? (
        <LoadError retry={() => setAttempt((n) => n + 1)} />
      ) : roots.length === 0 ? (
        <Body muted>{tr('categories.empty')}</Body>
      ) : (
        roots.map((root) => {
          const children = (items as CategoryView[]).filter((c) => c.parentId === root.id);
          return (
            <View key={root.id} style={styles.card}>
              <Pressable
                accessibilityRole="button"
                onPress={() => open(root.id)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
              >
                <Text style={styles.cardTitle}>{root.name[state.locale]}</Text>
                <Text style={styles.chevron} accessibilityElementsHidden>
                  {state.locale === 'ar' ? '‹' : '›'}
                </Text>
              </Pressable>
              {children.length > 0 ? (
                <View style={styles.chips}>
                  {children.map((c) => (
                    <Pressable
                      key={c.id}
                      accessibilityRole="button"
                      onPress={() => open(c.id)}
                      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.8 }]}
                    >
                      <Text style={styles.chipText}>{c.name[state.locale]}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </Screen>
  );
}

/** /shop/brands: brands A to Z; a brand opens its page (products of that brand). */
export function BrandsScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [items, setItems] = useState<BrandView[] | 'loading' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setItems('loading');
    api
      .brands()
      .then((b) => !cancelled && setItems(b.items.filter((x) => x.status === 'active')))
      .catch(() => !cancelled && setItems('error'));
    return () => {
      cancelled = true;
    };
  }, [api, attempt]);

  const sorted =
    typeof items === 'object'
      ? [...items].sort((a, b) =>
          a.name[state.locale].localeCompare(b.name[state.locale], state.locale),
        )
      : [];
  // Group under the first letter, so a long list is easy to scan.
  const groups = new Map<string, BrandView[]>();
  for (const b of sorted) {
    const letter = b.name[state.locale].charAt(0).toUpperCase() || '#';
    groups.set(letter, [...(groups.get(letter) ?? []), b]);
  }

  return (
    <Screen footer={<Tabs />}>
      <ModeSwitch />
      <BackTo route="/shop" label={tr('store.back')} />
      <Title>{tr('brands.title')}</Title>
      {items === 'loading' ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel={tr('common.loading')} />
      ) : items === 'error' ? (
        <LoadError retry={() => setAttempt((n) => n + 1)} />
      ) : sorted.length === 0 ? (
        <Body muted>{tr('brands.empty')}</Body>
      ) : (
        [...groups.entries()].map(([letter, list]) => (
          <View key={letter} style={{ gap: spacing[1] }}>
            <Text style={styles.letter} accessibilityRole="header" aria-level={2}>
              {letter}
            </Text>
            <View style={styles.chips}>
              {list.map((b) => (
                <Pressable
                  key={b.id}
                  accessibilityRole="button"
                  onPress={() => dispatch({ type: 'search', filters: { brand: b.id } })}
                  style={({ pressed }) => [styles.chip, pressed && { opacity: 0.8 }]}
                >
                  <Text style={styles.chipText}>{b.name[state.locale]}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))
      )}
    </Screen>
  );
}

/** Saves or removes a venue; signed-out customers are sent to sign in first. */
export function SaveVenueButton({ businessId, name }: { businessId: string; name: string }) {
  const { state, api, dispatch, tr } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = state.savedVenues?.includes(businessId) ?? false;

  async function toggle() {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: state.route });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const list = saved ? await api.unsaveVenue(businessId) : await api.saveVenue(businessId);
      dispatch({ type: 'savedVenues', businessIds: list.items.map((i) => i.businessId) });
    } catch (e) {
      setError(tr(errorKey(e).key));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 4, alignItems: 'flex-start' }}>
      <Button
        variant="secondary"
        busy={busy}
        label={`${saved ? '♥' : '♡'} ${tr(saved ? 'venues.saved' : 'venues.save')}`}
        accessibilityHint={tr(saved ? 'venues.unsaveNamed' : 'venues.saveNamed', { name })}
        onPress={() => void toggle()}
      />
      {error ? <Banner kind="error">{error}</Banner> : null}
    </View>
  );
}

type Sort = 'distance' | 'rating' | 'name';

/**
 * /services/venues: venues in the chosen emirate, or near the customer after "Use my location"
 * (sorted by distance, with a radius). The position is used for that search only.
 */
export function VenuesScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [note, setNote] = useState<'denied' | 'unavailable' | null>(null);
  const [locating, setLocating] = useState(false);
  const [radiusKm, setRadiusKm] = useState<number | undefined>(undefined);
  const [sort, setSort] = useState<Sort>('rating');
  const [page, setPage] = useState<VenuePage | 'loading' | 'error'>('loading');
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const params = {
    ...(position ? { lat: position.lat, lng: position.lng } : {}),
    ...(position && radiusKm ? { radiusKm } : {}),
    // Near the customer, every emirate counts; otherwise the chosen emirate.
    ...(!position && state.emirate ? { emirate: state.emirate as 'DXB' } : {}),
    sort: sort === 'distance' && !position ? ('rating' as const) : sort,
    limit: 20,
  };
  const key = JSON.stringify(params);

  useEffect(() => {
    let cancelled = false;
    setPage('loading');
    api
      .venues(params)
      .then((p) => !cancelled && setPage(p))
      .catch(() => !cancelled && setPage('error'));
    return () => {
      cancelled = true;
    };
  }, [api, key, attempt]);

  async function locate() {
    setLocating(true);
    setNote(null);
    const r = await currentPosition();
    setLocating(false);
    if (r.status === 'ok') {
      setPosition({ lat: r.lat, lng: r.lng });
      setSort('distance');
    } else setNote(r.status);
  }

  async function loadMore() {
    if (typeof page !== 'object' || !page.nextCursor) return;
    setMore(true);
    try {
      const next = await api.venues({ ...params, cursor: page.nextCursor });
      setPage({ items: [...page.items, ...next.items], nextCursor: next.nextCursor });
    } catch {
      setAttempt((n) => n + 1);
    } finally {
      setMore(false);
    }
  }

  const sorts: Sort[] = position ? ['distance', 'rating', 'name'] : ['rating', 'name'];
  return (
    <Screen footer={<Tabs />}>
      <ModeSwitch />
      <BackTo route="/services" label={tr('store.back')} />
      <Title>{tr(position ? 'venues.nearTitle' : 'venues.title')}</Title>
      {position ? (
        <>
          <Body muted>{tr('near.using')}</Body>
          <Chips
            label={tr('near.radius')}
            value={String(radiusKm ?? 0)}
            onChange={(v) => setRadiusKm(v === '0' ? undefined : Number(v))}
            options={[
              { value: '0', label: tr('near.anyDistance') },
              { value: '5', label: tr('near.withinKm', { km: 5 }) },
              { value: '10', label: tr('near.withinKm', { km: 10 }) },
              { value: '25', label: tr('near.withinKm', { km: 25 }) },
            ]}
          />
          <View style={{ alignItems: 'flex-start' }}>
            <Button
              variant="ghost"
              label={tr('near.stop')}
              onPress={() => {
                setPosition(null);
                setRadiusKm(undefined);
                setSort('rating');
              }}
            />
          </View>
        </>
      ) : (
        <Button
          variant="secondary"
          label={tr('near.use')}
          busy={locating}
          onPress={() => void locate()}
        />
      )}
      {note ? (
        <Banner kind="info">{tr(note === 'denied' ? 'near.denied' : 'near.unavailable')}</Banner>
      ) : null}
      <Chips
        label={tr('search.sort')}
        value={sort}
        onChange={setSort}
        options={sorts.map((s) => ({ value: s, label: tr(`venues.sort.${s}`) }))}
      />
      {page === 'loading' ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel={tr('common.loading')} />
      ) : page === 'error' ? (
        <LoadError retry={() => setAttempt((n) => n + 1)} />
      ) : page.items.length === 0 ? (
        <Body muted>{tr(position && radiusKm ? 'venues.emptyNear' : 'venues.empty')}</Body>
      ) : (
        <View style={{ gap: spacing[1] }} accessibilityLiveRegion="polite">
          {page.items.map((v) => (
            <Pressable
              key={v.businessId}
              accessibilityRole="button"
              accessibilityLabel={v.name[state.locale]}
              onPress={() =>
                dispatch({ type: 'openStore', mode: 'services', storeId: v.businessId })
              }
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
            >
              <View style={styles.row}>
                <Text style={styles.cardTitle}>{v.name[state.locale]}</Text>
                {v.distanceMetres !== null ? (
                  <Text style={styles.muted}>{distanceLabel(v.distanceMetres, state.locale)}</Text>
                ) : null}
              </View>
              <Text style={styles.muted}>
                {[
                  v.branch.area,
                  v.branchCount > 1 ? tr('venues.branches', { count: v.branchCount }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {v.ratingCount > 0 && v.ratingAverage !== null ? (
                <RatingLine rating={{ average: v.ratingAverage, count: v.ratingCount }} />
              ) : null}
              <Text style={styles.muted}>
                {[
                  tr('venues.services', { count: v.serviceCount }),
                  v.homeVisits ? tr('book.atHome') : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Pressable>
          ))}
          {page.nextCursor ? (
            <Button
              variant="secondary"
              label={tr('search.more')}
              busy={more}
              onPress={() => void loadMore()}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

/** /saved-venues: the customer's saved salons and venues. */
export function SavedVenuesScreen() {
  const { state, api, dispatch, tr } = useApp();
  const [list, setList] = useState<SavedVenueList | 'loading' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!state.session) {
      dispatch({ type: 'requireSignIn', returnTo: '/saved-venues' });
      return;
    }
    let cancelled = false;
    setList('loading');
    api
      .savedVenues()
      .then((l) => {
        if (cancelled) return;
        setList(l);
        dispatch({ type: 'savedVenues', businessIds: l.items.map((i) => i.businessId) });
      })
      .catch(() => !cancelled && setList('error'));
    return () => {
      cancelled = true;
    };
  }, [api, dispatch, state.session, attempt]);

  const shown =
    typeof list === 'object'
      ? list.items.filter((i) => state.savedVenues?.includes(i.businessId) ?? true)
      : [];

  return (
    <Screen footer={<Tabs />}>
      <BackTo route="/account" label={tr('tab.account')} />
      <Title>{tr('venues.savedTitle')}</Title>
      {list === 'loading' ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel={tr('common.loading')} />
      ) : list === 'error' ? (
        <LoadError retry={() => setAttempt((n) => n + 1)} />
      ) : shown.length === 0 ? (
        <>
          <Body muted>{tr('venues.savedEmpty')}</Body>
          <Button
            label={tr('venues.browse')}
            onPress={() => dispatch({ type: 'navigate', route: '/services/venues' })}
          />
        </>
      ) : (
        shown.map((v) => (
          <View key={v.businessId} style={styles.card}>
            <Pressable
              accessibilityRole="button"
              disabled={!v.available}
              onPress={() =>
                dispatch({ type: 'openStore', mode: 'services', storeId: v.businessId })
              }
            >
              <Text style={styles.cardTitle}>{v.name[state.locale]}</Text>
              <Text style={styles.muted}>{v.area ?? ''}</Text>
              {v.ratingCount > 0 && v.ratingAverage !== null ? (
                <RatingLine rating={{ average: v.ratingAverage, count: v.ratingCount }} />
              ) : null}
              {!v.available ? <Body muted>{tr('venues.unavailable')}</Body> : null}
            </Pressable>
            <SaveVenueButton businessId={v.businessId} name={v.name[state.locale]} />
          </View>
        ))
      )}
    </Screen>
  );
}

/**
 * Active platform campaigns for the mode and emirate, each listing the codes participating
 * businesses fund. Shown on the mode homes; renders nothing when there is none.
 */
export function CampaignStrip() {
  const { state, api, dispatch, tr } = useApp();
  const mode = state.mode === 'services' ? 'services' : 'shop';
  const [data, setData] = useState<PublicCampaignList | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .campaigns({ mode, ...(state.emirate ? { emirate: state.emirate } : {}) })
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setData(null));
    return () => {
      cancelled = true;
    };
  }, [api, mode, state.emirate]);

  if (!data || data.items.length === 0) return null;
  return (
    <View style={{ gap: spacing[1] }}>
      {data.items.map((c) => (
        <View key={c.id} style={[styles.card, styles.campaign]}>
          <Text style={styles.campaignTitle}>{c.title[state.locale]}</Text>
          {c.subtitle[state.locale] ? <Body>{c.subtitle[state.locale]}</Body> : null}
          {c.offers.slice(0, 6).map((o) => (
            <Pressable
              key={`${o.businessId}-${o.code}`}
              accessibilityRole="button"
              onPress={() => dispatch({ type: 'openStore', mode, storeId: o.businessId })}
              style={styles.offer}
            >
              <Text style={styles.chipText}>{o.businessName[state.locale]}</Text>
              <Text style={styles.code}>
                {o.code} ·{' '}
                {o.discountType === 'percent'
                  ? tr('promo.percentOff', { value: o.discountValue })
                  : tr('promo.amountOff', { amount: money(o.discountValue, state.locale) })}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * Featured row on the Shop and Book homes (ADR-0043): products and businesses chosen by JAYS
 * operations. Editorial, not paid placement; an item disappears by itself when it is no longer
 * on sale.
 */
export function FeaturedStrip() {
  const { state, api, dispatch, tr } = useApp();
  const mode = state.mode === 'services' ? 'services' : 'shop';
  const [items, setItems] = useState<FeaturedList['items']>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .featured(mode)
      .then((d) => !cancelled && setItems(d.items))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [api, mode]);

  if (items.length === 0) return null;
  return (
    <View style={{ gap: spacing[1] }}>
      <Text style={styles.campaignTitle} accessibilityRole="header" aria-level={2}>
        {tr('home.featured')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[1] }}>
        {items.slice(0, 12).map((f) => (
          <Pressable
            key={f.id}
            accessibilityRole="button"
            onPress={() =>
              f.kind === 'product' && f.productId
                ? dispatch({ type: 'openProduct', productId: f.productId })
                : dispatch({ type: 'openStore', mode, storeId: f.businessId })
            }
            style={[styles.card, styles.offer]}
          >
            <Text style={styles.chipText}>
              {f.kind === 'product' && f.productTitle
                ? f.productTitle[state.locale]
                : f.businessName[state.locale]}
            </Text>
            {f.kind === 'product' ? (
              <Text style={styles.code}>{f.businessName[state.locale]}</Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing[2],
    gap: spacing[1],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[1],
    minHeight: minTouchTarget,
  },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '600', flexShrink: 1 },
  chevron: { color: colors.textMuted, fontSize: 22 },
  muted: { color: colors.textMuted, fontSize: 14 },
  letter: { color: colors.text, fontSize: 18, fontWeight: '600', marginTop: spacing[1] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[1] },
  chip: {
    minHeight: minTouchTarget,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipText: { color: colors.text, fontSize: 15 },
  campaign: { borderColor: colors.accent },
  campaignTitle: { color: colors.accent, fontSize: 18, fontWeight: '600' },
  offer: { minHeight: minTouchTarget, justifyContent: 'center', gap: 2 },
  code: { color: colors.textMuted, fontSize: 14, writingDirection: 'ltr' },
});
