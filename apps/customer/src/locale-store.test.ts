import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));

const { applyDocumentLocale, savedLocale, saveLocale } = await import('./locale-store');

describe('language kept in the browser (QA F-BUG-002)', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  });

  it('returns nothing before a choice is made', () => {
    expect(savedLocale()).toBeNull();
  });

  it('remembers Arabic and English across reloads', () => {
    saveLocale('ar');
    expect(savedLocale()).toBe('ar');
    saveLocale('en');
    expect(savedLocale()).toBe('en');
  });

  it('ignores an unknown stored value', () => {
    (globalThis as unknown as { localStorage: Storage }).localStorage.setItem('jays.locale', 'xx');
    expect(savedLocale()).toBeNull();
  });

  it('works when storage is blocked', () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(savedLocale()).toBeNull();
    expect(() => saveLocale('ar')).not.toThrow();
  });
});

describe('page language and direction follow the app (QA F-BUG-019)', () => {
  it('sets lang and dir on the document', () => {
    const root = { lang: 'en', dir: '' };
    (globalThis as { document?: unknown }).document = { documentElement: root };
    applyDocumentLocale('ar');
    expect(root).toEqual({ lang: 'ar', dir: 'rtl' });
    applyDocumentLocale('en');
    expect(root).toEqual({ lang: 'en', dir: 'ltr' });
    delete (globalThis as { document?: unknown }).document;
  });
});
