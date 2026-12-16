/**
 * Paid placements (ADR-0049 C5b). Dates are whole days in UAE time (UTC+4, no daylight saving):
 * a placement booked from 2027-01-10 for 2 weeks runs from 00:00 on 10 January to 00:00 on
 * 24 January, UAE time.
 */

const UAE_OFFSET_MS = 4 * 3_600_000;
const DAY_MS = 86_400_000;

/** A business counts as new for the New Business Spotlight for this many days after approval. */
export const NEW_BUSINESS_SPOTLIGHT_DAYS = 90;
/** How far ahead a placement can start. */
export const AD_BOOKING_HORIZON_DAYS = 90;

/** Today's date in the UAE, as YYYY-MM-DD. */
export function uaeToday(now: Date): string {
  return new Date(now.getTime() + UAE_OFFSET_MS).toISOString().slice(0, 10);
}

/** 00:00 UAE time on a YYYY-MM-DD date. */
export function uaeMidnight(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) - UAE_OFFSET_MS);
}

/** Whether a YYYY-MM-DD string is a real calendar date. */
export function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/**
 * The period a placement covers: whole weeks, or calendar months from the start day (a month
 * from 31 January ends on 28 February, never in March).
 */
export function adPeriod(
  startDate: string,
  unit: 'week' | 'month',
  units: number,
): { startsAt: Date; endsAt: Date } {
  const startsAt = uaeMidnight(startDate);
  if (unit === 'week')
    return { startsAt, endsAt: new Date(startsAt.getTime() + units * 7 * DAY_MS) };
  const [y, m, d] = startDate.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m - 1 + units + 1, 0)).getUTCDate();
  const end = Date.UTC(y, m - 1 + units, Math.min(d, lastDay));
  return { startsAt, endsAt: new Date(end - UAE_OFFSET_MS) };
}

export type AdPhase = 'awaiting_payment' | 'scheduled' | 'running' | 'ended' | 'canceled';

export function adPhase(
  status: 'pending' | 'booked' | 'canceled',
  startsAt: Date,
  endsAt: Date,
  now: Date,
): AdPhase {
  if (status === 'canceled') return 'canceled';
  if (status === 'pending') return 'awaiting_payment';
  if (now.getTime() < startsAt.getTime()) return 'scheduled';
  if (now.getTime() < endsAt.getTime()) return 'running';
  return 'ended';
}

/** Whether a business approved at `approvedAt` can still book the New Business Spotlight. */
export function isNewBusiness(approvedAt: Date | null, startsAt: Date): boolean {
  if (!approvedAt) return false;
  return startsAt.getTime() < approvedAt.getTime() + NEW_BUSINESS_SPOTLIGHT_DAYS * DAY_MS;
}
