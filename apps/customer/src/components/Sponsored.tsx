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
/** `flush`: the parent already pads the sides (product and venue pages), so the heading adds none. */
export function SponsoredStrip({ query, flush }: { query: SponsoredQuery; flush?: boolean }) {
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
  // A Custom Homepage Banner (text only, reviewed before it could be paid) leads the strip.
  const banners = items.filter((i) => i.banner);
  const tiles = items.filter((i) => !i.banner);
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
      {banners.map((item) => (
        <Pressable
          key={item.bookingId}
          accessibilityRole="link"
          accessibilityLabel={`${tr('sponsored.label')}: ${item.banner!.headline[locale]}. ${item.businessName[locale]}`}
          onPress={() => open(item)}
          style={({ pressed }) => [s.banner, pressed && { opacity: 0.9 }]}
        >
          <Text style={s.bannerLabel}>{tr('sponsored.label')}</Text>
          <Text style={s.bannerHeadline}>{item.banner!.headline[locale]}</Text>
          <Text style={s.bannerBody}>{item.banner!.body[locale]}</Text>
          <Text style={s.bannerBusiness}>{item.businessName[locale]}</Text>
        </Pressable>
      ))}
      {tiles.length > 0 ? (
        <>
          <SectionHeader
            title={tr('sponsored.label')}
            style={flush ? { marginHorizontal: 0 } : undefined}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.rail}
          >
            {tiles.map((item) => (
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
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  rail: { gap: 12, paddingVertical: 8 },
  banner: {
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    padding: 18,
    marginVertical: 8,
    gap: 4,
  },
  bannerLabel: { fontSize: 11, color: colors.textOnDark, opacity: 0.85 },
  bannerHeadline: { fontSize: 20, lineHeight: 26, color: colors.textOnDark, fontWeight: '600' },
  bannerBody: { fontSize: 14, lineHeight: 20, color: colors.textOnDark },
  bannerBusiness: { fontSize: 12, color: colors.textOnDark, opacity: 0.85, marginTop: 4 },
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
