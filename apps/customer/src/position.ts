import * as Location from 'expo-location';

export type PositionResult =
  { status: 'ok'; lat: number; lng: number } | { status: 'denied' } | { status: 'unavailable' };

/**
 * The device's position for "Use my location" (asked only from a button). It is sent with that
 * one search and kept in screen state only: never stored on the device or the server.
 * No maps account is used: results are a list sorted by distance (ADR-0041).
 */
export async function currentPosition(): Promise<PositionResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') return { status: 'denied' };
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    // About 100 m of precision is plenty for a list of venues, and shares less.
    const round = (n: number) => Math.round(n * 1000) / 1000;
    return {
      status: 'ok',
      lat: round(position.coords.latitude),
      lng: round(position.coords.longitude),
    };
  } catch {
    return { status: 'unavailable' };
  }
}

/** "1.2 km" / "850 m", in the locale's digits. */
export function distanceLabel(metres: number, locale: 'en' | 'ar'): string {
  const nf = (n: number, digits: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
      maximumFractionDigits: digits,
    }).format(n);
  return metres < 1000
    ? `${nf(Math.round(metres / 10) * 10, 0)} ${locale === 'ar' ? 'م' : 'm'}`
    : `${nf(metres / 1000, 1)} ${locale === 'ar' ? 'كم' : 'km'}`;
}
