import { sql } from 'kysely';
import { assertPlanLimit } from '../billing/subscriptions.service.js';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Db } from '@jays/db';
import { canAssignPermissions, type BusinessPermission } from '@jays/domain';
import { API_ENV, type ApiEnv } from '../config.js';
import { maskContact, randomToken, sha256 } from '../auth/crypto.js';
import { LIMITS } from '../auth/policy.js';
import { normalizeIdentifier } from '../auth/users.js';
import { writeAudit } from '../common/audit.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import { enforce, RATE_LIMITER, type RateLimiter } from '../common/rate-limit.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import type { BusinessContext } from './business-access.guard.js';

const INVITATION_DAYS = 7;

interface InvitationRow {
  id: string;
  contact: string;
  permissions: string[];
  expires_at: Date;
  created_at: Date;
  accepted_at: Date | null;
  revoked_at: Date | null;
}

const invalidLink = () =>
  new ApiError(
    HttpStatus.NOT_FOUND,
    'INVITATION_INVALID',
    'This invitation link is not valid. It may have expired, been used or been cancelled.',
  );

/**
 * Invitation links for people who have no account yet (audit P1-5; ADR-0046). The inviter copies
 * the link (no email provider is approved). It is bound to one email or phone: the person must
 * sign in with that verified contact to accept, so a forwarded or leaked link gives nobody else
 * access. One use, seven days, revocable; only the token's hash is stored.
 */
@Injectable()
export class InvitationsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  private view(row: InvitationRow, now: Date) {
    return {
      id: row.id,
      contact: maskContact(row.contact),
      permissions: row.permissions as BusinessPermission[],
      status: row.accepted_at
        ? ('accepted' as const)
        : row.revoked_at
          ? ('revoked' as const)
          : row.expires_at <= now
            ? ('expired' as const)
            : ('pending' as const),
      expiresAt: row.expires_at.toISOString(),
      createdAt: row.created_at.toISOString(),
      acceptedAt: row.accepted_at?.toISOString() ?? null,
    };
  }

  async create(
    ctx: BusinessContext,
    actorId: string,
    identifier: string,
    permissions: BusinessPermission[],
    meta: RequestMeta,
  ) {
    await enforce(this.limiter, [[LIMITS.inviteMemberPerUser, actorId]]);
    const check = canAssignPermissions(ctx.permissions, [], permissions);
    if (!check.allowed) throw new ApiError(HttpStatus.FORBIDDEN, 'FORBIDDEN', check.reason);
    const { kind, value } = normalizeIdentifier(identifier);
    const now = this.clock.now();
    const token = randomToken(32);
    const row = await this.db.transaction().execute(async (trx) => {
      // M-10: a subscription's plan limits team accounts (ADR-0049 4.3).
      await sql`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${ctx.businessId}`}))`.execute(
        trx,
      );
      await assertPlanLimit(trx, ctx.businessId, 'limit.team_accounts');
      const created = await trx
        .insertInto('business_invitations')
        .values({
          business_id: ctx.businessId,
          token_hash: sha256(token),
          contact_kind: kind,
          contact: value,
          permissions,
          invited_by: actorId,
          expires_at: new Date(now.getTime() + INVITATION_DAYS * 86_400_000),
        })
        .returning([
          'id',
          'contact',
          'permissions',
          'expires_at',
          'created_at',
          'accepted_at',
          'revoked_at',
        ])
        .executeTakeFirstOrThrow();
      await writeAudit(trx, {
        actorType: 'user',
        actorId,
        action: 'invitation.created',
        targetType: 'business_invitation',
        targetId: created.id,
        businessId: ctx.businessId,
        diff: { permissions, contactKind: kind },
        requestId: meta.requestId,
      });
      return created;
    });
    return { ...this.view(row, now), link: `${this.env.BUSINESS_WEB_URL}/join#${token}` };
  }

  async list(ctx: BusinessContext) {
    const now = this.clock.now();
    const rows = await this.db
      .selectFrom('business_invitations')
      .select([
        'id',
        'contact',
        'permissions',
        'expires_at',
        'created_at',
        'accepted_at',
        'revoked_at',
      ])
      .where('business_id', '=', ctx.businessId)
      .orderBy('created_at', 'desc')
      .limit(100)
      .execute();
    return { items: rows.map((r) => this.view(r, now)) };
  }

  async revoke(ctx: BusinessContext, actorId: string, id: string, meta: RequestMeta) {
    const now = this.clock.now();
    await this.db.transaction().execute(async (trx) => {
      const row = await trx
        .updateTable('business_invitations')
        .set({ revoked_at: now })
        .where('id', '=', id)
        .where('business_id', '=', ctx.businessId)
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (!row) throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
      await writeAudit(trx, {
        actorType: 'user',
        actorId,
        action: 'invitation.revoked',
        targetType: 'business_invitation',
        targetId: id,
        businessId: ctx.businessId,
        requestId: meta.requestId,
      });
    });
  }

  /** What the link is for, so the person can decide. Wrong contact is reported, not hidden. */
  async preview(userId: string, token: string, meta: RequestMeta) {
    await enforce(this.limiter, [[LIMITS.loginPerIp, `invite:${meta.ip}`]]);
    const found = await this.find(this.db, token);
    const business = await this.db
      .selectFrom('businesses')
      .select(['display_name'])
      .where('id', '=', found.business_id)
      .executeTakeFirstOrThrow();
    return {
      businessId: found.business_id,
      businessName: business.display_name,
      permissions: found.permissions as BusinessPermission[],
      expiresAt: found.expires_at.toISOString(),
      contactMatches: await this.matches(userId, found.contact_kind, found.contact),
    };
  }

  async accept(userId: string, token: string, meta: RequestMeta) {
    await enforce(this.limiter, [[LIMITS.loginPerIp, `invite:${meta.ip}`]]);
    const now = this.clock.now();
    return this.db.transaction().execute(async (trx) => {
      const found = await this.find(trx, token, true);
      if (!(await this.matches(userId, found.contact_kind, found.contact, trx))) {
        throw new ApiError(
          HttpStatus.FORBIDDEN,
          'INVITATION_OTHER_CONTACT',
          'This invitation is for a different email or phone. Sign in with the one it was sent to.',
        );
      }
      await trx
        .selectFrom('businesses')
        .select('id')
        .where('id', '=', found.business_id)
        .forUpdate()
        .execute();
      const existing = await trx
        .selectFrom('memberships')
        .select(['id', 'status'])
        .where('business_id', '=', found.business_id)
        .where('user_id', '=', userId)
        .executeTakeFirst();
      if (existing && existing.status === 'active') {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'ALREADY_MEMBER',
          'You are already a member of this business.',
        );
      }
      const membership = existing
        ? await trx
            .updateTable('memberships')
            .set({
              permissions: found.permissions,
              status: 'active',
              invited_by: found.invited_by,
              accepted_at: now,
              removed_at: null,
            })
            .where('id', '=', existing.id)
            .returning('id')
            .executeTakeFirstOrThrow()
        : await trx
            .insertInto('memberships')
            .values({
              business_id: found.business_id,
              user_id: userId,
              permissions: found.permissions,
              status: 'active',
              invited_by: found.invited_by,
              accepted_at: now,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
      await trx
        .updateTable('business_invitations')
        .set({ accepted_by: userId, accepted_at: now })
        .where('id', '=', found.id)
        .execute();
      await writeAudit(trx, {
        actorType: 'user',
        actorId: userId,
        action: 'invitation.accepted',
        targetType: 'membership',
        targetId: membership.id,
        businessId: found.business_id,
        diff: { invitationId: found.id, permissions: found.permissions },
        requestId: meta.requestId,
      });
      return { businessId: found.business_id };
    });
  }

  private async find(conn: Db, token: string, lock = false) {
    let q = conn
      .selectFrom('business_invitations')
      .selectAll()
      .where('token_hash', '=', sha256(token))
      .where('accepted_at', 'is', null)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', this.clock.now());
    if (lock) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw invalidLink();
    return row;
  }

  private async matches(
    userId: string,
    kind: 'email' | 'phone',
    contact: string,
    conn: Db = this.db,
  ) {
    const user = await conn
      .selectFrom('users')
      .select(['email', 'phone', 'email_verified_at', 'phone_verified_at', 'status'])
      .where('id', '=', userId)
      .executeTakeFirst();
    if (!user || user.status !== 'active') return false;
    return kind === 'email'
      ? user.email === contact && user.email_verified_at !== null
      : user.phone === contact && user.phone_verified_at !== null;
  }
}
