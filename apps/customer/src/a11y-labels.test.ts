import { describe, expect, it } from 'vitest';
import { heroLabel, productCardLabel } from './a11y-labels';

// The hosted QA scan (axe label-content-name-mismatch) found cards whose name skipped visible text.
const words = (s: string) =>
  s
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');

describe('accessible names include the visible text in order', () => {
  it('hero keeps its visible line', () => {
    const visible = 'New this week Winter Glow Week Twelve picks Shop the collection';
    const name = heroLabel({
      kicker: 'New this week',
      title: 'Winter Glow Week',
      line: 'Twelve picks',
      link: 'Shop the collection',
    });
    expect(words(name)).toContain(visible);
  });

  it('product card starts with brand and title', () => {
    const name = productCardLabel({
      brand: 'Oud House',
      title: 'Shaving Cream',
      price: 'AED 55.00',
    });
    expect(words(name)).toBe('Oud House Shaving Cream AED 55 00');
    expect(
      productCardLabel({ soldOut: 'Sold out', brand: 'B', title: 'T', price: 'AED 1.00' }),
    ).toMatch(/^Sold out, B, T/);
  });

  it('product card with a was-price keeps the struck price as shown (F-BUG-014)', () => {
    const visible = 'Oud House Shaving Cream AED 55 00 AED 65 00';
    const name = productCardLabel({
      brand: 'Oud House',
      title: 'Shaving Cream',
      price: 'AED 55.00',
      was: 'AED 65.00',
    });
    expect(words(name)).toBe(visible);
    expect(name).not.toMatch(/was/i);
  });
});
