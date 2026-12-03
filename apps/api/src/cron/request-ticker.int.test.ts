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

describe('GET /v1/health/jobs (ADR-0048)', () => {
  const at = (minutesAgo: number) => new Date(h.clock.now().getTime() - minutesAgo * 60_000);
  const setMinute = (values: {
    last_run_at: Date;
    last_finished_at: Date | null;
    last_failed_steps?: string[];
  }) =>
    h.db
      .updateTable('cron_ticks')
      .set({ last_failed_steps: [], ...values })
      .where('schedule', '=', 'minute')
      .execute();

  it('records every run and reports ok, idle, stuck and failing jobs', async () => {
    await h.db.deleteFrom('cron_ticks').execute();
    expect((await h.http().get('/v1/health/jobs').expect(200)).body.status).toBe('idle');
    (h.app.get(RequestTicker) as unknown as { lastCheck: number }).lastCheck = 0;
    await h.app.get(RequestTicker).maybeTick();
    const ok = await h.http().get('/v1/health/jobs').expect(200);
    expect(ok.body.status).toBe('ok');
    expect(ok.body.schedules).toHaveLength(3);
    for (const s of ok.body.schedules) {
      expect(s.failedSteps).toEqual([]);
      expect(s.minutesAgo).toBe(0);
    }

    // Nobody used the site for an hour: request-driven schedules are idle, not broken.
    await setMinute({ last_run_at: at(60), last_finished_at: at(60) });
    expect((await h.http().get('/v1/health/jobs').expect(200)).body.status).toBe('idle');

    // A run was claimed 20 minutes after the last one finished and never finished: stuck.
    await setMinute({ last_run_at: at(0), last_finished_at: at(20) });
    expect((await h.http().get('/v1/health/jobs').expect(503)).body.status).toBe('stale');

    await setMinute({
      last_run_at: at(0),
      last_finished_at: at(0),
      last_failed_steps: ['notifications'],
    });
    const failing = await h.http().get('/v1/health/jobs').expect(503);
    expect(failing.body.status).toBe('failing');
    expect(
      failing.body.schedules.find((s: { schedule: string }) => s.schedule === 'minute').failedSteps,
    ).toEqual(['notifications']);
  });
});
