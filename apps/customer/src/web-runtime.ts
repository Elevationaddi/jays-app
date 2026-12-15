import { Platform } from 'react-native';

/**
 * Web app runtime (installable PWA, audit of 15 Dec 2026): connectivity and the service worker
 * that keeps the app openable offline and offers updates. Native builds use the platform's own
 * update flow (store or Expo updates), so everything here is a no-op off the web.
 */
type Listener = () => void;
const listeners = new Set<Listener>();
let waiting: ServiceWorker | null = null;

const nav = () =>
  Platform.OS === 'web'
    ? (globalThis as { navigator?: Navigator & { serviceWorker?: ServiceWorkerContainer } })
        .navigator
    : undefined;

export function isOnline(): boolean {
  const n = nav();
  return n ? n.onLine !== false : true;
}

export function onConnectivityChange(fn: Listener): () => void {
  if (Platform.OS !== 'web') return () => undefined;
  const w = globalThis as unknown as Window;
  w.addEventListener('online', fn);
  w.addEventListener('offline', fn);
  return () => {
    w.removeEventListener('online', fn);
    w.removeEventListener('offline', fn);
  };
}

/** True once a new version has been downloaded and waits for the person to reload. */
export function updateReady(): boolean {
  return waiting !== null;
}

export function onUpdateReady(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Switches to the downloaded version and reloads once it has taken over. */
export function applyUpdate(): void {
  const sw = nav()?.serviceWorker;
  if (!waiting || !sw) return;
  sw.addEventListener('controllerchange', () =>
    (globalThis as unknown as Window).location.reload(),
  );
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

function track(reg: ServiceWorkerRegistration) {
  const found = (w: ServiceWorker | null) => {
    // A waiting worker while another controls the page is a new version, not the first install.
    if (w && nav()?.serviceWorker?.controller) {
      waiting = w;
      for (const fn of listeners) fn();
    }
  };
  found(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed') found(w);
    });
  });
}

/**
 * Registers /sw.js (written by scripts/web-postbuild.mjs) in exported web builds. Not in the
 * development server, where a cached shell would hide code changes.
 */
export function registerServiceWorker(): void {
  const sw = nav()?.serviceWorker;
  if (!sw || process.env['NODE_ENV'] !== 'production') return;
  void sw
    .register('/sw.js', { scope: '/' })
    .then((reg) => {
      track(reg);
      // Look for a new version every 30 minutes while the app stays open.
      setInterval(() => void reg.update().catch(() => undefined), 30 * 60_000);
    })
    .catch(() => undefined);
}
