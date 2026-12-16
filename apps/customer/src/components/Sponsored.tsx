import type { SponsoredItem, SponsoredQuery } from '@jays/contracts';
import { colors, radius } from '@jays/ui';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import { money } from '../format';
import { ImageSlot, SectionHeader } from './joie';
import { Text } from './Text';

/**
 * Paid placements (ADR-0049 C5b, M-18). Shown apart from organic results and always labelled
 * "Sponsored / إعلان". Counts one impression per item shown and one click per tap; nothing about
 * the customer is sent. Renders nothing when no placement is running, or on any error.
 */
export function SponsoredStrip({ query }: { query: SponsoredQuery }) {
  const { api, dispatch, tr, state } = useApp();
  const [items, setItems] = useState<SponsoredItem[]>([]);
  const key = JSON.stringify(query);

  useEffect(() => {
    let cancelled = false;
    api
      .sponsored(JSON.parse(key) as SponsoredQuery)
      .then((r) => {
        if (cancelled) return;
        setItems(r.items);
        for (const item of r.items) {
          api.sponsoredEvent(item.bookingId, 'impression').catch(() => undefined);
        }
      })
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [api, key]);

  if (items.length === 0) return null;
  const open = (item: SponsoredItem) => {
    api.sponsoredEvent(item.bookingId, 'click').catch(() => undefined);
    if (item.productId) dispatch({ type: 'openProduct', productId: item.productId });
    else if (item.serviceId) {
      dispatch({ type: 'openService', venueId: item.businessId, serviceId: item.serviceId });
    } else dispatch({ type: 'openStore', mode: query.mode, storeId: item.businessId });
  };
  const locale = state.locale;
  return (
    <View>
      <SectionHeader title={tr('sponsored.label')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>
        {items.map((item) => (
          <Pressable
            key={item.bookingId}
            accessibilityRole="link"
            accessibilityLabel={`${tr('sponsored.label')}: ${item.title[locale]}`}
            onPress={() => open(item)}
            style={s.card}
          >
            <ImageSlot uri={item.imageUrl} aspect={1} style={s.image}>
              <View style={s.badge}>
                <Text style={s.badgeText}>{tr('sponsored.label')}</Text>
              </View>
            </ImageSlot>
            <Text numberOfLines={2} style={s.title}>
              {item.title[locale]}
            </Text>
            {item.kind !== 'business' ? (
              <Text numberOfLines={1} style={s.meta}>
                {item.businessName[locale]}
              </Text>
            ) : null}
            {item.priceFils !== null ? (
              <Text style={s.price}>{money(item.priceFils, locale)}</Text>
            ) : null}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  rail: { gap: 12, paddingVertical: 8 },
  card: { width: 148 },
  image: { borderRadius: radius.md },
  badge: {
    position: 'absolute',
    top: 8,
    start: 8,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 11, color: colors.text },
  title: { marginTop: 6, fontSize: 14, color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted },
  price: { marginTop: 2, fontSize: 13, color: colors.text },
});
