import { t } from '@jays/i18n';
import { Component, type ReactNode } from 'react';
import { colors, radius, touchTarget } from '@jays/ui';
import { Platform, Pressable, Text, type TextStyle, View } from 'react-native';
import { DISPLAY, fontFor } from './components/Text';
import { reportCrash } from './crash';
import { deviceLocale, isRtl } from './locale';

interface State {
  failed: boolean;
}

/**
 * Catches a rendering crash anywhere in the app (audit P1-7): reports it without personal data
 * and shows a recovery screen instead of a blank one. "Try again" re-renders the app; on the web
 * "Reload" starts it fresh.
 */
export class CrashBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    void reportCrash(error, 'render');
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const locale = deviceLocale([Intl.DateTimeFormat().resolvedOptions().locale]);
    const rtl = isRtl(locale);
    const align = rtl ? ('right' as const) : ('left' as const);
    // This screen renders outside the app state, so it picks the fonts from the device language.
    const font = (style: TextStyle): TextStyle => ({ ...style, ...fontFor(style, rtl) });
    return (
      <View
        accessibilityRole="alert"
        style={{
          flex: 1,
          justifyContent: 'center',
          padding: 24,
          gap: 16,
          backgroundColor: colors.surface,
        }}
      >
        <Text
          style={font({
            fontSize: 28,
            fontWeight: '500',
            fontFamily: DISPLAY,
            color: colors.text,
            textAlign: align,
          })}
        >
          {t(locale, 'crash.title')}
        </Text>
        <Text style={font({ fontSize: 16, color: colors.textMuted, textAlign: align })}>
          {t(locale, 'crash.body')}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => this.setState({ failed: false })}
          style={{
            minHeight: touchTarget.button,
            justifyContent: 'center',
            borderRadius: radius.xs,
            borderWidth: 1,
            borderColor: colors.ink,
            backgroundColor: colors.surfaceRaised,
            alignItems: 'center',
          }}
        >
          <Text style={font({ fontSize: 15, fontWeight: '600', color: colors.text })}>
            {t(locale, 'crash.retry')}
          </Text>
        </Pressable>
        {Platform.OS === 'web' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => (globalThis as { location?: { reload: () => void } }).location?.reload()}
            style={{
              minHeight: touchTarget.button,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <Text style={font({ fontSize: 15, fontWeight: '600', color: colors.link })}>
              {t(locale, 'crash.reload')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
}
