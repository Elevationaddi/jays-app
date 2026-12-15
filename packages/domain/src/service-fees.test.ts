import { describe, expect, it } from 'vitest';
import { MoneyError } from './money.js';
import {
  pricingModelAt,
  serviceFeeForFirstRefund,
  serviceFeeRefund,
  serviceFeeRuleFor,
  serviceFeesFor,
  type ServiceFeeRule,
} from './service-fees.js';

const T0 = new Date('2026-12-15T00:00:00Z');
let n = 0;
const rule = (over: Partial<ServiceFeeRule>): ServiceFeeRule => ({
  id: `r${++n}`,
  mode: 'shop',
  planKey: null,
  businessId: null,
  categoryId: null,
  emirate: null,
  feeBps: 1_000,
  effectiveAt: T0,
  ...over,
});

describe('serviceFeeRuleFor (M-06 precedence)', () => {
  const rules = [
    rule({ id: 'platform', feeBps: 1_100 }),
    rule({ id: 'retail', planKey: 'plan.retail', feeBps: 1_200 }),
    rule({ id: 'complete', planKey: 'plan.complete', feeBps: 1_000 }),
    rule({ id: 'complete-svc', mode: 'services', planKey: 'plan.complete', feeBps: 1_200 }),
    rule({ id: 'emirate', emirate: 'DXB', feeBps: 900 }),
    rule({ id: 'cat', categoryId: 'perfume', feeBps: 800 }),
    rule({ id: 'plan-cat', planKey: 'plan.retail', categoryId: 'skincare', feeBps: 700 }),
    rule({ id: 'biz', businessId: 'b1', feeBps: 600 }),
    rule({ id: 'biz-cat', businessId: 'b1', categoryId: 'perfume', feeBps: 500 }),
  ];
  const ctx = (over: Partial<Parameters<typeof serviceFeeRuleFor>[1]>) => ({
    mode: 'shop' as const,
    planKey: 'plan.retail',
    businessId: 'b9',
    categoryPath: [] as string[],
    emirate: 'AUH',
    ...over,
  });
  const id = (c: Parameters<typeof serviceFeeRuleFor>[1]) => serviceFeeRuleFor(rules, c, T0)?.id;

  it('walks business+category, business, plan+category, category, emirate, plan, platform', () => {
    expect(id(ctx({ businessId: 'b1', categoryPath: ['oud', 'perfume'] }))).toBe('biz-cat');
    expect(id(ctx({ businessId: 'b1', categoryPath: ['skincare'] }))).toBe('biz');
    expect(id(ctx({ categoryPath: ['skincare'] }))).toBe('plan-cat');
    expect(id(ctx({ planKey: 'plan.complete', categoryPath: ['skincare'] }))).toBe('complete');
    expect(id(ctx({ categoryPath: ['oud', 'perfume'] }))).toBe('cat');
    expect(id(ctx({ emirate: 'DXB' }))).toBe('emirate');
    expect(id(ctx({}))).toBe('retail');
    expect(id(ctx({ planKey: null }))).toBe('platform');
    expect(id(ctx({ mode: 'services', planKey: 'plan.complete' }))).toBe('complete-svc');
    expect(id(ctx({ mode: 'services', planKey: 'plan.services' }))).toBeUndefined();
  });

  it('uses the version in force and ignores future rules', () => {
    const later = [
      rule({ id: 'old', planKey: 'plan.x', feeBps: 1_200 }),
      rule({
        id: 'new',
        planKey: 'plan.x',
        feeBps: 1_300,
        effectiveAt: new Date('2027-03-01T00:00:00Z'),
      }),
    ];
    const c = ctx({ planKey: 'plan.x', emirate: null });
    expect(serviceFeeRuleFor(later, c, new Date('2027-01-01T00:00:00Z'))?.id).toBe('old');
    expect(serviceFeeRuleFor(later, c, new Date('2027-03-01T00:00:00Z'))?.id).toBe('new');
  });
});

describe('serviceFeesFor', () => {
  it('charges each line half-up and adds them up', () => {
    // 12% of 99.95 = 11.994 -> 11.99; 10% of 0.05 = 0.005 -> 0.01.
    expect(
      serviceFeesFor([
        { baseFils: 9_995, feeBps: 1_200 },
        { baseFils: 5, feeBps: 1_000 },
      ]),
    ).toEqual({
      lineFees: [1_199, 1],
      totalFils: 1_200,
    });
  });

  it('matches the brief: Complete 10% on products and 12% on services in one basket', () => {
    const r = serviceFeesFor([
      { baseFils: 20_000, feeBps: 1_000 },
      { baseFils: 30_000, feeBps: 1_200 },
    ]);
    expect(r).toEqual({ lineFees: [2_000, 3_600], totalFils: 5_600 });
  });

  it('applies a minimum and maximum only when set, spread in proportion', () => {
    const lines = [
      { baseFils: 1_000, feeBps: 1_200 },
      { baseFils: 3_000, feeBps: 1_200 },
    ];
    expect(serviceFeesFor(lines).totalFils).toBe(480);
    const min = serviceFeesFor(lines, { minFils: 1_000, maxFils: null });
    expect(min).toEqual({ lineFees: [250, 750], totalFils: 1_000 });
    const max = serviceFeesFor(lines, { minFils: null, maxFils: 401 });
    expect(max.totalFils).toBe(401);
    expect(max.lineFees.reduce((t, x) => t + x, 0)).toBe(401);
    expect(
      serviceFeesFor([{ baseFils: 1_000, feeBps: 0 }], { minFils: 500, maxFils: null }).totalFils,
    ).toBe(0);
  });

  it('refuses bad input', () => {
    expect(() => serviceFeesFor([{ baseFils: -1, feeBps: 100 }])).toThrow(MoneyError);
    expect(() => serviceFeesFor([{ baseFils: 1, feeBps: 10_001 }])).toThrow(MoneyError);
  });
});

describe('serviceFeeRefund (M-07)', () => {
  it('returns the fee in proportion and the rest on the last refund', () => {
    const line = { lineBaseFils: 10_000, lineFeeFils: 1_200 };
    const first = serviceFeeRefund({
      ...line,
      baseRefundedFils: 0,
      feeRefundedFils: 0,
      refundBaseFils: 3_333,
    });
    expect(first).toBe(400);
    const second = serviceFeeRefund({
      ...line,
      baseRefundedFils: 3_333,
      feeRefundedFils: first,
      refundBaseFils: 3_333,
    });
    expect(second).toBe(400);
    const last = serviceFeeRefund({
      ...line,
      baseRefundedFils: 6_666,
      feeRefundedFils: 800,
      refundBaseFils: 3_334,
    });
    expect(first + second + last).toBe(1_200);
  });

  it('refuses refunds beyond what is left', () => {
    expect(() =>
      serviceFeeRefund({
        lineBaseFils: 100,
        lineFeeFils: 12,
        baseRefundedFils: 50,
        feeRefundedFils: 6,
        refundBaseFils: 51,
      }),
    ).toThrow(MoneyError);
  });
});

describe('pricingModelAt', () => {
  it('defaults to the legacy commission and switches at the cutover', () => {
    expect(pricingModelAt([], T0)).toBe('legacy_commission');
    const h = [{ model: 'subscription' as const, effectiveAt: new Date('2027-01-01T00:00:00Z') }];
    expect(pricingModelAt(h, T0)).toBe('legacy_commission');
    expect(pricingModelAt(h, new Date('2027-01-01T00:00:00Z'))).toBe('subscription');
  });

  it('shows the fee a booking cancellation returns', () => {
    const base = { priceFils: 11_000, feeBaseFils: 10_000, feeFils: 1_400 };
    expect(serviceFeeForFirstRefund({ ...base, refundFils: 11_000, nonItemFils: 1_000 })).toBe(
      1_400,
    );
    // Late cancellation: half the service back, travel kept by the business.
    expect(serviceFeeForFirstRefund({ ...base, refundFils: 5_000, nonItemFils: 0 })).toBe(700);
    expect(serviceFeeForFirstRefund({ ...base, refundFils: 0, nonItemFils: 0 })).toBe(0);
    expect(
      serviceFeeForFirstRefund({ ...base, feeFils: 0, refundFils: 5_000, nonItemFils: 0 }),
    ).toBe(0);
  });
});
