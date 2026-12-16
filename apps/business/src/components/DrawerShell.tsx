'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Portal frame: side nav on wide screens, a top bar with a menu button below 1280 px that opens
 * the same nav as a drawer. The drawer traps focus, closes on Escape or the scrim, and returns
 * focus to the menu button (docs/design-handoff/11-accessibility.md).
 */
export function DrawerShell({
  topbar,
  nav,
  children,
  menuLabel,
  closeLabel,
  tone,
}: {
  topbar: ReactNode;
  nav: ReactNode;
  children: ReactNode;
  menuLabel: string;
  closeLabel: string;
  tone: 'dark' | 'light';
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    toggle.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const el = drawer.current;
    el?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  return (
    <div className="shell" data-drawer={open ? 'open' : 'closed'}>
      <header className={`shell-topbar ${tone}`}>
        {topbar}
        <button
          ref={toggle}
          type="button"
          className="btn secondary drawer-toggle"
          aria-expanded={open}
          aria-controls="portal-nav"
          onClick={() => setOpen((v) => !v)}
        >
          {menuLabel}
        </button>
      </header>
      <button
        type="button"
        className="drawer-scrim"
        aria-label={closeLabel}
        tabIndex={-1}
        onClick={close}
      />
      <aside
        id="portal-nav"
        aria-label={menuLabel}
        ref={drawer}
        className={`sidenav ${tone}`}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) setOpen(false);
        }}
      >
        {nav}
      </aside>
      <div className="shell-main">{children}</div>
    </div>
  );
}
