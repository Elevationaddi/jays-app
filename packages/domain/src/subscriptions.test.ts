import { describe, expect, it } from 'vitest';
import {
  annualCancellationRefund,
  changeKind,
  graceNoticeDays,
  monthsElapsed,
  periodEnd,
  planFitProblems,
  releasedAfter,
  unusedShare,
  upgradeCharge,
  vatOnNet,
} from './subscriptions.js';

const d = (s: string) => new Date(s);

describe('subscription periods', () => {
  it('adds a calendar month and clamps to the end of a shorter month', () => {
    expect(periodEnd(d('2026-01-31T08:00:00Z'), 'month').toISOString()).toBe(
      '2026-02-28T08:00:00.000Z',
    );
    expect(periodEnd(d('2026-12-15T10:00:00Z'), 'month').toISOString()).toBe(
      '2027-01-15T10:00:00.000Z',
    );
    expect(periodEnd(d('2028-02-29T00:00:00Z'), 'year').toISOString()).toBe(
      '2029-02-28T00:00:00.000Z',
    );
  });

  it('counts whole months for annual revenue release without losing a fil', () => {
    const start = d('2026-01-31T00:00:00Z');
    expect(monthsElapsed(start, d('2026-02-27T00:00:00Z'), 12)).toBe(0);
    expect(monthsElapsed(start, d('2026-02-28T00:00:00Z'), 12)).toBe(1);
    expect(monthsElapsed(start, d('2030-01-01T00:00:00Z'), 12)).toBe(12);
    expect(releasedAfter(399_000, 12, 1)).toBe(33_250);
    expect(releasedAfter(100_001, 12, 12)).toBe(100_001);
    expect(releasedAfter(100_001, 12, 11)).toBe(91_667);
  });
});

describe('upgrade credit and refunds (M-08)', () => {
  const start = d('2026-12-01T00:00:00Z');
  const end = d('2026-12-31T00:00:00Z');

  it('credits the unused part of the period, half-up', () => {
    expect(unusedShare(19_900, start, end, d('2026-12-16T00:00:00Z'))).toBe(9_950);
    expect(unusedShare(19_900, start, end, end)).toBe(0);
    expect(unusedShare(19_900, start, end, start)).toBe(19_900);
    expect(
      upgradeCharge({
        newAmountFils: 39_900,
        paidForPeriodFils: 19_900,
        periodStart: start,
        periodEnd: end,
        at: d('2026-12-16T00:00:00Z'),
      }),
    ).toEqual({ creditFils: 9_950, netFils: 29_950 });
  });

  it('classifies moves: higher price or monthly to annual is an upgrade', () => {
    const retailMonth = { planKey: 'plan.retail', interval: 'month' as const, amountFils: 19_900 };
    const completeMonth = {
      planKey: 'plan.complete',
      interval: 'month' as const,
      amountFils: 39_900,
    };
    const retailYear = { planKey: 'plan.retail', interval: 'year' as const, amountFils: 199_000 };
    expect(changeKind(retailMonth, retailMonth)).toBe('same');
    expect(changeKind(retailMonth, completeMonth)).toBe('upgrade');
    expect(changeKind(completeMonth, retailMonth)).toBe('downgrade');
    expect(changeKind(retailMonth, retailYear)).toBe('upgrade');
    expect(changeKind(retailYear, retailMonth)).toBe('downgrade');
  });

  it('refunds annual plans in proportion only inside the window', () => {
    const yStart = d('2026-12-01T00:00:00Z');
    const yEnd = periodEnd(yStart, 'year');
    const base = { paidFils: 365_000, periodStart: yStart, periodEnd: yEnd, windowDays: 14 };
    expect(
      annualCancellationRefund({ ...base, interval: 'year', at: d('2026-12-11T00:00:00Z') }),
    ).toBe(355_000);
    expect(
      annualCancellationRefund({ ...base, interval: 'year', at: d('2026-12-15T00:00:00Z') }),
    ).toBeNull();
    expect(
      annualCancellationRefund({ ...base, interval: 'month', at: d('2026-12-02T00:00:00Z') }),
    ).toBeNull();
  });

  it('adds VAT only once registered', () => {
    expect(vatOnNet(19_900, 500, false)).toBe(0);
    expect(vatOnNet(19_900, 500, true)).toBe(995);
  });
});

describe('grace and plan fit', () => {
  it('sends grace notices on days 0, 3 and 6 of a 7-day grace', () => {
    expect(graceNoticeDays(7)).toEqual([0, 3, 6]);
    expect(graceNoticeDays(1)).toEqual([0]);
    expect(graceNoticeDays(0)).toEqual([]);
  });

  it('refuses a plan that does not cover the modes or the team', () => {
    const base = {
      planModes: ['shop'],
      businessModes: ['shop'],
      teamAccounts: 3,
      branches: 1,
      activeTeamAccounts: 3,
      activeBranches: 1,
    };
    expect(planFitProblems(base)).toEqual([]);
    expect(planFitProblems({ ...base, businessModes: ['shop', 'services'] })).toEqual([
      'mode_not_covered',
    ]);
    expect(planFitProblems({ ...base, activeTeamAccounts: 4, activeBranches: 2 })).toEqual([
      'too_many_team_accounts',
      'too_many_branches',
    ]);
    expect(planFitProblems({ ...base, teamAccounts: null, activeTeamAccounts: 40 })).toEqual([]);
  });
});
