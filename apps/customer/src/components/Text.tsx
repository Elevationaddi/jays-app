import { nativeFonts } from '@jays/ui';
import { type ComponentProps, useContext } from 'react';
import { Text as RNText, StyleSheet, TextInput as RNTextInput, type TextStyle } from 'react-native';
import { AppContext } from '../context';

type Weight = 400 | 500 | 600 | 700;
const weightOf = (w: TextStyle['fontWeight']): Weight => {
  const n = Number(w === 'bold' ? 700 : w === 'normal' || w === undefined ? 400 : w);
  return n >= 700 ? 700 : n >= 600 ? 600 : n >= 500 ? 500 : 400;
};

/** Marker family for display text (Cormorant Garamond, or Noto Naskh Arabic in Arabic). */
export const DISPLAY = 'display';

/**
 * The bundled JOIE fonts for a text style (ADR-0047): Figtree, IBM Plex Sans Arabic in Arabic, and
 * the serif display face when the style asks for `fontFamily: DISPLAY`. Native picks a weight by
 * family name, so the weight is folded into the family.
 */
export function fontFor(style: TextStyle, arabic: boolean): TextStyle {
  const weight = weightOf(style.fontWeight);
  if (style.fontFamily === DISPLAY) {
    const family = arabic
      ? nativeFonts.arabicDisplay[weight >= 600 ? 600 : 400]
      : nativeFonts.display[weight >= 600 ? 600 : 500];
    return { fontFamily: family, fontWeight: 'normal' };
  }
  if (style.fontFamily) return {};
  const family = arabic ? nativeFonts.arabic[weight] : nativeFonts.sans[weight];
  return { fontFamily: family, fontWeight: 'normal' };
}

const useArabic = () => useContext(AppContext)?.state.locale === 'ar';

/** react-native Text with the JOIE fonts applied (the ref passes through as a prop). */
export function Text({ style, ...props }: ComponentProps<typeof RNText>) {
  const arabic = useArabic();
  const flat = StyleSheet.flatten(style) ?? {};
  return <RNText {...props} style={[style, fontFor(flat, arabic)]} />;
}

/** react-native TextInput with the JOIE fonts applied. */
export function TextInput({ style, ...props }: ComponentProps<typeof RNTextInput>) {
  const arabic = useArabic();
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  return <RNTextInput {...props} style={[style, fontFor(flat, arabic)]} />;
}
