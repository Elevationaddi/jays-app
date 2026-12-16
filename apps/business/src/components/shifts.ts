import type { Staff } from '@jays/contracts';

/** Short day names, Sunday first (2026-12-13 was a Sunday). */
export function dayNames(lang: string) {
  const fmt = new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' });
  return Array.from({ length: 7 }, (_, d) => fmt.format(new Date(Date.UTC(2026, 11, 13 + d))));
}

/** "Sun–Thu 10:00–19:00": consecutive days with the same hours are joined into a range. */
export function shiftSummary(shifts: Staff['shifts'], days: string[]): string[] {
  const byHours = new Map<string, number[]>();
  for (const s of [...shifts].sort((a, b) => a.weekday - b.weekday)) {
    const key = `${s.start}–${s.end}`;
    byHours.set(key, [...(byHours.get(key) ?? []), s.weekday]);
  }
  const out: string[] = [];
  for (const [hours, list] of byHours) {
    const runs: string[] = [];
    let from = list[0]!;
    let prev = from;
    for (const d of [...list.slice(1), -1]) {
      if (d === prev + 1) {
        prev = d;
        continue;
      }
      runs.push(from === prev ? days[from]! : `${days[from]}–${days[prev]}`);
      from = d;
      prev = d;
    }
    out.push(`${runs.join(', ')} ${hours}`);
  }
  return out;
}
