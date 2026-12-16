import { describe, expect, it } from 'vitest';
import { adPeriod, adPhase, isCalendarDate, isNewBusiness, uaeMidnight, uaeToday } from './ads.js';

describe('paid placements', () => {
  it('uses UAE days', () => {
    expect(uaeToday(new Date('2027-01-09T20:30:00Z'))).toBe('2027-01-10');
    expect(uaeMidnight('2027-01-10').toISOString()).toBe('2027-01-09T20:00:00.000Z');
  });

  it('books whole weeks and calendar months', () => {
    const w = adPeriod('2027-01-10', 'week', 2);
    expect(w.endsAt.toISOString()).toBe('2027-01-23T20:00:00.000Z');
    expect(adPeriod('2027-01-31', 'month', 1).endsAt.toISOString()).toBe(
      '2027-02-27T20:00:00.000Z',
    );
    expect(adPeriod('2027-03-15', 'month', 3).endsAt.toISOString()).toBe(
      '2027-06-14T20:00:00.000Z',
    );
  });

  it('checks dates and phases', () => {
    expect(isCalendarDate('2027-02-29')).toBe(false);
    expect(isCalendarDate('2028-02-29')).toBe(true);
    const s = new Date('2027-01-10T00:00:00Z');
    const e = new Date('2027-01-17T00:00:00Z');
    expect(adPhase('pending', s, e, s)).toBe('awaiting_payment');
    expect(adPhase('booked', s, e, new Date('2027-01-09T00:00:00Z'))).toBe('scheduled');
    expect(adPhase('booked', s, e, s)).toBe('running');
    expect(adPhase('booked', s, e, e)).toBe('ended');
    expect(adPhase('canceled', s, e, s)).toBe('canceled');
  });

  it('limits the new-business spotlight to 90 days after approval', () => {
    const approved = new Date('2027-01-01T00:00:00Z');
    expect(isNewBusiness(approved, new Date('2027-03-31T00:00:00Z'))).toBe(true);
    expect(isNewBusiness(approved, new Date('2027-04-01T00:00:00Z'))).toBe(false);
    expect(isNewBusiness(null, approved)).toBe(false);
  });
});
