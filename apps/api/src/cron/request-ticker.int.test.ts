import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../testing/harness.js';
import { RequestTicker } from './request-ticker.js';

// Vercel Hobby mode (ADR-0044): schedules run after ordinary requests, claimed in the database.
let h: Harness;
beforeAll(async () => {
  h = await startHarness({
    env: {
      RATE_LIMIT_STORE: 'postgres',
      SCHEDULERS: 'off',
      REQUEST_TICKS: 'on',
      CRON_SECRET: 'fictional-cron-secret-for-tests-000000',
      DB_POOL_MAX: '3',
    },
  });
  await h.db.deleteFrom('cron_ticks').execute();
});
afterAll(async () => {
  await h.close();
});

describe('request ticker (ADR-0044)', () => {
  it('claims each schedule once per interval, across instances', async () => {
    const ticker = h.app.get(RequestTicker);
    expect(await ticker.claim('minute')).toBe(true);
    // A second instance (or a second request) inside the interval does not run it again.
    expect(await ticker.claim('minute')).toBe(false);
    const claims = await Promise.all([1, 2, 3, 4].map(() => ticker.claim('five-minutes')));
    expect(claims.filter(Boolean)).toHaveLength(1);
    h.clock.advance(61);
    expect(await ticker.claim('minute')).toBe(true);
    expect(await ticker.claim('five-minutes')).toBe(false);
    h.clock.advance(300);
    expect(await ticker.claim('five-minutes')).toBe(true);
  });

  it('runs due schedules after a request and records them', async () => {
    await h.db.deleteFrom('cron_ticks').execute();
    const ticker = h.app.get(RequestTicker);
    const ran = await ticker.maybeTick();
    expect(ran).toEqual(['minute', 'five-minutes', 'hourly']);
    const rows = await h.db.selectFrom('cron_ticks').select('schedule').execute();
    expect(rows.map((r) => r.schedule).sort()).toEqual(['five-minutes', 'hourly', 'minute']);
    // Checked at most every 15 seconds per instance: an immediate second call does nothing.
    expect(await ticker.maybeTick()).toEqual([]);
  });

  it('a finished request starts a tick', async () => {
    await h.db.deleteFrom('cron_ticks').execute();
    (h.app.get(RequestTicker) as unknown as { lastCheck: number }).lastCheck = 0;
    await h.http().get('/v1/health').expect(200);
    await expect
      .poll(async () => (await h.db.selectFrom('cron_ticks').select('schedule').execute()).length)
      .toBe(3);
  });
});
