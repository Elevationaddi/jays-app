'use client';

import { SCROLL_REGION_SELECTOR, syncScrollRegion } from '@jays/ui';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/** Gives sideways-scrolling tables a keyboard tab stop (packages/ui/src/scroll-regions.ts). */
export function ScrollRegions() {
  const path = usePathname();
  useEffect(() => {
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const el of document.querySelectorAll<HTMLElement>(SCROLL_REGION_SELECTOR)) {
          syncScrollRegion(el, getComputedStyle(el).overflowX);
        }
      });
    };
    sync();
    window.addEventListener('resize', sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', sync);
    };
  }, [path]);
  return null;
}
