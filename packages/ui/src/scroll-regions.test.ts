import { describe, expect, it } from 'vitest';
import { syncScrollRegion, type ScrollableLike } from './scroll-regions.js';

function area(scrollWidth: number, clientWidth: number, focusable = false): ScrollableLike {
  const attrs = new Map<string, string>();
  return {
    scrollWidth,
    clientWidth,
    hasAttribute: (n) => attrs.has(n),
    getAttribute: (n) => attrs.get(n) ?? null,
    setAttribute: (n, v) => void attrs.set(n, v),
    removeAttribute: (n) => void attrs.delete(n),
    querySelector: () => (focusable ? {} : null),
  };
}

describe('scroll regions reachable by keyboard (QA pass, 16 Dec 2026)', () => {
  it('gives a sideways-scrolling table a tab stop', () => {
    const el = area(600, 390);
    expect(syncScrollRegion(el, 'auto')).toBe(true);
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it('leaves areas that fit, or that do not scroll, alone', () => {
    const fits = area(390, 390);
    expect(syncScrollRegion(fits, 'auto')).toBe(false);
    expect(fits.hasAttribute('tabindex')).toBe(false);
    const clipped = area(600, 390);
    expect(syncScrollRegion(clipped, 'visible')).toBe(false);
  });

  it('does not add a stop when the area already holds a link or button', () => {
    const el = area(600, 390, true);
    expect(syncScrollRegion(el, 'auto')).toBe(false);
    expect(el.hasAttribute('tabindex')).toBe(false);
  });

  it('removes only its own stop when the window grows', () => {
    const el = area(600, 390);
    syncScrollRegion(el, 'auto');
    (el as { clientWidth: number }).clientWidth = 1200;
    expect(syncScrollRegion(el, 'auto')).toBe(false);
    expect(el.hasAttribute('tabindex')).toBe(false);
    const own = area(390, 390);
    own.setAttribute('tabindex', '0');
    syncScrollRegion(own, 'auto');
    expect(own.getAttribute('tabindex')).toBe('0');
  });
});
