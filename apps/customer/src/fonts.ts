/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles font files only through require(). */
// Bundled OFL fonts (packages/ui/fonts, copied by scripts/design/sync-tokens.mjs; ADR-0047).
// Loaded with expo-font from the app bundle: nothing is fetched from Google at runtime.
export const FONT_ASSETS = {
  Figtree_400Regular: require('../assets/fonts/Figtree_400Regular.ttf'),
  Figtree_500Medium: require('../assets/fonts/Figtree_500Medium.ttf'),
  Figtree_600SemiBold: require('../assets/fonts/Figtree_600SemiBold.ttf'),
  Figtree_700Bold: require('../assets/fonts/Figtree_700Bold.ttf'),
  CormorantGaramond_500Medium: require('../assets/fonts/CormorantGaramond_500Medium.ttf'),
  CormorantGaramond_600SemiBold: require('../assets/fonts/CormorantGaramond_600SemiBold.ttf'),
  IBMPlexSansArabic_400Regular: require('../assets/fonts/IBMPlexSansArabic_400Regular.ttf'),
  IBMPlexSansArabic_500Medium: require('../assets/fonts/IBMPlexSansArabic_500Medium.ttf'),
  IBMPlexSansArabic_600SemiBold: require('../assets/fonts/IBMPlexSansArabic_600SemiBold.ttf'),
  IBMPlexSansArabic_700Bold: require('../assets/fonts/IBMPlexSansArabic_700Bold.ttf'),
  NotoNaskhArabic_400Regular: require('../assets/fonts/NotoNaskhArabic_400Regular.ttf'),
  NotoNaskhArabic_600SemiBold: require('../assets/fonts/NotoNaskhArabic_600SemiBold.ttf'),
} as const;
