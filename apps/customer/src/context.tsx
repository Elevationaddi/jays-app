import type { ApiClient } from '@jays/api-client';
import { type MessageKey, t } from '@jays/i18n';
import { createContext, type Dispatch, useCallback, useContext } from 'react';
import { FALLBACK_EMIRATES } from './location';
import type { PushPermission } from './push-sync';
import type { Action, AppState } from './state';

export interface AppContextValue {
  state: AppState;
  dispatch: Dispatch<Action>;
  api: ApiClient;
  signOut: () => Promise<void>;
  /** Push on this device: the permission, and a request the person makes from a button. */
  push: { permission: PushPermission | null; enable: () => Promise<void> };
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  const locale = value?.state.locale ?? 'en';
  // Stable per locale, so effects that list `tr` as a dependency don't re-run on every render.
  const tr = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) => t(locale, key, params),
    [locale],
  );
  if (!value) throw new Error('AppContext missing');
  const { state } = value;
  const emirateName =
    FALLBACK_EMIRATES.find((e) => e.code === state.emirate)?.name[state.locale] ?? null;
  return { ...value, tr, rtl: state.locale === 'ar', emirateName };
}
