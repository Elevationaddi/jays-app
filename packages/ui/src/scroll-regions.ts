/**
 * Keyboard access to areas that scroll sideways (wide tables on phones, the week calendar):
 * keyboard users can only scroll what they can focus (axe rule scrollable-region-focusable,
 * WCAG 2.1.1). Only areas that actually scroll get a tab stop, so wide screens keep the same tab
 * order. Found by the QA pass of 16 Dec 2026; portals call this from a small client component.
 */
export interface ScrollableLike {
  scrollWidth: number;
  clientWidth: number;
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  querySelector(selector: string): unknown;
}

export const SCROLL_REGION_SELECTOR = '.table-wrap, table, .cal-scroll';
const MARK = 'data-scroll-focus';
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Adds or removes the tab stop on one area; returns whether the area now has one from us. */
export function syncScrollRegion(el: ScrollableLike, overflowX: string): boolean {
  const scrolls = /(auto|scroll)/.test(overflowX) && el.scrollWidth > el.clientWidth + 1;
  const ours = el.hasAttribute(MARK);
  if (scrolls && !ours && !el.hasAttribute('tabindex') && !el.querySelector(FOCUSABLE)) {
    el.setAttribute('tabindex', '0');
    el.setAttribute(MARK, '');
    return true;
  }
  if (!scrolls && ours) {
    el.removeAttribute('tabindex');
    el.removeAttribute(MARK);
    return false;
  }
  return ours;
}
