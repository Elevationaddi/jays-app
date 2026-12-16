import { isLocale, type Locale } from '@jays/i18n';
import { Platform } from 'react-native';

const LOCALE_KEY = 'jays.locale';

function webStorage(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null; // Storage blocked: the choice lasts until the page is closed.
  }
}

/** The language last chosen in this browser (web only; not personal data), or null. */
export function savedLocale(): Locale | null {
  try {
    const value = webStorage()?.getItem(LOCALE_KEY);
    return value && isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

/** Remembers the language choice in this browser (web only). */
export function saveLocale(locale: Locale): void {
  try {
    webStorage()?.setItem(LOCALE_KEY, locale);
  } catch {
    // Quota or blocked storage: nothing to keep.
  }
}
