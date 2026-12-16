import { describe, expect, it } from 'vitest';
import { shoppingQuote } from './shopping.js';

describe('shopping quotes', () => {
  it('matches the approved example: 5,000 goods + 350 labour at 6% = 5,671', () => {
    const q = shoppingQuote({
      goodsFils: 500_000,
      labourFils: 35_000,
      arrangementFils: 0,
      deliveryFils: 0,
      feeBps: 600,
      arrangementCommissionBps: 1_000,
      labourCommissionBps: 0,
    });
    expect(q).toMatchObject({ feeFils: 32_100, totalFils: 567_100, platformFils: 32_100 });
  });

  it('keeps delivery and arrangements outside the fee and takes 10% of the arrangement', () => {
    const q = shoppingQuote({
      goodsFils: 100_000,
      labourFils: 10_000,
      arrangementFils: 40_000,
      deliveryFils: 5_000,
      feeBps: 600,
      arrangementCommissionBps: 1_000,
      labourCommissionBps: 0,
    });
    expect(q.feeFils).toBe(6_600);
    expect(q.arrangementCommissionFils).toBe(4_000);
    expect(q.floristFils).toBe(36_000);
    expect(q.totalFils).toBe(161_600);
  });
});
