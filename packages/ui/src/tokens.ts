/**
 * JOIE design tokens: the approved visual design of 3 December 2026 (ADR-0047), copied 1:1 from
 * the design handoff's tokens.json. Every value is still provisional until the final brand and
 * trademark review (founder decision D1). Change a value here, then run
 * `node scripts/design/sync-tokens.mjs` so the portals' CSS variables follow.
 */

/** The four brand colours. */
export const palette = {
  rosewood: '#6B0B0C',
  coffeeBean: '#2D120D',
  lemonChiffon: '#FFF8CA',
  botticelli: '#CDE3E8',
} as const;

/** Full colour system, grouped as in tokens.json. */
export const color = {
  brand: palette,
  surface: {
    page: '#FBF9F4',
    raised: '#FFFFFF',
    sunken: '#F3EEE7',
    dark: '#2D120D',
    warm: '#FFF8CA',
    warmTint: '#FFFBE3',
    cool: '#CDE3E8',
    coolTint: '#E6F0F3',
    primaryTint: '#F7E7E7',
    overlay: 'rgba(45,18,13,0.48)',
  },
  text: {
    primary: '#2D120D',
    secondary: '#6B5A55',
    tertiary: '#9A8B86',
    onDark: '#FBF9F4',
    onDarkMuted: '#CDE3E8',
    onPrimary: '#FFFFFF',
    link: '#6B0B0C',
    warmInk: '#7A5200',
    coolInk: '#1D5A6B',
  },
  border: {
    default: '#E8E1DA',
    subtle: '#F1ECE6',
    strong: '#CFC5BD',
    focus: '#6B0B0C',
    onDark: 'rgba(251,249,244,0.18)',
  },
  action: {
    primary: '#6B0B0C',
    primaryHover: '#5C0A0B',
    primaryPressed: '#530809',
    secondaryBorder: '#2D120D',
    disabledBg: '#F3EEE7',
    disabledText: '#9A8B86',
  },
  semantic: {
    success: '#1F6B45',
    successBg: '#E3EFE8',
    warning: '#7A5200',
    warningBg: '#FFF8CA',
    info: '#1D5A6B',
    infoBg: '#CDE3E8',
    error: '#9A2419',
    errorBg: '#FBE4E1',
    neutral: '#6B5A55',
    neutralBg: '#F3EEE7',
  },
  chart: {
    series1: '#6B0B0C',
    series2: '#CDE3E8',
    series3: '#2D120D',
    series4: '#E8C96A',
    grid: '#E8E1DA',
  },
} as const;

/**
 * Flat colour names used across the apps. The older names (surface, accent, textMuted…) are kept
 * so every screen picks up the new palette without changing its code.
 */
export const colors = {
  surface: color.surface.page,
  surfaceRaised: color.surface.raised,
  surfaceSunken: color.surface.sunken,
  surfaceDark: color.surface.dark,
  surfaceWarm: color.surface.warm,
  surfaceCool: color.surface.cool,
  primaryTint: color.surface.primaryTint,
  overlay: color.surface.overlay,
  border: color.border.default,
  borderSubtle: color.border.subtle,
  borderStrong: color.border.strong,
  focus: color.border.focus,
  text: color.text.primary,
  textMuted: color.text.secondary,
  textTertiary: color.text.tertiary,
  textOnDark: color.text.onDark,
  link: color.text.link,
  accent: color.action.primary,
  accentHover: color.action.primaryHover,
  accentPressed: color.action.primaryPressed,
  onAccent: color.text.onPrimary,
  ink: palette.coffeeBean,
  disabledBg: color.action.disabledBg,
  disabledText: color.action.disabledText,
  danger: color.semantic.error,
  dangerBg: color.semantic.errorBg,
  success: color.semantic.success,
  successBg: color.semantic.successBg,
  warning: color.semantic.warning,
  warningBg: color.semantic.warningBg,
  info: color.semantic.info,
  infoBg: color.semantic.infoBg,
} as const;

export type Tone = 'neutral' | 'success' | 'warning' | 'info' | 'error';

/** Status → badge tone (tokens.json color.status). Badges always show the status as text too. */
export const statusTone: Record<string, Tone> = {
  draft: 'neutral',
  submitted: 'warning',
  under_review: 'warning',
  pending: 'warning',
  awaiting_payment: 'warning',
  held: 'warning',
  approved: 'success',
  active: 'success',
  paid: 'success',
  confirmed: 'success',
  delivered: 'success',
  completed: 'success',
  won: 'success',
  processing: 'info',
  shipped: 'info',
  checked_in: 'info',
  in_transit: 'info',
  scanning: 'info',
  canceled: 'neutral',
  refunded: 'neutral',
  archived: 'neutral',
  expired: 'neutral',
  partly_refunded: 'neutral',
  failed: 'error',
  rejected: 'error',
  suspended: 'error',
  no_show: 'error',
  lost: 'error',
  refused: 'error',
};

/** Tone for any status string; unknown statuses are neutral. */
export const toneOf = (status: string): Tone => statusTone[status] ?? 'neutral';

/** Foreground and background of each tone. */
export const toneColors: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: color.semantic.neutral, bg: color.semantic.neutralBg },
  success: { fg: color.semantic.success, bg: color.semantic.successBg },
  warning: { fg: color.semantic.warning, bg: color.semantic.warningBg },
  info: { fg: color.semantic.info, bg: color.semantic.infoBg },
  error: { fg: color.semantic.error, bg: color.semantic.errorBg },
};

/** 8-point spacing used by existing screens (all values sit on the 4 px grid). */
export const spacing = { 0: 0, 1: 8, 2: 16, 3: 24, 4: 32, 5: 40, 6: 48, 8: 64 } as const;

/** The approved 4 px spacing scale: 0 4 8 12 16 24 32 48 64. */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 } as const;

export const gutter = { phone: 20, tablet: 24, portal: 32 } as const;
export const contentMax = {
  customerWeb: 1200,
  business: 1280,
  admin: 1280,
  readable: 720,
} as const;
export const breakpoint = {
  phone: 360,
  phoneLg: 430,
  tablet: 768,
  laptop: 1280,
  desktop: 1440,
} as const;

export interface TypeStyle {
  size: number;
  lineHeight: number;
  weight: 400 | 500 | 600;
  family: 'display' | 'sans' | 'mono';
  arabicLineHeight?: number;
  letterSpacing?: number;
  uppercase?: boolean;
  tabular?: boolean;
}

/** Type scale (px, unitless line height). Arabic uses its own line heights, never letter spacing. */
export const typeScale = {
  display: { size: 40, lineHeight: 1.05, weight: 500, family: 'display', arabicLineHeight: 1.45 },
  displaySm: { size: 28, lineHeight: 1.1, weight: 500, family: 'display', arabicLineHeight: 1.5 },
  title: { size: 28, lineHeight: 1.2, weight: 600, family: 'sans', arabicLineHeight: 1.5 },
  heading: { size: 20, lineHeight: 1.3, weight: 600, family: 'sans', arabicLineHeight: 1.6 },
  subheading: { size: 17, lineHeight: 1.35, weight: 600, family: 'sans', arabicLineHeight: 1.6 },
  body: { size: 16, lineHeight: 1.55, weight: 400, family: 'sans', arabicLineHeight: 1.8 },
  bodyStrong: { size: 16, lineHeight: 1.55, weight: 600, family: 'sans', arabicLineHeight: 1.8 },
  supporting: { size: 14, lineHeight: 1.5, weight: 400, family: 'sans', arabicLineHeight: 1.7 },
  label: {
    size: 13,
    lineHeight: 1.3,
    weight: 600,
    family: 'sans',
    letterSpacing: 0.06,
    uppercase: true,
  },
  caption: { size: 12, lineHeight: 1.4, weight: 500, family: 'sans', arabicLineHeight: 1.6 },
  price: { size: 18, lineHeight: 1.2, weight: 600, family: 'sans', tabular: true },
  priceLg: { size: 22, lineHeight: 1.2, weight: 600, family: 'sans', tabular: true },
  button: { size: 15, lineHeight: 1, weight: 600, family: 'sans' },
  tab: { size: 11, lineHeight: 1.2, weight: 500, family: 'sans' },
  code: { size: 13, lineHeight: 1.5, weight: 400, family: 'mono' },
} as const satisfies Record<string, TypeStyle>;

export const typography = {
  minBodySize: 16,
  /** Serif for customer display and section headings only; the portals are sans-only. */
  fontFamilyDisplay: "'Cormorant Garamond', Georgia, serif",
  fontFamilyLatin: "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif",
  fontFamilyArabic: "'IBM Plex Sans Arabic', 'Noto Sans Arabic', system-ui, sans-serif",
  fontFamilyArabicDisplay: "'Noto Naskh Arabic', serif",
  fontFamilyMono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
} as const;

/**
 * Font family names as registered on native (expo-font). Native cannot pick a weight from one
 * family, so each weight is its own family name.
 */
export const nativeFonts = {
  sans: {
    400: 'Figtree_400Regular',
    500: 'Figtree_500Medium',
    600: 'Figtree_600SemiBold',
    700: 'Figtree_700Bold',
  },
  display: { 500: 'CormorantGaramond_500Medium', 600: 'CormorantGaramond_600SemiBold' },
  arabic: {
    400: 'IBMPlexSansArabic_400Regular',
    500: 'IBMPlexSansArabic_500Medium',
    600: 'IBMPlexSansArabic_600SemiBold',
    700: 'IBMPlexSansArabic_700Bold',
  },
  arabicDisplay: { 400: 'NotoNaskhArabic_400Regular', 600: 'NotoNaskhArabic_600SemiBold' },
} as const;

/** Minimum touch target in points (docs/08-design.md). */
export const minTouchTarget = 44;
export const touchTarget = {
  min: 44,
  listRow: 52,
  button: 48,
  iconButton: 44,
  tabBarItem: 56,
} as const;

/** xs: buttons, fields, chips. sm: cards, thumbnails. lg: sheets, modals. full: badges, avatars. */
export const radius = { none: 0, xs: 2, sm: 6, md: 12, lg: 16, full: 9999 } as const;

export const elevation = {
  1: '0 2px 16px rgba(45,18,13,0.10)',
  2: '0 12px 40px rgba(45,18,13,0.16)',
} as const;

export const motion = {
  duration: { instant: 80, fast: 150, base: 220, slow: 320 },
  easing: {
    standard: 'cubic-bezier(.2,0,0,1)',
    enter: 'cubic-bezier(0,0,0,1)',
    exit: 'cubic-bezier(.3,0,1,1)',
  },
  pressedOpacity: 0.85,
  toastMs: 4000,
} as const;

export const icon = { stroke: 1.5, sm: 16, md: 20, lg: 24 } as const;

/** Card fields styling, for when a regulated payment provider is approved (not active now). */
export const stripeAppearance = {
  theme: 'flat',
  variables: {
    colorPrimary: '#6B0B0C',
    colorBackground: '#FFFFFF',
    colorText: '#2D120D',
    colorTextSecondary: '#6B5A55',
    colorDanger: '#9A2419',
    fontFamily: 'Figtree, system-ui, sans-serif',
    borderRadius: '2px',
    spacingUnit: '4px',
  },
  rules: {
    '.Input': { border: '1px solid #CFC5BD' },
    '.Input:focus': { border: '2px solid #6B0B0C', boxShadow: 'none' },
  },
} as const;
