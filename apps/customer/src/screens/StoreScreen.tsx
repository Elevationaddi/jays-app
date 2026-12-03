import type { PublicProductListItem, PublicStore, PublicVenue } from '@jays/contracts';
import { colors, radius, spacing } from '@jays/ui';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { ModeSwitch } from '../components/ModeSwitch';
import { ProductCard, gridStyle } from '../components/ProductCard';
import { Tabs } from '../components/Tabs';
import { Banner, Body, Button, Screen, Title } from '../components/ui';
import { VenueServices } from '../components/VenueServices';
import { SaveVenueButton } from './MarketplaceScreens';
import { useApp } from '../context';

/**
 * A public storefront: approved, live content only. A store that is suspended or not yet approved
 * answers 404, so it shows the same "could not load" state as a missing one.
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

  const back = (
    <Button
      variant="ghost"
      label={`${state.locale === 'ar' ? '→' : '←'} ${tr('store.back')}`}
      onPress={() => dispatch({ type: 'navigate', route: mode === 'shop' ? '/shop' : '/services' })}
    />
  );

  return (
    <Screen footer={<Tabs />}>
      <ModeSwitch />
      <View style={{ alignItems: 'flex-start' }}>{back}</View>
      {store === 'loading' ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel={tr('common.loading')} />
      ) : store === 'error' ? (
        <Banner kind="error">{tr('store.loadError')}</Banner>
      ) : (
        <>
          <View style={styles.hero}>
            {store.bannerUrl ? (
              <Image source={{ uri: store.bannerUrl }} style={styles.banner} alt="" />
            ) : (
              <View style={[styles.banner, styles.placeholder]} />
            )}
            <View style={styles.head}>
              {store.logoUrl ? (
                <Image source={{ uri: store.logoUrl }} style={styles.logo} alt="" />
              ) : (
                <View style={[styles.logo, styles.placeholder]} />
              )}
            </View>
          </View>
          <Title>{store.name[state.locale]}</Title>
          {mode === 'services' && storeId ? (
            <SaveVenueButton businessId={storeId} name={store.name[state.locale]} />
          ) : null}
          <Body>{store.description[state.locale]}</Body>
          {venue && venue.services.length > 0 ? (
            <VenueServices venue={venue} />
          ) : products.length > 0 ? (
            <View style={gridStyle}>
              {products.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </View>
          ) : (
            <View style={styles.note}>
              <Text
                style={{ fontSize: 28 }}
                accessibilityElementsHidden
                importantForAccessibility="no"
              >
                {mode === 'shop' ? '🛍' : '📅'}
              </Text>
              <Body muted>{tr(mode === 'shop' ? 'shop.noProducts' : 'venue.none')}</Body>
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xs, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  banner: { width: '100%', aspectRatio: 4 },
  placeholder: { backgroundColor: colors.surfaceSunken },
  head: { paddingHorizontal: spacing[2], marginTop: -36, paddingBottom: spacing[2] },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: colors.surfaceRaised,
    backgroundColor: colors.border,
  },
  note: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing[3],
    alignItems: 'center',
    gap: spacing[1],
  },
});
