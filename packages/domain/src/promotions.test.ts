import { describe, expect, it } from 'vitest';
import { priceOrder } from './commerce.js';
import {
  allocateDiscount,
  distanceMetres,
  normalizePromoCode,
  PROMO_CODE_PATTERN,
  promoDiscountFils,
  promoRefusal,
} from './promotions.js';

const percent = (v: number, max: number | null = null, min = 0) => ({
  discountType: 'percent' as const,
  discountValue: v,
  maxDiscountFils: max,
  minSubtotalFils: min,
});

describe('promotion codes (ADR-0042)', () => {
  it('rounds percent down, caps at the maximum and never exceeds the subtotal', () => {
    expect(promoDiscountFils(percent(10), 12_345)).toBe(1234);
    expect(promoDiscountFils(percent(50, 2_000), 10_000)).toBe(2_000);
    expect(
      promoDiscountFils({ ...percent(1), discountType: 'fixed', discountValue: 5_000 }, 3_000),
    ).toBe(3_000);
    expect(promoDiscountFils(percent(95), 10_000)).toBe(9_000);
  });

  it('gives nothing below the minimum subtotal', () => {
    expect(promoDiscountFils(percent(10, null, 20_000), 19_999)).toBe(0);
    expect(promoDiscountFils(percent(10, null, 20_000), 20_000)).toBe(2_000);
  });

  it('allocates a discount exactly, in proportion, without pushing a line below zero', () => {
    const parts = allocateDiscount([1, 1, 1], 2);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(2);
    expect(allocateDiscount([7_000, 3_000], 1_001)).toEqual([701, 300]);
    expect(allocateDiscount([100, 200], 1_000)).toEqual([100, 200]);
    expect(allocateDiscount([100], 0)).toEqual([0]);
  });

  it('refuses paused, expired, early and wrong-mode codes', () => {
    const base = {
      status: 'active' as const,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T00:00:00Z'),
      appliesTo: 'products' as const,
    };
    const mid = new Date('2026-12-10T00:00:00Z');
    expect(promoRefusal(base, 'products', mid)).toBeNull();
    expect(promoRefusal(base, 'services', mid)).toBe('WRONG_MODE');
    expect(promoRefusal({ ...base, status: 'paused' }, 'products', mid)).toBe('PAUSED');
    expect(promoRefusal(base, 'products', new Date('2026-11-30T00:00:00Z'))).toBe('NOT_STARTED');
    expect(promoRefusal(base, 'products', base.endsAt)).toBe('EXPIRED');
    expect(promoRefusal({ ...base, appliesTo: 'both' }, 'services', mid)).toBeNull();
  });

  it('normalises codes and validates their shape', () => {
    expect(normalizePromoCode('  welcome10 ')).toBe('WELCOME10');
    expect(PROMO_CODE_PATTERN.test('WELCOME10')).toBe(true);
    expect(PROMO_CODE_PATTERN.test('-BAD')).toBe(false);
    expect(PROMO_CODE_PATTERN.test('AB')).toBe(false);
  });

  it('measures distance between two points in Abu Dhabi', () => {
    // Corniche to Yas Island is roughly 25 to 30 km in a straight line.
    const d = distanceMetres({ lat: 24.4764, lng: 54.3226 }, { lat: 24.4886, lng: 54.6079 });
    expect(d).toBeGreaterThan(25_000);
    expect(d).toBeLessThan(31_000);
    expect(distanceMetres({ lat: 24, lng: 54 }, { lat: 24, lng: 54 })).toBe(0);
  });
});

describe('priceOrder with a seller-funded promotion', () => {
  const zone = { feeFils: 1_500, freeOverFils: 20_000, minDays: 1, maxDays: 2 };
  const rates = { standard: 500, zero_rated: 0, exempt: 0 } as const;
  const line = (variantId: string, businessId: string, unit: number, qty = 1) => ({
    variantId,
    productId: `p-${variantId}`,
    businessId,
    qty,
    unitPriceFils: unit,
    taxClass: 'standard' as const,
  });

  it('takes the discount off one business only, keeps totals exact and taxes the net', () => {
    const priced = priceOrder(
      [line('a1', 'A', 10_500), line('a2', 'A', 4_500), line('b1', 'B', 21_000)],
      new Map([
        ['A', zone],
        ['B', zone],
      ]),
      rates,
      undefined,
      undefined,
      new Map([['A', percent(10)]]),
    );
    const [a, b] = priced.groups;
    expect(a?.discountFils).toBe(1_500);
    expect(a?.lines.map((l) => l.discountFils)).toEqual([1_050, 450]);
    expect(a?.totalFils).toBe(15_000 - 1_500 + 1_500);
    expect(b?.discountFils).toBe(0);
    expect(priced.discountFils).toBe(1_500);
    expect(priced.totalFils).toBe((a?.totalFils ?? 0) + (b?.totalFils ?? 0));
    // VAT-inclusive 5%: tax on 9,450 net is 450.
    expect(a?.lines[0]?.taxFils).toBe(450);
  });

  it('judges free delivery on the subtotal after the discount', () => {
    const priced = priceOrder(
      [line('a1', 'A', 21_000)],
      new Map([['A', zone]]),
      rates,
      undefined,
      undefined,
      new Map([['A', percent(10)]]),
    );
    expect(priced.groups[0]?.deliveryFils).toBe(1_500);
  });

  it('discounts only the products a code names (ADR-0043)', () => {
    const priced = priceOrder(
      [line('a1', 'A', 10_000), line('a2', 'A', 5_000)],
      new Map([['A', zone]]),
      rates,
      undefined,
      undefined,
      new Map([['A', { ...percent(20), eligibleProductIds: ['p-a2'] }]]),
    );
    const [a] = priced.groups;
    // 20% of the eligible 5,000 only; the other line keeps its full price.
    expect(a?.discountFils).toBe(1_000);
    expect(a?.lines.map((l) => l.discountFils)).toEqual([0, 1_000]);
  });

  it('gives nothing when no line is eligible', () => {
    const priced = priceOrder(
      [line('a1', 'A', 10_000)],
      new Map([['A', zone]]),
      rates,
      undefined,
      undefined,
      new Map([['A', { ...percent(20), eligibleProductIds: ['p-zz'] }]]),
    );
    expect(priced.groups[0]?.discountFils).toBe(0);
  });
});
