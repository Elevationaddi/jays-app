import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Db, JOB_SQL, type SqlJobName } from '@jays/db';
import { sql } from 'kysely';
import { NotificationsService } from '../aftercare/notifications.service.js';
import { PostgresRateLimiter } from '../common/rate-limit.js';
import { DB } from '../common/tokens.js';
import { FinanceScheduler } from '../finance/finance-scheduler.js';
import { MockPaymentProvider } from '../payments/mock-provider.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/provider.js';

/**
 * What each schedule runs (ADR-0033). Every step is idempotent and safe to overlap with another
 * run or another instance: database functions take their own locks, the outbox is claimed with
 * SKIP LOCKED, and daily reconciliation and weekly payouts claim their row first.
 */
export const CRON_SCHEDULES = {
  /**
   * Every minute: notifications, expiring unpaid orders and booking holds, and the simulated
   * payment system's queued webhooks (ADR-0041; nothing to do with a real provider).
   */
  minute: [
    'notifications',
    'expire-unpaid-orders',
    'expire-booking-holds',
    'simulated-payment-webhooks',
  ],
  /**
   * Every 5 minutes: booking reminders, old rate-limit windows, low-stock alerts, risk flags and
   * the platform health check (ADR-0045).
   */
  'five-minutes': [
    'booking-reminders',
    'rate-limit-cleanup',
    'low-stock-alerts',
    'risk-and-health',
  ],
  /**
   * Hourly: payout eligibility, account deletions, daily reconciliation, weekly payouts and the
   * pilot "commission changes soon" notices.
   */
  hourly: ['mark-earnings-eligible', 'complete-account-deletions', 'finance'],
} as const satisfies Record<string, readonly string[]>;
export type CronSchedule = keyof typeof CRON_SCHEDULES;
type Step = (typeof CRON_SCHEDULES)[CronSchedule][number];

/** Up to 10 batches of 50 notifications per minute run; stops early when the outbox drains. */
const NOTIFY_BATCHES = 10;
const NOTIFY_BATCH_SIZE = 50;

export type CronResults = Record<string, number | 'failed'>;

/**
 * Runs one schedule's steps (ADR-0033). Used by the protected cron routes and, on hosts whose cron
 * cannot run every minute, by the request ticker (ADR-0044).
 */
@Injectable()
export class CronRunner {
  private readonly log = new Logger('Cron');

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(FinanceScheduler) private readonly finance: FinanceScheduler,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
  ) {}

  async run(schedule: CronSchedule): Promise<CronResults> {
    const results: CronResults = {};
    for (const step of CRON_SCHEDULES[schedule]) {
      try {
        results[step] = await this.step(step);
      } catch (error) {
        // One failing step does not stop the others; the run reports failure so it is visible.
        this.log.error({ err: error, step }, 'cron step failed');
        results[step] = 'failed';
      }
    }
    return results;
  }

  private async step(step: Step): Promise<number> {
    switch (step) {
      case 'notifications': {
        let total = 0;
        for (let i = 0; i < NOTIFY_BATCHES; i++) {
          const sent = await this.notifications.dispatch(NOTIFY_BATCH_SIZE);
          total += sent;
          if (sent < NOTIFY_BATCH_SIZE) break;
        }
        return total;
      }
      case 'simulated-payment-webhooks':
        return this.payments instanceof MockPaymentProvider
          ? (await this.payments.deliverPending(50)).delivered
          : 0;
      case 'rate-limit-cleanup':
        return PostgresRateLimiter.cleanup(this.db);
      case 'finance': {
        await this.finance.tick();
        return 0;
      }
      default:
        return this.sqlJob(step);
    }
  }

  private async sqlJob(name: SqlJobName): Promise<number> {
    const { rows } = await sql<{ n: number | string | null }>`${sql.raw(JOB_SQL[name])}`.execute(
      this.db,
    );
    return Number(rows[0]?.n ?? 0);
  }
}
