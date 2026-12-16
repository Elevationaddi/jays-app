import { describe, expect, it } from 'vitest';
import { initialState, reducer } from './state';
import { pathOf, snapshotFromPath, snapshotOf } from './web-history';

const ID = '3f0c2a52-4a1b-4f5e-9b7e-0a1b2c3d4e5f';

describe('browser history for the web app', () => {
  it('writes a readable address for each screen and reads it back', () => {
    let s = initialState('en');
    s = reducer(s, { type: 'chooseMode', mode: 'shop' });
    s = reducer(s, { type: 'openProduct', productId: ID });
    const nav = snapshotOf(s);
    const path = pathOf(nav);
    expect(path).toBe(`/shop/product?product=${ID}`);
    const [p, q] = path!.split('?');
    expect(snapshotFromPath(p!, `?${q}`)).toMatchObject({
      route: '/shop/product',
      productId: ID,
      mode: 'shop',
    });
  });

  it('opens a personal shopper request from its address', () => {
    const s = reducer(initialState('en'), { type: 'openShoppingRequest', requestId: ID });
    const path = pathOf(snapshotOf(s));
    expect(path).toBe(`/shopping/detail?request=${ID}`);
    const [p, q] = path!.split('?');
    expect(snapshotFromPath(p!, `?${q}`)).toMatchObject({
      route: '/shopping/detail',
      shoppingRequestId: ID,
    });
    expect(snapshotFromPath('/shopping/detail', '')).toBeNull();
  });

  it('restores the earlier screen on back', () => {
    let s = initialState('en');
    s = reducer(s, { type: 'openOrder', orderId: ID });
    const orderNav = snapshotOf(s);
    s = reducer(s, { type: 'navigate', route: '/account' });
    expect(s.route).toBe('/account');
    s = reducer(s, { type: 'restoreNav', nav: orderNav });
    expect(s.route).toBe('/orders/detail');
    expect(s.orderId).toBe(ID);
  });

  it('never puts payment, unsubscribe or code screens in the address bar', () => {
    for (const route of ['/pay', '/unsubscribe', '/auth/verify', '/auth/reset'] as const) {
      const s = reducer(initialState('en'), { type: 'navigate', route });
      expect(pathOf(snapshotOf(s))).toBeNull();
      expect(snapshotFromPath(route, '')).toBeNull();
    }
  });

  it('refuses unknown addresses, malformed ids and details without an id', () => {
    expect(snapshotFromPath('/admin', '')).toBeNull();
    expect(snapshotFromPath('/orders/detail', '?order=not-an-id')).toBeNull();
    expect(snapshotFromPath('/orders/detail', '')).toBeNull();
    expect(snapshotFromPath('/legal/detail', '?legal=<script>')).toBeNull();
    expect(snapshotFromPath('/', '')).toMatchObject({ route: '/welcome' });
    expect(snapshotFromPath('/cart/', '')).toMatchObject({ route: '/cart', mode: 'shop' });
  });
});
