// Service worker source for the web app (installable PWA; audit of 15 Dec 2026). The build writes
// it to dist/sw.js with the build's id and the files the first screen needs, so the app opens
// without a connection and a new deployment is offered as an update instead of mixing versions.
// Only this app's own files are cached. API calls (another origin) and anything private are
// never cached: they always go to the network.
export function serviceWorkerSource(buildId, precache) {
  return `/* JOIE web app service worker, build ${buildId} */
const CACHE = 'joie-web-${buildId}';
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page asks to switch to this version when the person taps "Reload".
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API and other sites: network only.
  if (req.mode === 'navigate') {
    // Screens: the network first (fresh deployments, staging sign-in), the saved shell offline.
    event.respondWith(
      fetch(req).catch(() => caches.match('/index.html').then((r) => r || caches.match('/'))),
    );
    return;
  }
  if (url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/')) {
    // Fingerprinted build files never change: the cache first, then the network.
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
`;
}
