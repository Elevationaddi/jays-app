import { type Dispatch, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { Action, AppState } from './state';
import {
  type NavSnapshot,
  pathOf,
  sameSnapshot,
  snapshotFromPath,
  snapshotOf,
} from './web-history';

type Win = {
  location: Location;
  history: History;
  addEventListener: (t: 'popstate', f: (e: PopStateEvent) => void) => void;
  removeEventListener: (t: 'popstate', f: (e: PopStateEvent) => void) => void;
};

const SPECIAL_PATHS = ['/pay', '/demo-enter', '/unsubscribe'];

/**
 * Keeps the browser's address bar and history in step with the app's screens (web only): each
 * new screen is a history entry, back and forward restore it, and an address opened directly
 * (reload, bookmark, shared link) opens that screen.
 */
export function useWebHistory(state: AppState, dispatch: Dispatch<Action>): void {
  const restoring = useRef(false);
  const started = useRef(false);
  // The screen named by the address the app was opened at, until the state shows it. Without
  // this the first render (still the welcome screen) replaced that address with "/", so the
  // browser back button left a direct link for the home page (QA PWA-06).
  const opening = useRef<NavSnapshot | null>(null);
  const win = Platform.OS === 'web' ? (globalThis as unknown as Win) : null;

  // Opened at an address: show that screen (special entry pages are handled by App).
  useEffect(() => {
    if (!win) return;
    const { pathname, search } = win.location;
    if (SPECIAL_PATHS.includes(pathname)) return;
    const nav = snapshotFromPath(pathname, search);
    if (nav && nav.route !== '/welcome') {
      restoring.current = true;
      opening.current = nav;
      dispatch({ type: 'restoreNav', nav });
    }
    const onPop = (e: PopStateEvent) => {
      const saved = (e.state as { nav?: NavSnapshot } | null)?.nav;
      const nav = saved ?? snapshotFromPath(win.location.pathname, win.location.search);
      if (!nav) return;
      restoring.current = true;
      dispatch({ type: 'restoreNav', nav });
    };
    win.addEventListener('popstate', onPop);
    return () => win.removeEventListener('popstate', onPop);
  }, [win, dispatch]);

  // Every screen change becomes a history entry (a restored one only updates the current entry).
  const nav = snapshotOf(state);
  const key = JSON.stringify(nav);
  useEffect(() => {
    if (!win) return;
    if (opening.current) {
      if (opening.current.route !== nav.route) return;
      opening.current = null;
    }
    const current = (win.history.state as { nav?: NavSnapshot } | null)?.nav;
    if (sameSnapshot(current, nav)) {
      restoring.current = false;
      started.current = true;
      return;
    }
    // Entry pages (/pay, /demo-enter, /unsubscribe) are read and cleaned up by App first.
    if (!started.current && SPECIAL_PATHS.includes(win.location.pathname)) return;
    const path = pathOf(nav);
    // Private screens (payment, unsubscribe, codes) never enter the address bar or history.
    if (path === null) return;
    if (!started.current || restoring.current) {
      win.history.replaceState({ nav }, '', path);
    } else {
      win.history.pushState({ nav }, '', path);
    }
    restoring.current = false;
    started.current = true;
  }, [key, win]);
}
