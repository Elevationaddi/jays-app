import type { Mode } from '@jays/domain';
import type { AppState, Route } from './state';

/**
 * Browser history for the web app (audit of 15 Dec 2026: "the browser back button does not move
 * between customer screens"). The app keeps its own screen state; on the web every screen change
 * becomes a history entry with a readable address (for example /orders/detail?order=<id>), the
 * back and forward buttons restore the screen, and a reload or shared address opens the same
 * screen. Only identifiers go into the address: never tokens, payment links or personal data.
 */
export interface NavSnapshot {
  route: Route;
  mode: Mode | null;
  productId: string | null;
  orderId: string | null;
  bookingId: string | null;
  ticketId: string | null;
  shoppingRequestId: string | null;
  documentId: string | null;
  legalKind: string | null;
  bookServiceId: string | null;
  store: string | null;
}

/** Screens that must never be written to or restored from the address bar. */
const PRIVATE_ROUTES: readonly Route[] = ['/pay', '/unsubscribe', '/auth/verify', '/auth/reset'];

/** Every screen of the app (state.ts Route); used to accept only known addresses. */
export const KNOWN_ROUTES: readonly Route[] = [
  '/welcome',
  '/shop',
  '/services',
  '/shop/store',
  '/services/store',
  '/services/book',
  '/services/search',
  '/appointments',
  '/appointments/detail',
  '/shop/product',
  '/shop/search',
  '/shop/categories',
  '/shop/brands',
  '/services/categories',
  '/services/venues',
  '/saved-venues',
  '/wishlist',
  '/cart',
  '/checkout',
  '/orders',
  '/orders/detail',
  '/auth',
  '/auth/verify',
  '/auth/reset',
  '/account',
  '/account/security',
  '/support',
  '/support/new',
  '/support/detail',
  '/shopping',
  '/shopping/new',
  '/shopping/detail',
  '/documents/detail',
  '/notifications',
  '/privacy',
  '/legal',
  '/legal/detail',
  '/unsubscribe',
  '/pay',
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND = /^[a-z_]{3,40}$/;

export function snapshotOf(state: AppState): NavSnapshot {
  const storeMode: Mode | null =
    state.route === '/shop/store' ? 'shop' : state.route === '/services/store' ? 'services' : null;
  return {
    route: state.route,
    mode: state.mode,
    productId: state.route === '/shop/product' ? state.productId : null,
    orderId: state.route === '/orders/detail' ? state.orderId : null,
    bookingId: state.route === '/appointments/detail' ? state.bookingId : null,
    ticketId: state.route === '/support/detail' ? state.ticketId : null,
    shoppingRequestId: state.route === '/shopping/detail' ? state.shoppingRequestId : null,
    documentId: state.route === '/documents/detail' ? state.documentId : null,
    legalKind: state.route === '/legal/detail' ? state.legalKind : null,
    bookServiceId: state.route === '/services/book' ? state.bookServiceId : null,
    store:
      storeMode || state.route === '/services/book'
        ? state.storeByMode[storeMode ?? 'services']
        : null,
  };
}

export function sameSnapshot(a: NavSnapshot | null | undefined, b: NavSnapshot): boolean {
  return !!a && (Object.keys(b) as (keyof NavSnapshot)[]).every((k) => a[k] === b[k]);
}

/** Whether a screen may be in the address bar and in history. */
export function isPublicRoute(route: Route): boolean {
  return !PRIVATE_ROUTES.includes(route);
}

/** The address for a screen, or null when the screen is not written to the address bar. */
export function pathOf(nav: NavSnapshot): string | null {
  if (!isPublicRoute(nav.route)) return null;
  const q: [string, string | null][] = [
    ['product', nav.productId],
    ['order', nav.orderId],
    ['booking', nav.bookingId],
    ['ticket', nav.ticketId],
    ['request', nav.shoppingRequestId],
    ['document', nav.documentId],
    ['legal', nav.legalKind],
    ['service', nav.bookServiceId],
    ['store', nav.store],
  ];
  const query = q
    .filter((p): p is [string, string] => !!p[1])
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  const path = nav.route === '/welcome' ? '/' : nav.route;
  return query ? `${path}?${query}` : path;
}

/** The screen an address names, or null for an unknown, private or malformed address. */
export function snapshotFromPath(pathname: string, search: string): NavSnapshot | null {
  const route = (pathname === '/' ? '/welcome' : pathname.replace(/\/+$/, '')) as Route;
  if (!KNOWN_ROUTES.includes(route) || !isPublicRoute(route)) return null;
  const params = new Map<string, string>();
  for (const pair of search.replace(/^\?/, '').split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    try {
      if (k) params.set(k, decodeURIComponent(v));
    } catch {
      return null;
    }
  }
  const id = (k: string) => {
    const v = params.get(k);
    return v && UUID.test(v) ? v : null;
  };
  const kind = params.get('legal');
  const mode: Mode | null =
    route.startsWith('/shop') || route === '/cart' || route === '/checkout'
      ? 'shop'
      : route.startsWith('/services') || route.startsWith('/appointments')
        ? 'services'
        : null;
  const nav: NavSnapshot = {
    route,
    mode,
    productId: id('product'),
    orderId: id('order'),
    bookingId: id('booking'),
    ticketId: id('ticket'),
    shoppingRequestId: id('request'),
    documentId: id('document'),
    legalKind: kind && KIND.test(kind) ? kind : null,
    bookServiceId: id('service'),
    store: id('store'),
  };
  // A detail screen without its identifier falls back to its list.
  const needs: Partial<Record<Route, keyof NavSnapshot>> = {
    '/shop/product': 'productId',
    '/orders/detail': 'orderId',
    '/appointments/detail': 'bookingId',
    '/support/detail': 'ticketId',
    '/shopping/detail': 'shoppingRequestId',
    '/documents/detail': 'documentId',
    '/legal/detail': 'legalKind',
    '/services/book': 'bookServiceId',
    '/shop/store': 'store',
    '/services/store': 'store',
  };
  const key = needs[route];
  if (key && !nav[key]) return null;
  return nav;
}

/** Applies a restored screen to the state (back, forward, reload or a shared address). */
export function applySnapshot(state: AppState, nav: NavSnapshot): AppState {
  const mode = nav.mode ?? state.mode;
  const storeMode: Mode | null =
    nav.route === '/shop/store' ? 'shop' : nav.route === '/services/store' ? 'services' : null;
  return {
    ...state,
    route: nav.route,
    mode,
    routeByMode: nav.mode ? { ...state.routeByMode, [nav.mode]: nav.route } : state.routeByMode,
    storeByMode: nav.store
      ? { ...state.storeByMode, [storeMode ?? 'services']: nav.store }
      : state.storeByMode,
    productId: nav.productId ?? state.productId,
    orderId: nav.orderId ?? state.orderId,
    bookingId: nav.bookingId ?? state.bookingId,
    ticketId: nav.ticketId ?? state.ticketId,
    shoppingRequestId: nav.shoppingRequestId ?? state.shoppingRequestId,
    documentId: nav.documentId ?? state.documentId,
    legalKind: nav.legalKind ?? state.legalKind,
    bookServiceId: nav.bookServiceId ?? state.bookServiceId,
  };
}
