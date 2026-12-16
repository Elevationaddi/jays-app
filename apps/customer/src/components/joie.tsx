/**
 * Layout pieces of the approved JOIE Claude Design customer app (design-handoff/joie-approved-
 * 2026-12-03, "Customer App"). Each one mirrors a block that repeats across the prototype screens:
 * the home header, the 40 pt mode segment, the search trigger, underline category tabs, editorial
 * heroes, serif section headers, rails, the warm featured band, bottom sheets and the sub-screen
 * header with a back arrow. Measurements are the prototype's (390 pt column, 20 pt gutters).
 */
import { colors, gutter, radius } from '@jays/ui';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  ChevronRight,
  type LucideIcon,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react-native';
import { type ReactNode, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { useApp } from '../context';
import { DISPLAY, Text } from './Text';
import { heroLabel } from '../a11y-labels';

const G = gutter.phone;

/**
 * Enlarges a small text button's tap area to at least 24 px (WCAG 2.2 target size) without moving
 * anything: the padding is taken back by a negative margin. hitSlop does the same on phones but
 * is ignored by browsers, so the web app needs this (QA accessibility pass).
 */
export const TAP = {
  paddingVertical: 6,
  paddingHorizontal: 4,
  marginVertical: -6,
  marginHorizontal: -4,
} as const;

/** The page's level-1 heading for screen readers on screens whose design shows no title. */
export function HiddenHeading({ children }: { children: ReactNode }) {
  return (
    <Text
      accessibilityRole="header"
      aria-level={1}
      style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
    >
      {children}
    </Text>
  );
}

/** The wordmark: the brand name in the serif display face (JOIE; Arabic name provisional). */
export function Wordmark({ size = 22, level = 2 }: { size?: number; level?: 1 | 2 }) {
  const { tr } = useApp();
  return (
    <Text accessibilityRole="header" aria-level={level} style={[s.wordmark, { fontSize: size }]}>
      {tr('app.name')}
    </Text>
  );
}

/** A lucide icon that mirrors in Arabic when it points a direction (arrows, chevrons). */
export function DirIcon({
  Icon,
  size = 20,
  color = colors.text,
}: {
  Icon: LucideIcon;
  size?: number;
  color?: string;
}) {
  const { rtl } = useApp();
  return (
    <View style={rtl ? { transform: [{ scaleX: -1 }] } : null}>
      <Icon size={size} color={color} strokeWidth={1.5} />
    </View>
  );
}

/**
 * Home header (C-02, C-09): wordmark, the chosen emirate, notifications bell and, in shop mode,
 * the basket with its count.
 */
export function HomeHeader({ basket }: { basket?: boolean }) {
  const { state, dispatch, tr, emirateName } = useApp();
  return (
    <View style={s.homeHeader}>
      <Wordmark level={1} />
      <View style={s.headerActions}>
        {emirateName ? (
          <Pressable
            accessibilityRole="button"
            accessibilityHint={tr('joie.emirate.change')}
            onPress={() => dispatch({ type: 'navigate', route: '/welcome' })}
            hitSlop={8}
            style={TAP}
          >
            <Text style={s.emirate}>{emirateName}</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('joie.notifications')}
          onPress={() => dispatch({ type: 'navigate', route: '/notifications' })}
          hitSlop={10}
          style={s.iconHit}
        >
          <Bell size={24} color={colors.text} strokeWidth={1.5} />
        </Pressable>
        {basket ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              state.cartCount ? `${tr('cart.title')} (${state.cartCount})` : tr('cart.title')
            }
            onPress={() => dispatch({ type: 'navigate', route: '/cart' })}
            hitSlop={10}
            style={s.iconHit}
          >
            <ShoppingBag size={24} color={colors.text} strokeWidth={1.5} />
            {state.cartCount ? (
              <View style={s.bagBadge}>
                <Text style={s.bagBadgeText}>{state.cartCount > 99 ? '99+' : state.cartCount}</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** The 40 pt Shop Products | Book Services segment under the home header. */
export function ModeSegment({ style }: { style?: ViewStyle }) {
  const { state, dispatch, tr } = useApp();
  const option = (mode: 'shop' | 'services') => {
    const on = (state.mode ?? 'shop') === mode;
    return (
      <Pressable
        key={mode}
        accessibilityRole="tab"
        aria-selected={on}
        onPress={() => dispatch({ type: 'chooseMode', mode })}
        style={[s.segOption, on && s.segOn]}
      >
        <Text style={[s.segText, on && { color: colors.onAccent }]}>
          {tr(mode === 'shop' ? 'mode.shop' : 'mode.services')}
        </Text>
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="tablist" accessibilityLabel={tr('mode.switch')} style={[s.seg, style]}>
      {option('shop')}
      {option('services')}
    </View>
  );
}

/** A 44 pt field-shaped button that opens the search screen. */
export function SearchTrigger({
  label,
  onPress,
  style,
}: {
  label: string;
  onPress: () => void;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="search"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [s.searchTrigger, style, pressed && { opacity: 0.85 }]}
    >
      <Search size={18} color={colors.textMuted} strokeWidth={1.5} />
      <Text style={s.searchText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Horizontally scrolling text tabs with a 2 pt rosewood underline on the chosen one. */
export function UnderlineTabs<K extends string>({
  items,
  value,
  onChange,
  label,
  style,
}: {
  items: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  label?: string;
  style?: ViewStyle;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      contentContainerStyle={[s.utabs, style]}
    >
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Pressable
            key={i.key}
            accessibilityRole="tab"
            aria-selected={on}
            onPress={() => onChange(i.key)}
            style={[s.utab, { borderBottomColor: on ? colors.accent : 'transparent' }]}
          >
            <Text style={[s.utabText, { color: on ? colors.text : colors.textMuted }]}>
              {i.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Pill chips that scroll sideways (filters, ticket topics, slots). */
export function ChipRow<K extends string>({
  items,
  value,
  onChange,
  label,
  wrap,
  style,
}: {
  items: { key: K; label: string }[];
  value: K | null;
  onChange: (key: K) => void;
  label?: string;
  wrap?: boolean;
  style?: ViewStyle;
}) {
  const chips = items.map((i) => {
    const on = i.key === value;
    return (
      <Pressable
        key={i.key}
        accessibilityRole="radio"
        aria-checked={on}
        onPress={() => onChange(i.key)}
        style={[s.chip, on && s.chipOn]}
      >
        <Text style={[s.chipText, on && { color: colors.onAccent }]}>{i.label}</Text>
      </Pressable>
    );
  });
  if (wrap)
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[s.chipWrap, style]}>
        {chips}
      </View>
    );
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      contentContainerStyle={[s.chipRow, style]}
    >
      {chips}
    </ScrollView>
  );
}

/** The design's 44 x 26 switch with a label on the start side. */
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      style={s.toggleRow}
    >
      <Text style={s.toggleLabel}>{label}</Text>
      <View style={[s.track, { backgroundColor: value ? colors.accent : colors.borderStrong }]}>
        <View style={[s.knob, value ? { end: 3 } : { start: 3 }]} />
      </View>
    </Pressable>
  );
}

/** An image slot: the photo when there is one, otherwise the warm placeholder the design keeps. */
/** Tallest an aspect-ratio image slot grows to (a 390 px phone needs at most about 330). */
export const MAX_IMAGE_HEIGHT = 360;

export function ImageSlot({
  uri,
  aspect,
  tone = 'warm',
  style,
  children,
}: {
  uri?: string | null;
  aspect?: number;
  tone?: 'warm' | 'cool' | 'sunken';
  style?: ViewStyle;
  children?: ReactNode;
}) {
  const bg = tone === 'cool' ? '#E6F0F3' : tone === 'sunken' ? colors.surfaceSunken : '#F3EEE7';
  return (
    <View
      style={[
        { backgroundColor: bg, overflow: 'hidden' },
        // Capped so wide (desktop web) screens keep the text below an image above the fold
        // (P-BUG-010). Phones stay under the cap, so the approved ratios are unchanged there.
        aspect ? { aspectRatio: aspect, maxHeight: MAX_IMAGE_HEIGHT } : null,
        style,
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} alt="" resizeMode="cover" />
      ) : null}
      {children}
    </View>
  );
}

/**
 * Extra shade under the hero text only (P-BUG-010 follow-up): with the 50% scrim the small kicker,
 * line and link fall to about 3.5:1 over a white part of a photo. This fade deepens the shade toward
 * the bottom, so even with a three-line title the kicker sits on about 67% (5:1 or better over white)
 * and the line and link on 75-78%; the top of the photo stays close to the approved 50%.
 */
const HERO_FADE_CSS =
  'linear-gradient(to bottom, rgba(45,18,13,0) 0%, rgba(45,18,13,0.4) 40%, rgba(45,18,13,0.55) 100%)';
const HERO_FADE = (
  Platform.OS === 'web'
    ? { backgroundImage: HERO_FADE_CSS }
    : { experimental_backgroundImage: HERO_FADE_CSS }
) as ViewStyle;

/** Editorial hero: an image with a small kicker, a serif title, a line and an underlined link. */
export function Hero({
  kicker,
  title,
  line,
  link,
  uri,
  tone = 'warm',
  aspect = 350 / 220,
  onPress,
}: {
  kicker?: string;
  title: string;
  line?: string | null;
  link?: string;
  uri?: string | null;
  tone?: 'warm' | 'cool';
  aspect?: number;
  onPress?: () => void;
}) {
  const kickerColor = tone === 'cool' ? colors.info : colors.accent;
  const content = (
    <ImageSlot uri={uri} aspect={aspect} tone={tone} style={s.hero}>
      {uri ? <View style={s.heroScrim} /> : null}
      {uri ? <View style={[s.heroFade, HERO_FADE]} /> : null}
      <View style={s.heroText}>
        {kicker ? (
          <Text style={[s.kicker, { color: uri ? '#FFF8CA' : kickerColor }]}>{kicker}</Text>
        ) : null}
        <Text style={[s.heroTitle, uri && { color: '#FFFFFF' }]}>{title}</Text>
        {line ? (
          <Text style={[s.heroLine, uri && { color: '#FBF9F4' }]} numberOfLines={2}>
            {line}
          </Text>
        ) : null}
        {link ? <Text style={[s.heroLink, uri && { color: '#FFFFFF' }]}>{link}</Text> : null}
      </View>
    </ImageSlot>
  );
  if (!onPress) return <View style={s.heroWrap}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={heroLabel({ kicker, title, line, link })}
      onPress={onPress}
      style={({ pressed }) => [s.heroWrap, pressed && { opacity: 0.85 }]}
    >
      {content}
    </Pressable>
  );
}

/** Serif section header with an optional "View all" link at the end. */
export function SectionHeader({
  title,
  action,
  onAction,
  style,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  style?: ViewStyle;
}) {
  return (
    <View style={[s.section, style]}>
      <Text accessibilityRole="header" aria-level={2} style={s.sectionTitle}>
        {title}
      </Text>
      {action && onAction ? (
        <Pressable accessibilityRole="link" onPress={onAction} hitSlop={10} style={TAP}>
          <Text style={s.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * A quiet row of text links under a home header, e.g. "All categories · Brands". These are the only
 * entry points to the full category and brand indexes, so they stay on every home (route inventory).
 */
export function LinkRow({
  links,
}: {
  links: { key: string; label: string; onPress: () => void }[];
}) {
  return (
    <View style={s.linkRow}>
      {links.map((l) => (
        <Pressable
          key={l.key}
          accessibilityRole="link"
          onPress={l.onPress}
          hitSlop={10}
          style={TAP}
        >
          <Text style={s.sectionAction}>{l.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The warm full-width band (featured stores) with a forward arrow. */
export function Band({
  title,
  line,
  onPress,
  tone = 'warm',
}: {
  title: string;
  line?: string;
  onPress?: () => void;
  tone?: 'warm' | 'cool';
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={[title, line].filter(Boolean).join(', ')}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        s.band,
        { backgroundColor: tone === 'cool' ? '#CDE3E8' : '#FFF8CA' },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.bandTitle}>{title}</Text>
        {line ? (
          <Text
            style={[s.bandLine, { color: tone === 'cool' ? colors.info : colors.warning }]}
            numberOfLines={2}
          >
            {line}
          </Text>
        ) : null}
      </View>
      {onPress ? <DirIcon Icon={ArrowRight} /> : null}
    </Pressable>
  );
}

/** Sub-screen header: back arrow and a short title (C-03, C-07, C-08, C-17 …). */
export function BackHeader({
  title,
  onBack,
  end,
}: {
  title?: string;
  onBack: () => void;
  end?: ReactNode;
}) {
  const { tr } = useApp();
  return (
    <View style={s.backHeader}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('common.back')}
        onPress={onBack}
        hitSlop={10}
        style={s.iconHit}
      >
        <DirIcon Icon={ArrowLeft} size={22} />
      </Pressable>
      {title ? (
        <Text accessibilityRole="header" aria-level={1} style={s.backTitle} numberOfLines={1}>
          {title}
        </Text>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {end ?? <View style={{ width: 24 }} />}
    </View>
  );
}

/** A settings-style row: label, optional value and a chevron (account, legal lists). */
export function ListRow({
  label,
  value,
  onPress,
  danger,
  icon: Icon,
  badge,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  icon?: LucideIcon;
  badge?: number;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.85 }]}
    >
      {Icon ? (
        <Icon size={20} color={danger ? colors.danger : colors.text} strokeWidth={1.5} />
      ) : null}
      <Text style={[s.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
      {badge ? (
        <View style={s.rowBadge}>
          <Text style={s.bagBadgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
      {value ? <Text style={s.rowValue}>{value}</Text> : null}
      {onPress ? <DirIcon Icon={ChevronRight} size={18} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

/** Small uppercase label (13/600, 0.06em) used above groups. */
export function Eyebrow({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.eyebrow, style]}>{children}</Text>;
}

/** Empty state: serif title, a line and an optional action (wishlist, basket, lists). */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      {body ? <Text style={s.emptyBody}>{body}</Text> : null}
      {action}
    </View>
  );
}

/** Skeleton block for loading states (static tint; shimmer is decorative and skipped). */
export function Skeleton({ style }: { style?: ViewStyle }) {
  return (
    <View accessibilityElementsHidden style={[{ backgroundColor: colors.surfaceSunken }, style]} />
  );
}

/** Loading layout for list and grid screens: two tiles and three rows. */
export function SkeletonList() {
  const { tr } = useApp();
  return (
    <View
      role="progressbar"
      accessibilityLabel={tr('common.loading')}
      style={{ gap: 16, paddingHorizontal: G }}
    >
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Skeleton style={{ flex: 1, aspectRatio: 4 / 5 }} />
        <Skeleton style={{ flex: 1, aspectRatio: 4 / 5 }} />
      </View>
      <Skeleton style={{ height: 14, width: '60%' }} />
      <Skeleton style={{ height: 14, width: '40%' }} />
    </View>
  );
}

/**
 * Bottom sheet (radius 16 top corners, overlay rgba(45,18,13,.48), slides up in 320 ms).
 * Closes on the overlay, the close button and the back gesture.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { tr, rtl } = useApp();
  const y = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (open)
      Animated.timing(y, {
        toValue: 0,
        duration: 320,
        easing: Easing.bezier(0, 0, 0, 1),
        useNativeDriver: false,
      }).start();
    else y.setValue(1);
  }, [open, y]);
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <View style={[s.sheetWrap, { direction: rtl ? 'rtl' : 'ltr' }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('joie.common.close')}
          onPress={onClose}
          style={s.overlay}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            s.sheet,
            {
              transform: [
                { translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 600] }) },
              ],
            },
          ]}
        >
          <View style={s.sheetHandle} />
          <View style={s.sheetHead}>
            <Text accessibilityRole="header" aria-level={2} style={s.sheetTitle}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('joie.common.close')}
              onPress={onClose}
              hitSlop={10}
              style={TAP}
            >
              <X size={22} color={colors.text} strokeWidth={1.5} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={s.sheetFooter}>{footer}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** A 48 pt full-width button, the design's primary (rosewood), dark (coffee bean) or outline. */
export function Cta({
  label,
  onPress,
  tone = 'primary',
  disabled,
  busy,
  style,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'dark' | 'outline';
  disabled?: boolean;
  busy?: boolean;
  style?: ViewStyle;
}) {
  const bg =
    tone === 'primary' ? colors.accent : tone === 'dark' ? colors.ink : colors.surfaceRaised;
  const fg = tone === 'outline' ? colors.text : colors.onAccent;
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      aria-disabled={Boolean(off)}
      aria-busy={Boolean(busy)}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        s.cta,
        { backgroundColor: off ? colors.disabledBg : bg },
        tone === 'outline' && { borderWidth: 1, borderColor: colors.ink },
        style,
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={[s.ctaText, { color: off ? colors.disabledText : fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Radio dot: 18 pt, a 5 pt rosewood ring when on (address, payment and delivery choices). */
export function Radio({ on }: { on: boolean }) {
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 9,
        borderWidth: on ? 5 : 1,
        borderColor: on ? colors.accent : colors.borderStrong,
      }}
    />
  );
}

/** A selectable card with a radio, as the design's address, payment and visit-address choices. */
export function RadioCard({
  selected,
  onPress,
  title,
  lines,
  icon,
  disabled,
  children,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  lines: (string | null)[];
  icon?: ReactNode;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      aria-disabled={Boolean(disabled)}
      disabled={disabled}
      onPress={onPress}
      style={[
        s.radioCard,
        selected && s.radioCardOn,
        disabled && { backgroundColor: colors.surfaceSunken },
      ]}
    >
      <Radio on={selected} />
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.rcTitle, disabled && { color: colors.textTertiary }]}>{title}</Text>
        {lines.filter(Boolean).map((l) => (
          <Text key={l} style={[s.rcLine, disabled && { color: colors.textTertiary }]}>
            {l}
          </Text>
        ))}
        {children}
      </View>
    </Pressable>
  );
}

/** Step bar (C-08, C-12): one 2 pt segment per step, filled up to the current one, with labels. */
export function StepBar({ steps, index }: { steps: string[]; index: number }) {
  return (
    <View>
      <View
        style={s.bars}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 1, max: steps.length, now: index + 1, text: steps[index] }}
      >
        {steps.map((label, i) => (
          <View
            key={label}
            style={[s.bar, { backgroundColor: i <= index ? colors.accent : colors.border }]}
          />
        ))}
      </View>
      <View style={s.barLabels}>
        {steps.map((label, i) => (
          <Text
            key={label}
            style={[s.barLabel, i === index && { color: colors.text, fontWeight: '600' }]}
          >
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Back arrow only, top of the sign-in screens (C-13 to C-15). */
export function BackArrow({ onPress }: { onPress: () => void }) {
  const { tr } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('common.back')}
      onPress={onPress}
      hitSlop={10}
      style={{ paddingHorizontal: G, paddingTop: 10, minHeight: 44, justifyContent: 'center' }}
    >
      <DirIcon Icon={ArrowLeft} size={22} />
    </Pressable>
  );
}

/**
 * Six code boxes (C-14). One hidden text field takes the input so paste and one-time-code
 * autofill work; the boxes only show the digits and where the next one goes.
 */
export function CodeBoxes({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const ref = useRef<{ focus: () => void } | null>(null);
  return (
    <Pressable
      accessibilityRole="none"
      onPress={() => ref.current?.focus()}
      style={{ flexDirection: 'row', gap: 8, direction: 'ltr' }}
    >
      {Array.from({ length: 6 }, (_, i) => {
        const on = i === Math.min(value.length, 5);
        return (
          <View key={i} style={[s.codeBox, on && s.codeBoxOn]}>
            <Text style={s.codeDigit}>{value[i] ?? ''}</Text>
          </View>
        );
      })}
      <TextInput
        ref={(el) => {
          ref.current = el;
        }}
        accessibilityLabel={label}
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        maxLength={6}
        style={s.codeInput}
      />
    </Pressable>
  );
}

/** Back arrow with the parent's name (C-06, C-17 to C-28): "← Account". */
export function BackRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.backRow}>
      <DirIcon Icon={ArrowLeft} size={22} />
      <Text style={s.backRowText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Screen title, 28/600 (account-side screens). */
export function PageTitle({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <View style={s.pageTitleRow}>
      <Text accessibilityRole="header" aria-level={1} style={s.pageTitle}>
        {children}
      </Text>
      {end}
    </View>
  );
}

export const joie = StyleSheet.create({
  gutter: { paddingHorizontal: G },
  price: { fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  muted: { color: colors.textMuted },
  hairline: { height: 1, backgroundColor: colors.border },
  card: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
  },
});

const s = StyleSheet.create({
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: G,
    paddingTop: 10,
    minHeight: 44,
  },
  backRowText: { fontSize: 15, color: colors.textMuted, flexShrink: 1 },
  pageTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: G,
    paddingTop: 8,
  },
  pageTitle: { flex: 1, fontSize: 28, lineHeight: 34, fontWeight: '600', color: colors.text },
  codeBox: {
    flex: 1,
    height: 52,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeBoxOn: { borderWidth: 2, borderColor: colors.accent },
  codeDigit: { fontSize: 22, fontWeight: '600', color: colors.text },
  codeInput: { position: 'absolute', opacity: 0, width: 1, height: 1 },
  rowBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  radioCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
  },
  radioCardOn: { borderWidth: 2, borderColor: colors.accent },
  rcTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
  rcLine: { color: colors.textMuted, fontSize: 14 },
  bars: { flexDirection: 'row', gap: 4, marginHorizontal: G, marginTop: 18 },
  bar: { flex: 1, height: 2 },
  barLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: G,
    marginTop: 6,
  },
  barLabel: { fontSize: 12, color: colors.textMuted },
  wordmark: {
    fontFamily: DISPLAY,
    fontWeight: '600',
    letterSpacing: 0.44,
    color: colors.text,
  },
  homeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: G,
    paddingTop: 8,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  emirate: { fontSize: 13, color: colors.textMuted },
  iconHit: { minWidth: 24, minHeight: 24, alignItems: 'center', justifyContent: 'center' },
  bagBadge: {
    position: 'absolute',
    top: -6,
    end: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  bagBadgeText: { color: colors.onAccent, fontSize: 10, fontWeight: '700', lineHeight: 12 },
  seg: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    height: 40,
    overflow: 'hidden',
    marginHorizontal: G,
    marginTop: 14,
  },
  segOption: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.ink },
  segText: { fontSize: 14, fontWeight: '600', color: colors.text },
  searchTrigger: {
    marginHorizontal: G,
    marginTop: 12,
    height: 44,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceRaised,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  searchText: { color: colors.textMuted, fontSize: 15, flex: 1 },
  utabs: { paddingHorizontal: G, gap: 20, marginTop: 20 },
  utab: {
    paddingBottom: 6,
    borderBottomWidth: 2,
    minHeight: 28,
    minWidth: 24,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  utabText: { fontSize: 14, fontWeight: '500' },
  chipRow: { paddingHorizontal: G, gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontSize: 14, fontWeight: '500', color: colors.text },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    gap: 12,
  },
  toggleLabel: { flex: 1, fontSize: 14, color: colors.text },
  track: { width: 44, height: 26, borderRadius: 13 },
  knob: {
    position: 'absolute',
    top: 3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
  },
  heroWrap: { marginHorizontal: G, marginTop: 16 },
  hero: { justifyContent: 'flex-end' },
  heroScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(45,18,13,0.5)' },
  heroFade: { ...StyleSheet.absoluteFill },
  heroText: { padding: 18, gap: 4 },
  kicker: { fontSize: 11, letterSpacing: 1.1, textTransform: 'uppercase', fontWeight: '600' },
  heroTitle: { fontFamily: DISPLAY, fontSize: 30, lineHeight: 32, color: colors.text },
  heroLine: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  heroLink: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
    color: colors.text,
  },
  section: {
    marginHorizontal: G,
    marginTop: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  sectionTitle: { fontFamily: DISPLAY, fontSize: 24, fontWeight: '500', color: colors.text },
  sectionAction: { fontSize: 13, fontWeight: '600', color: colors.accent },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginHorizontal: G, marginTop: 14 },
  band: {
    marginTop: 24,
    paddingHorizontal: G,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bandTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  bandLine: { fontSize: 13 },
  backHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: G,
    paddingTop: 8,
    paddingBottom: 8,
  },
  backTitle: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowLabel: { flex: 1, fontSize: 15, color: colors.text },
  rowValue: { fontSize: 14, color: colors.textMuted },
  eyebrow: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.78,
    textTransform: 'uppercase',
    color: colors.text,
  },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: G },
  emptyTitle: { fontFamily: DISPLAY, fontSize: 24, color: colors.text, textAlign: 'center' },
  emptyBody: { fontSize: 15, color: colors.textMuted, textAlign: 'center', lineHeight: 22 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '88%',
    paddingBottom: 16,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginTop: 8,
  },
  sheetHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: G,
    paddingTop: 12,
    paddingBottom: 8,
  },
  sheetTitle: { fontSize: 20, fontWeight: '600', color: colors.text },
  sheetBody: { paddingHorizontal: G, paddingBottom: 8, gap: 16 },
  sheetFooter: { paddingHorizontal: G, paddingTop: 8 },
  cta: {
    height: 48,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  ctaText: { fontSize: 15, fontWeight: '600' },
});
