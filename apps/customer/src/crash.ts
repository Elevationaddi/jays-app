import type { ClientErrorReportRequest } from '@jays/contracts';
import { Platform } from 'react-native';
import { makeApi } from './api';

/** Kept equal to `expo.version` in app.json (crash.test.ts checks it). */
export const APP_VERSION = '0.1.0';

/** At most this many reports per app session, so a crash loop cannot flood the API. */
const MAX_REPORTS = 5;
let sent = 0;

/** Emails and phone-like numbers are removed here as well as on the server (ADR-0045). */
export function scrubText(text: string): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '[number]');
}

export function crashReport(error: unknown, route: string | null): ClientErrorReportRequest {
  const e = error instanceof Error ? error : new Error(String(error));
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  return {
    app: 'customer',
    platform,
    appVersion: APP_VERSION,
    message: scrubText(`${e.name}: ${e.message}`).slice(0, 500) || 'Error',
    stack: e.stack ? scrubText(e.stack).slice(0, 4000) : null,
    route: route ? route.slice(0, 200) : null,
  };
}

/**
 * Sends a crash report without a sign-in token (reports are anonymous). Never throws: crash
 * reporting must not cause a second crash.
 */
export async function reportCrash(error: unknown, route: string | null = null): Promise<void> {
  if (sent >= MAX_REPORTS) return;
  sent += 1;
  try {
    await makeApi(
      () => null,
      () => 'en',
    ).reportClientError(crashReport(error, route));
  } catch {
    // Offline or the API is down: nothing else to do.
  }
}

/** Uncaught errors outside React rendering: JavaScript errors on phones, window errors on web. */
export function installGlobalHandlers(): void {
  const g = globalThis as {
    ErrorUtils?: {
      getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void;
      setGlobalHandler: (h: (error: unknown, isFatal?: boolean) => void) => void;
    };
    addEventListener?: (type: string, listener: (event: unknown) => void) => void;
  };
  if (g.ErrorUtils) {
    const previous = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((error, isFatal) => {
      void reportCrash(error, isFatal ? 'fatal' : 'global');
      previous(error, isFatal);
    });
  } else if (Platform.OS === 'web' && g.addEventListener) {
    g.addEventListener('error', (event) => {
      void reportCrash((event as { error?: unknown }).error ?? event, 'window');
    });
    g.addEventListener('unhandledrejection', (event) => {
      void reportCrash((event as { reason?: unknown }).reason, 'promise');
    });
  }
}
