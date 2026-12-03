import localFont from 'next/font/local';

// Bundled OFL fonts (packages/ui/fonts, ADR-0047), served from /_next/static: no Google Fonts call.
export const figtree = localFont({
  src: [
    { path: './fonts/figtree-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/figtree-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './fonts/figtree-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/figtree-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-figtree',
  display: 'swap',
});

export const plexArabic = localFont({
  src: [
    { path: './fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2', weight: '400' },
    { path: './fonts/ibm-plex-sans-arabic-arabic-500-normal.woff2', weight: '500' },
    { path: './fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2', weight: '600' },
    { path: './fonts/ibm-plex-sans-arabic-arabic-700-normal.woff2', weight: '700' },
  ],
  variable: '--font-plex-arabic',
  display: 'swap',
  preload: false,
});

/** Wordmark only: the portals are sans-only. */
export const cormorant = localFont({
  src: [
    { path: './fonts/cormorant-garamond-latin-500-normal.woff2', weight: '500' },
    { path: './fonts/cormorant-garamond-latin-600-normal.woff2', weight: '600' },
  ],
  variable: '--font-cormorant',
  display: 'swap',
});

export const naskh = localFont({
  src: [
    { path: './fonts/noto-naskh-arabic-arabic-400-normal.woff2', weight: '400' },
    { path: './fonts/noto-naskh-arabic-arabic-600-normal.woff2', weight: '600' },
  ],
  variable: '--font-naskh',
  display: 'swap',
  preload: false,
});

export const fontVariables = [figtree, plexArabic, cormorant, naskh]
  .map((f) => f.variable)
  .join(' ');
