import { t } from '@jays/i18n';
import { Component, type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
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
    return (
      <View
        accessibilityRole="alert"
        style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}
      >
        <Text style={{ fontSize: 22, fontWeight: '700', textAlign: align }}>
          {t(locale, 'crash.title')}
        </Text>
        <Text style={{ fontSize: 16, textAlign: align }}>{t(locale, 'crash.body')}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => this.setState({ failed: false })}
          style={{ padding: 14, borderRadius: 8, borderWidth: 1, alignItems: 'center' }}
        >
          <Text style={{ fontSize: 16, fontWeight: '600' }}>{t(locale, 'crash.retry')}</Text>
        </Pressable>
        {Platform.OS === 'web' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => (globalThis as { location?: { reload: () => void } }).location?.reload()}
            style={{ padding: 14, alignItems: 'center' }}
          >
            <Text style={{ fontSize: 16 }}>{t(locale, 'crash.reload')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
}
