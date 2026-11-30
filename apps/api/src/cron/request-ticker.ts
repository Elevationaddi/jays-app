import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Db } from '@jays/db';
import type { NextFunction, Request, Response } from 'express';
import { sql } from 'kysely';
import { CLOCK, type Clock } from '../common/clock.js';
import { DB } from '../common/tokens.js';
import { CRON_SCHEDULES, CronRunner, type CronSchedule } from './cron-runner.js';

/** How often each schedule may run, in seconds. */
export const TICK_INTERVALS: Readonly<Record<CronSchedule, number>> = {
  minute: 60,
  'five-minutes': 300,
  hourly: 3600,
};

/** An instance looks at the table at most this often, so busy traffic adds no database load. */
const CHECK_EVERY_MS = 15_000;

type WaitUntil = (promise: Promise<unknown>) => void;

/**
 * Vercel's request context, as read by `@vercel/functions`' `waitUntil`: it keeps the function
 * alive until the promise settles after the response has gone. Absent elsewhere.
 */
function vercelWaitUntil(): WaitUntil | undefined {
  const holder = (globalThis as Record<symbol, unknown>)[Symbol.for('@vercel/request-context')] as
    { get?: () => { waitUntil?: WaitUntil } | undefined } | undefined;
  return holder?.get?.()?.waitUntil;
}

/**
 * Request-driven schedules (ADR-0044). The Vercel Hobby plan runs cron once a day, but unpaid
 * orders, booking holds, notifications and simulated payment webhooks need a run every minute.
 * With REQUEST_TICKS=on, every finished API request may start the schedules that are due:
 * - each schedule is claimed in one statement, so across instances it runs at most once per
 *   interval and two runs never overlap;
 * - the work runs after the response is sent (Vercel `waitUntil`), so nobody waits for it;
 * - every step is idempotent (ADR-0033), so a late or skipped run is caught up by the next one.
 * When no one uses the site nothing runs; the first request afterwards catches up.
 */
@Injectable()
export class RequestTicker {
  private readonly log = new Logger('RequestTicker');
  private lastCheck = 0;
  private running = false;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CronRunner) private readonly runner: CronRunner,
  ) {}

  middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      // Read while the request's context is current; the finish event may run outside it.
      const waitUntil = vercelWaitUntil();
      res.once('finish', () => {
        const work = this.maybeTick();
        if (waitUntil) waitUntil(work);
      });
      next();
    };
  }

  /** Runs the schedules that are due. Never throws. Returns the schedules it ran. */
  async maybeTick(): Promise<CronSchedule[]> {
    const nowMs = Date.now();
    if (this.running || nowMs - this.lastCheck < CHECK_EVERY_MS) return [];
    this.lastCheck = nowMs;
    this.running = true;
    const ran: CronSchedule[] = [];
    try {
      for (const schedule of Object.keys(CRON_SCHEDULES) as CronSchedule[]) {
        if (!(await this.claim(schedule))) continue;
        const results = await this.runner.run(schedule);
        ran.push(schedule);
        if (Object.values(results).includes('failed')) {
          this.log.warn({ schedule, results }, 'request tick finished with failures');
        }
      }
    } catch (error) {
      this.log.error({ err: error }, 'request tick failed');
    } finally {
      this.running = false;
    }
    return ran;
  }

  /** Moves the schedule's last run forward if its interval has passed. True if this call won. */
  async claim(schedule: CronSchedule): Promise<boolean> {
    const now = this.clock.now();
    const due = new Date(now.getTime() - TICK_INTERVALS[schedule] * 1000 + 1000);
    const { rows } = await sql<{ schedule: string }>`
      INSERT INTO cron_ticks (schedule, last_run_at) VALUES (${schedule}, ${now})
      ON CONFLICT (schedule) DO UPDATE SET last_run_at = EXCLUDED.last_run_at
      WHERE cron_ticks.last_run_at < ${due}
      RETURNING schedule`.execute(this.db);
    return rows.length === 1;
  }
}
