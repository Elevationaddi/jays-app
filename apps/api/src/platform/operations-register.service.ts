import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  ClientErrorReportRequest,
  CreateIncidentRequest,
  IncidentDto,
  ReviewRiskFlagRequest,
  UpdateIncidentRequest,
} from '@jays/contracts';
import type { Db } from '@jays/db';
import { LIMITS } from '../auth/policy.js';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import { enforce, RATE_LIMITER, type RateLimiter } from '../common/rate-limit.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
/** Keeps personal data out of stored error reports: e-mail addresses and long digit runs. */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '[number]');
}

/**
 * Operations registers (ADR-0045): the security incident register (append-only timeline), risk
 * flags raised by the scheduled checks for human review, and error reports from the apps.
 */
@Injectable()
export class OperationsRegisterService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
  ) {}

  async listIncidents(): Promise<IncidentDto[]> {
    const rows = await this.db
      .selectFrom('security_incidents')
      .selectAll()
      .orderBy('detected_at', 'desc')
      .limit(200)
      .execute();
    return rows.map((r) => this.incidentView(r));
  }

  async getIncident(id: string): Promise<IncidentDto> {
    const row = await this.db
      .selectFrom('security_incidents')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw notFound();
    const events = await this.db
      .selectFrom('security_incident_events as e')
      .leftJoin('admin_accounts as a', 'a.id', 'e.created_by')
      .select(['e.id', 'e.kind', 'e.note', 'e.created_at', 'a.display_name', 'a.email'])
      .where('e.incident_id', '=', id)
      .orderBy('e.created_at', 'asc')
      .execute();
    return {
      ...this.incidentView(row),
      events: events.map((e) => ({
        id: e.id,
        kind: e.kind,
        note: e.note,
        by: e.display_name ?? e.email ?? 'admin',
        at: e.created_at.toISOString(),
      })),
    };
  }

  async createIncident(adminId: string, input: CreateIncidentRequest, meta: RequestMeta) {
    const now = this.clock.now();
    const detectedAt = input.detectedAt ? new Date(input.detectedAt) : now;
    if (detectedAt > now) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Detection time is in the future.', {
        detectedAt: ['must not be in the future'],
      });
    }
    const id = await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .insertInto('security_incidents')
        .values({
          title: input.title,
          severity: input.severity,
          summary: input.summary,
          personal_data_involved: input.personalDataInvolved,
          detected_at: detectedAt,
          owner_id: adminId,
          created_by: adminId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('security_incident_events')
        .values({
          incident_id: row.id,
          kind: 'created',
          note: input.summary.slice(0, 2000),
          created_by: adminId,
        })
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'incident.created',
        targetType: 'security_incident',
        targetId: row.id,
        reason: input.title,
        diff: { severity: input.severity, personalDataInvolved: input.personalDataInvolved },
        requestId: meta.requestId,
      });
      return row.id;
    });
    return this.getIncident(id);
  }

  async updateIncident(
    adminId: string,
    id: string,
    input: UpdateIncidentRequest,
    meta: RequestMeta,
  ) {
    const now = this.clock.now();
    await this.db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom('security_incidents')
        .select(['status', 'contained_at'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) throw notFound();
      const next = input.status ?? current.status;
      if (current.status === 'resolved' && next !== 'resolved') {
        throw new ApiError(
          409,
          'INCIDENT_RESOLVED',
          'A resolved incident cannot be reopened; open a new one.',
        );
      }
      if (next !== current.status) {
        await trx
          .updateTable('security_incidents')
          .set({
            status: next,
            contained_at: current.contained_at ?? (next === 'open' ? null : now),
            resolved_at: next === 'resolved' ? now : null,
          })
          .where('id', '=', id)
          .execute();
      }
      await trx
        .insertInto('security_incident_events')
        .values({
          incident_id: id,
          kind: next !== current.status ? 'status' : 'note',
          note: next !== current.status ? `${current.status} → ${next}: ${input.note}` : input.note,
          created_by: adminId,
        })
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'incident.updated',
        targetType: 'security_incident',
        targetId: id,
        reason: input.note,
        diff: { from: current.status, to: next },
        requestId: meta.requestId,
      });
    });
    return this.getIncident(id);
  }

  async listRiskFlags(status: 'open' | 'all' = 'open') {
    let q = this.db.selectFrom('risk_flags').selectAll().orderBy('created_at', 'desc').limit(200);
    if (status === 'open') q = q.where('status', '=', 'open');
    const rows = await q.execute();
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      subjectType: r.subject_type,
      subjectId: r.subject_id,
      details: r.details,
      status: r.status,
      reviewNote: r.review_note,
      reviewedAt: r.reviewed_at?.toISOString() ?? null,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async reviewRiskFlag(
    adminId: string,
    id: string,
    input: ReviewRiskFlagRequest,
    meta: RequestMeta,
  ) {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .updateTable('risk_flags')
        .set({
          status: input.status,
          review_note: input.note,
          reviewed_by: adminId,
          reviewed_at: this.clock.now(),
        })
        .where('id', '=', id)
        .where('status', '=', 'open')
        .returning(['id', 'kind'])
        .executeTakeFirst();
      if (!row) {
        const exists = await trx
          .selectFrom('risk_flags')
          .select('id')
          .where('id', '=', id)
          .executeTakeFirst();
        if (!exists) throw notFound();
        throw new ApiError(409, 'ALREADY_REVIEWED', 'This flag has already been reviewed.');
      }
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'risk.flag_reviewed',
        targetType: 'risk_flag',
        targetId: id,
        reason: input.note,
        diff: { kind: row.kind, status: input.status },
        requestId: meta.requestId,
      });
    });
    return this.listRiskFlags('all').then((all) => all.find((f) => f.id === id));
  }

  async reportClientError(
    userId: string | null,
    input: ClientErrorReportRequest,
    meta: RequestMeta,
  ) {
    await enforce(this.limiter, [[LIMITS.clientErrorPerIp, meta.ip]]);
    await this.db
      .insertInto('client_error_reports')
      .values({
        app: input.app,
        platform: input.platform,
        app_version: input.appVersion,
        message: scrub(input.message),
        stack: input.stack ? scrub(input.stack) : null,
        route: input.route ? scrub(input.route) : null,
        user_id: userId,
      })
      .execute();
  }

  async listClientErrors() {
    const rows = await this.db
      .selectFrom('client_error_reports')
      .select(['id', 'app', 'platform', 'app_version', 'message', 'stack', 'route', 'created_at'])
      .orderBy('created_at', 'desc')
      .limit(200)
      .execute();
    return rows.map((r) => ({
      id: r.id,
      app: r.app,
      platform: r.platform,
      appVersion: r.app_version,
      message: r.message,
      stack: r.stack,
      route: r.route,
      createdAt: r.created_at.toISOString(),
    }));
  }

  private incidentView(r: {
    id: string;
    title: string;
    severity: IncidentDto['severity'];
    status: IncidentDto['status'];
    summary: string;
    personal_data_involved: boolean;
    detected_at: Date;
    contained_at: Date | null;
    resolved_at: Date | null;
    created_at: Date;
  }): IncidentDto {
    return {
      id: r.id,
      title: r.title,
      severity: r.severity,
      status: r.status,
      summary: r.summary,
      personalDataInvolved: r.personal_data_involved,
      detectedAt: r.detected_at.toISOString(),
      containedAt: r.contained_at?.toISOString() ?? null,
      resolvedAt: r.resolved_at?.toISOString() ?? null,
      createdAt: r.created_at.toISOString(),
    };
  }
}
