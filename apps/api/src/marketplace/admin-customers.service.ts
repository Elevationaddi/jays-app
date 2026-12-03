import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Db } from '@jays/db';
import { type Expression, type SqlBool, sql } from 'kysely';
import { generateOtp, hashOtp, maskContact } from '../auth/crypto.js';
import { USER_SESSIONS } from '../auth/auth.module-tokens.js';
import { OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS } from '../auth/policy.js';
import type { SessionStore } from '../auth/sessions.js';
import { writeAudit } from '../common/audit.js';
import { addSeconds, CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import { afterCursor, cursorTs, decodeCursor, toPage } from '../common/pagination.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { API_ENV, type ApiEnv } from '../config.js';

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');

/**
 * Admin customer management (ADR-0042): search accounts with contacts masked, see their activity
 * counts, restrict and reinstate abusive accounts, and issue sign-up or password codes when no
 * email provider exists (admin-assisted verification, ADR-0041). Every change is audited.
 */
@Injectable()
export class AdminCustomersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(USER_SESSIONS) private readonly sessions: SessionStore,
  ) {}

  async list(query: {
    q?: string | undefined;
    status: string;
    cursor?: string | undefined;
    limit: number;
  }) {
    const cursor = decodeCursor(query.cursor);
    let q = this.db
      .selectFrom('users as u')
      .select([
        'u.id',
        'u.email',
        'u.phone',
        'u.display_name',
        'u.status',
        'u.emirate_code',
        'u.locale',
        'u.is_demo',
        'u.created_at',
      ])
      .select(cursorTs('u.created_at').as('cursor_ts'));
    if (query.status !== 'all') {
      q = q.where('u.status', '=', query.status as 'active');
    }
    const term = query.q?.trim().toLowerCase();
    if (term) {
      // Exact contact match only (no substring search over contacts), or a name prefix, or an id.
      const isUuid = /^[0-9a-f-]{36}$/.test(term);
      q = q.where((eb) =>
        eb.or([
          eb('u.email', '=', term),
          eb('u.phone', '=', term.replace(/\s/g, '')),
          eb(sql`lower(u.display_name)`, 'like', `${term.replace(/[%_\\]/g, '')}%`),
          ...(isUuid ? [eb('u.id', '=', term)] : []),
        ]),
      );
    }
    if (cursor) {
      q = q.where(afterCursor('u.created_at', 'u.id', cursor, 'desc') as Expression<SqlBool>);
    }
    const rows = await q
      .orderBy('u.created_at', 'desc')
      .orderBy('u.id', 'desc')
      .limit(query.limit + 1)
      .execute();
    return toPage(rows, query.limit, (r) => this.summary(r));
  }

  private summary(r: {
    id: string;
    email: string | null;
    phone: string | null;
    display_name: string | null;
    status: 'pending_verification' | 'active' | 'restricted' | 'deactivated';
    emirate_code: string | null;
    locale: 'en' | 'ar';
    is_demo: boolean;
    created_at: Date;
  }) {
    return {
      id: r.id,
      maskedEmail: r.email ? maskContact(r.email) : null,
      maskedPhone: r.phone ? maskContact(r.phone) : null,
      displayName: r.display_name,
      status: r.status,
      emirateCode: r.emirate_code,
      locale: r.locale,
      isDemo: r.is_demo,
      createdAt: r.created_at.toISOString(),
    };
  }

  async detail(userId: string) {
    const u = await this.db
      .selectFrom('users')
      .selectAll()
      .where('id', '=', userId)
      .executeTakeFirst();
    if (!u) throw notFound();
    const count = (table: 'orders' | 'bookings' | 'support_tickets' | 'reviews') =>
      this.db
        .selectFrom(table)
        .select(sql<string>`count(*)`.as('n'))
        .where('user_id', '=', userId)
        .executeTakeFirstOrThrow()
        .then((r) => Number(r.n));
    const now = this.clock.now();
    const [orders, bookings, tickets, reviews, openTickets, deletion, challenges] =
      await Promise.all([
        count('orders'),
        count('bookings'),
        count('support_tickets'),
        count('reviews'),
        this.db
          .selectFrom('support_tickets')
          .select(sql<string>`count(*)`.as('n'))
          .where('user_id', '=', userId)
          .where('resolved_at', 'is', null)
          .executeTakeFirstOrThrow()
          .then((r) => Number(r.n)),
        this.db
          .selectFrom('account_deletion_requests')
          .select('id')
          .where('user_id', '=', userId)
          .executeTakeFirst(),
        this.db
          .selectFrom('verification_challenges')
          .select(['purpose', 'expires_at'])
          .where('user_id', '=', userId)
          .where('consumed_at', 'is', null)
          .where('expires_at', '>', now)
          .orderBy('created_at', 'desc')
          .execute(),
      ]);
    return {
      ...this.summary(u),
      twoFactorEnabled: u.mfa_enabled_at !== null,
      restrictedReason: u.restricted_reason,
      restrictedAt: u.restricted_at?.toISOString() ?? null,
      deletedAt: u.deleted_at?.toISOString() ?? null,
      orders,
      bookings,
      tickets,
      openTickets,
      reviews,
      deletionRequested: !!deletion,
      marketing: { email: u.marketing_email, sms: u.marketing_sms, push: u.marketing_push },
      openChallenges: challenges.map((c) => ({
        purpose: c.purpose,
        expiresAt: c.expires_at.toISOString(),
      })),
    };
  }

  /** Restricts (signs out everywhere, refuses sign-in) or reinstates a customer account. */
  async restrict(
    adminId: string,
    userId: string,
    body: { restricted: boolean; reason: string },
    meta: RequestMeta,
  ) {
    const now = this.clock.now();
    await this.db.transaction().execute(async (trx) => {
      const u = await trx
        .selectFrom('users')
        .select(['id', 'status'])
        .where('id', '=', userId)
        .forUpdate()
        .executeTakeFirst();
      if (!u) throw notFound();
      if (body.restricted) {
        if (u.status === 'deactivated') {
          throw new ApiError(HttpStatus.CONFLICT, 'ACCOUNT_DEACTIVATED', 'This account is closed.');
        }
        if (u.status === 'restricted') return;
        await trx
          .updateTable('users')
          .set({ status: 'restricted', restricted_reason: body.reason, restricted_at: now })
          .where('id', '=', userId)
          .execute();
        await this.sessions.revokeAllForSubject(trx, userId, now, 'admin');
      } else {
        if (u.status !== 'restricted') return;
        await trx
          .updateTable('users')
          .set({ status: 'active', restricted_reason: null, restricted_at: null })
          .where('id', '=', userId)
          .execute();
      }
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: body.restricted ? 'customer.restricted' : 'customer.reinstated',
        targetType: 'user',
        targetId: userId,
        reason: body.reason,
        requestId: meta.requestId,
      });
    });
    return this.detail(userId);
  }

  /**
   * Turns off a person's two-step sign-in after support has checked who they are (lost phone;
   * ADR-0046). Signs them out everywhere, tells them in the app and is audited with the reason.
   */
  async resetTwoFactor(adminId: string, userId: string, reason: string, meta: RequestMeta) {
    const now = this.clock.now();
    await this.db.transaction().execute(async (trx) => {
      const u = await trx
        .selectFrom('users')
        .select(['id', 'mfa_enabled_at'])
        .where('id', '=', userId)
        .forUpdate()
        .executeTakeFirst();
      if (!u) throw notFound();
      if (!u.mfa_enabled_at) return;
      await trx
        .updateTable('users')
        .set({
          mfa_secret_enc: null,
          mfa_pending_secret_enc: null,
          mfa_enabled_at: null,
          mfa_last_step: null,
        })
        .where('id', '=', userId)
        .execute();
      await this.sessions.revokeAllForSubject(trx, userId, now, 'admin');
      await trx
        .insertInto('outbox')
        .values({
          event_type: 'security.two_factor_changed',
          payload: JSON.stringify({ userId, state: 'off' }),
          available_at: now,
        })
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'customer.two_factor_reset',
        targetType: 'user',
        targetId: userId,
        reason,
        requestId: meta.requestId,
      });
    });
    return this.detail(userId);
  }

  /**
   * Admin-assisted verification (ADR-0041): gives the person's open sign-up or password challenge
   * a fresh code and shows it once to the administrator, who passes it on after checking who
   * they are speaking to. Only the hash is stored; the code is never logged or audited. Refused
   * when an email provider is configured (codes are then emailed) or no challenge is open.
   */
  async assistedCode(
    adminId: string,
    userId: string,
    body: { purpose: 'verify_contact' | 'password_reset'; reason: string },
    meta: RequestMeta,
  ) {
    if (this.env.NOTIFY_PROVIDER !== 'none') {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'CODES_ARE_EMAILED',
        'Codes are sent by email in this environment.',
      );
    }
    const now = this.clock.now();
    return this.db.transaction().execute(async (trx) => {
      const challenge = await trx
        .selectFrom('verification_challenges')
        .select(['id'])
        .where('user_id', '=', userId)
        .where('purpose', '=', body.purpose)
        .where('consumed_at', 'is', null)
        .where('expires_at', '>', now)
        .orderBy('created_at', 'desc')
        .forUpdate()
        .executeTakeFirst();
      if (!challenge) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'NO_OPEN_CHALLENGE',
          'Ask the person to request a code in the app first.',
        );
      }
      const code = generateOtp();
      const expiresAt = addSeconds(now, OTP_TTL_SECONDS);
      await trx
        .updateTable('verification_challenges')
        .set({
          code_hash: hashOtp(this.env.OTP_SECRET, challenge.id, code),
          expires_at: expiresAt,
          attempts: 0,
          max_attempts: OTP_MAX_ATTEMPTS,
        })
        .where('id', '=', challenge.id)
        .execute();
      await writeAudit(trx, {
        actorType: 'admin',
        actorId: adminId,
        action: 'customer.assisted_code_issued',
        targetType: 'user',
        targetId: userId,
        reason: body.reason,
        diff: { purpose: body.purpose },
        requestId: meta.requestId,
      });
      return { purpose: body.purpose, code, expiresAt: expiresAt.toISOString() };
    });
  }
}
