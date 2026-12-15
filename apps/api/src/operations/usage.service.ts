import { Inject, Injectable } from '@nestjs/common';
import type { PlatformUsage } from '@jays/contracts';
import type { Db } from '@jays/db';
import { FREE_TIER_LIMITS } from '@jays/domain';
import { sql } from 'kysely';
import { CLOCK, type Clock } from '../common/clock.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';
import { EMAIL_BUDGET, type EmailBudget } from '../notify/email-budget.js';

/**
 * Free-plan usage for the admin dashboard (ADR-0024, ADR-0033, ADR-0041): database size on Render
 * PostgreSQL and stored files on Vercel Blob against the plan allowances, plus notification
 * volumes, so the team sees a limit coming before a platform refuses work. File sizes come from
 * the API's own records of accepted files, not from a call to the storage platform.
 */
@Injectable()
export class UsageService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(EMAIL_BUDGET) private readonly email: EmailBudget,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  async usage(): Promise<PlatformUsage> {
    const { rows } = await sql<{ database: string; files: string }>`
      SELECT
        pg_database_size(current_database())::text AS database,
        (
          coalesce((SELECT sum(size_bytes) FROM verification_documents), 0) +
          coalesce((SELECT sum(size_bytes) FROM media), 0) +
          coalesce((SELECT sum(size_bytes) FROM ticket_attachments), 0)
        )::text AS files`.execute(this.db);
    const inApp = await sql<{ today: string; month: string }>`
      SELECT
        count(*) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::text AS today,
        count(*)::text AS month
      FROM notifications
      WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`.execute(
      this.db,
    );
    const email = await this.email.usage();
    return {
      databaseBytes: {
        used: Number(rows[0]?.database ?? 0),
        limit: FREE_TIER_LIMITS.databaseBytes,
      },
      storageBytes: { used: Number(rows[0]?.files ?? 0), limit: FREE_TIER_LIMITS.storageBytes },
      emailActive: this.env.NOTIFY_PROVIDER === 'resend' || this.env.NOTIFY_PROVIDER === 'smtp',
      emailsToday: { used: email.day.sent, limit: email.day.limit },
      emailsThisMonth: { used: email.month.sent, limit: email.month.limit },
      inAppToday: Number(inApp.rows[0]?.today ?? 0),
      inAppThisMonth: Number(inApp.rows[0]?.month ?? 0),
      warnAt: FREE_TIER_LIMITS.warnAt,
      checkedAt: this.clock.now().toISOString(),
    };
  }
}
