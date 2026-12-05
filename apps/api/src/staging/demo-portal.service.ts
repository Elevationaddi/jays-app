import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  DEMO_PERSONA_APP,
  DEMO_PERSONA_LABELS,
  DEMO_PERSONAS,
  type DemoApp,
  type DemoPersona,
  type DemoPortalOverview,
  type DemoRedeemResponse,
} from '@jays/contracts';
import type { Db } from '@jays/db';
import { sql } from 'kysely';
import { API_ENV, type ApiEnv } from '../config.js';
import { addSeconds, CLOCK, type Clock } from '../common/clock.js';
import { ApiError } from '../common/error.filter.js';
import { enforce, RATE_LIMITER, type RateLimiter } from '../common/rate-limit.js';
import type { RequestMeta } from '../common/request-context.js';
import { DB } from '../common/tokens.js';
import { ADMIN_SESSIONS, SECRET_BOX, USER_SESSIONS } from '../auth/auth.module-tokens.js';
import {
  constantTimeEqual,
  hashPassword,
  randomToken,
  type SecretBox,
  sha256,
} from '../auth/crypto.js';
import type { SessionStore } from '../auth/sessions.js';
import { TERMS_VERSION } from '../auth/policy.js';
import { generateTotpSecret, otpauthUri, verifyTotp } from '../auth/totp.js';
import {
  DEMO_EMAIL_DOMAIN,
  DemoResetRefused,
  migrateDatabase,
  resetDemoDatabase,
} from './demo-reset.js';

export const PORTAL_SESSION_SECONDS = 12 * 3600;
export const ENROLLMENT_SECONDS = 24 * 3600;
export const HANDOFF_SECONDS = 120;
const MAX_OPERATORS = 10;
const TOTP_ISSUER = 'JOIE Demo Portal';

const LIMITS = {
  signInPerIp: { name: 'demo-portal-signin-ip', limit: 20, windowSeconds: 15 * 60 },
  signInPerLabel: { name: 'demo-portal-signin-label', limit: 5, windowSeconds: 15 * 60 },
  redeemPerIp: { name: 'demo-portal-redeem-ip', limit: 60, windowSeconds: 15 * 60 },
  enrollPerIp: { name: 'demo-portal-enroll-ip', limit: 20, windowSeconds: 3600 },
};

/** The fictional accounts each persona opens (docs/DEMO_DATA.md). */
export const PERSONA_ACCOUNTS: Partial<
  Record<DemoPersona, { email: string; workspace: 'shop' | 'services' | null; detail: string }>
> = {
  customer: {
    email: `customer.amira@${DEMO_EMAIL_DOMAIN}`,
    workspace: null,
    detail: 'Amira Khalil, Abu Dhabi: orders, appointments, saved items, reviews and tickets',
  },
  business_product: {
    email: `owner.velvet-hue@${DEMO_EMAIL_DOMAIN}`,
    workspace: 'shop',
    detail: 'Velvet Hue Cosmetics: makeup products, stock, orders, returns and finances',
  },
  business_service: {
    email: `owner.luma-hair@${DEMO_EMAIL_DOMAIN}`,
    workspace: 'services',
    detail: 'Luma Hair Studio: services, staff, calendar, appointments and branches',
  },
  business_hybrid: {
    email: `owner.oud-orchid@${DEMO_EMAIL_DOMAIN}`,
    workspace: 'shop',
    detail: 'Oud & Orchid: a salon with a shop; switch between Manage Products and Manage Services',
  },
  admin: {
    email: `admin.superadmin@${DEMO_EMAIL_DOMAIN}`,
    workspace: null,
    detail: 'Super admin: every tab of the admin console',
  },
};

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
const signInFailed = () =>
  new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'Name or code is not correct.');

export interface Operator {
  id: string;
  label: string;
  sessionId: string;
}

interface OperatorRow {
  id: string;
  label: string;
  totp_secret_enc: string | null;
  last_step: string | null;
  enrolled_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  last_sign_in_at: Date | null;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * The staging demonstration portal (ADR-0050). Operators (the founder and enrolled testers) sign
 * in with an authenticator code, then open any demo account through a one-time handoff code that
 * the target application redeems for an ordinary session of that account. No password is shared
 * and no permission check is skipped: the demo account's own roles and memberships apply.
 */
@Injectable()
export class DemoPortalService {
  private readonly logger = new Logger('DemoPortal');
  private resetRunning = false;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(USER_SESSIONS) private readonly userSessions: SessionStore,
    @Inject(ADMIN_SESSIONS) private readonly adminSessions: SessionStore,
    @Inject(SECRET_BOX) private readonly box: SecretBox,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  /** The server-to-server secret every operator endpoint needs (portal host only). */
  checkSecret(value: string | undefined): void {
    const expected = this.env.DEMO_PORTAL_SECRET;
    if (!expected || !value || !constantTimeEqual(sha256(value), sha256(expected))) {
      throw notFound();
    }
  }

  private async schemaReady(): Promise<boolean> {
    const { rows } = await sql<{ t: string | null }>`
      SELECT to_regclass('demo_portal.handoffs')::text AS t`.execute(this.db);
    return Boolean(rows[0]?.t);
  }

  private async event(operatorId: string | null, action: string, detail: object = {}) {
    await sql`INSERT INTO demo_portal.events (operator_id, action, detail)
      VALUES (${operatorId}, ${action}, ${JSON.stringify(detail)}::jsonb)`.execute(this.db);
  }

  async state(): Promise<{ operatorsExist: boolean; databaseReady: boolean; demoLoaded: boolean }> {
    const ready = await this.schemaReady();
    const operators = ready
      ? await sql<{ n: string }>`
          SELECT count(*) AS n FROM demo_portal.operators
           WHERE revoked_at IS NULL AND enrolled_at IS NOT NULL`.execute(this.db)
      : null;
    const data = await this.dataState();
    return {
      operatorsExist: Number(operators?.rows[0]?.n ?? 0) > 0,
      databaseReady: data.databaseReady,
      demoLoaded: data.demoLoaded,
    };
  }

  private async dataState(): Promise<{
    databaseReady: boolean;
    demoLoaded: boolean;
    counts: Record<string, number>;
  }> {
    const { rows } = await sql<{ t: string | null }>`
      SELECT to_regclass('public.environment_marker')::text AS t`.execute(this.db);
    if (!rows[0]?.t) return { databaseReady: false, demoLoaded: false, counts: {} };
    const { rows: c } = await sql<Record<string, string>>`
      SELECT
        (SELECT count(*) FROM users WHERE is_demo) AS "demoUsers",
        (SELECT count(*) FROM businesses WHERE is_demo) AS "businesses",
        (SELECT count(*) FROM products) AS "products",
        (SELECT count(*) FROM services) AS "services",
        (SELECT count(*) FROM orders) AS "orders",
        (SELECT count(*) FROM bookings) AS "bookings",
        (SELECT count(*) FROM reviews) AS "reviews",
        (SELECT count(*) FROM support_tickets) AS "tickets"`.execute(this.db);
    const counts = Object.fromEntries(Object.entries(c[0] ?? {}).map(([k, v]) => [k, Number(v)]));
    return { databaseReady: true, demoLoaded: (counts['demoUsers'] ?? 0) > 0, counts };
  }

  /**
   * First-time set-up from the portal host: applies the migrations (so the portal tables exist)
   * and creates the first operator with an enrolment link. Refused once any operator has enrolled;
   * later operators are added by a signed-in operator.
   */
  async bootstrap(label: string): Promise<{ token: string; expiresAt: string }> {
    await migrateDatabase(this.env.DATABASE_URL, (m) => this.logger.log(m));
    return this.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(728431050)`.execute(trx);
      const { rows } = await sql<{ n: string }>`
        SELECT count(*) AS n FROM demo_portal.operators
         WHERE revoked_at IS NULL AND enrolled_at IS NOT NULL`.execute(trx);
      if (Number(rows[0]?.n ?? 0) > 0) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'ALREADY_SET_UP',
          'The demo portal already has an operator. Ask them to add you.',
        );
      }
      // Nobody has finished enrolling: earlier unfinished set-ups and invitations are dropped.
      await sql`UPDATE demo_portal.operators SET revoked_at = now()
        WHERE revoked_at IS NULL AND enrolled_at IS NULL`.execute(trx);
      const enrollment = await this.createOperator(trx, label, null);
      await sql`INSERT INTO demo_portal.events (operator_id, action, detail)
        VALUES (NULL, 'portal.bootstrap', ${JSON.stringify({ label })}::jsonb)`.execute(trx);
      return enrollment;
    });
  }

  private async createOperator(executor: Db, label: string, createdBy: string | null) {
    const { rows: count } = await sql<{ n: string }>`
      SELECT count(*) AS n FROM demo_portal.operators WHERE revoked_at IS NULL`.execute(executor);
    if (Number(count[0]?.n ?? 0) >= MAX_OPERATORS) {
      throw new ApiError(HttpStatus.CONFLICT, 'TOO_MANY_OPERATORS', 'Revoke an operator first.');
    }
    const { rows: clash } = await sql<{ id: string }>`
      SELECT id FROM demo_portal.operators
       WHERE lower(label) = lower(${label}) AND revoked_at IS NULL`.execute(executor);
    if (clash.length > 0) {
      throw new ApiError(HttpStatus.CONFLICT, 'NAME_TAKEN', 'An operator already has this name.');
    }
    const { rows } = await sql<{ id: string }>`
      INSERT INTO demo_portal.operators (label, created_by) VALUES (${label}, ${createdBy})
      RETURNING id`.execute(executor);
    const operatorId = (rows[0] as { id: string }).id;
    const token = randomToken();
    const expiresAt = addSeconds(this.clock.now(), ENROLLMENT_SECONDS);
    await sql`INSERT INTO demo_portal.enrollments (operator_id, token_hash, pending_secret_enc, expires_at)
      VALUES (${operatorId}, ${sha256(token)}, ${this.box.seal(generateTotpSecret())}, ${expiresAt})`.execute(
      executor,
    );
    return { token, expiresAt: expiresAt.toISOString() };
  }

  private async openEnrollment(executor: Db, token: string, lock: boolean) {
    const { rows } = await sql<{
      id: string;
      operator_id: string;
      pending_secret_enc: string;
      expires_at: Date;
      label: string;
    }>`
      SELECT e.id, e.operator_id, e.pending_secret_enc, e.expires_at, o.label
        FROM demo_portal.enrollments e JOIN demo_portal.operators o ON o.id = e.operator_id
       WHERE e.token_hash = ${sha256(token)} AND e.used_at IS NULL AND o.revoked_at IS NULL
         AND e.expires_at > ${this.clock.now()}
       ${lock ? sql`FOR UPDATE OF e` : sql``}`.execute(executor);
    const row = rows[0];
    if (!row) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'ENROLLMENT_INVALID',
        'This enrolment link is not valid, was already used, or has expired.',
      );
    }
    return row;
  }

  async viewEnrollment(token: string, meta: RequestMeta) {
    await enforce(this.limiter, [[LIMITS.enrollPerIp, meta.ip]]);
    const row = await this.openEnrollment(this.db, token, false);
    const secret = this.box.open(row.pending_secret_enc);
    return {
      label: row.label,
      secret,
      otpauthUri: otpauthUri(TOTP_ISSUER, row.label, secret),
      expiresAt: row.expires_at.toISOString(),
    };
  }

  async confirmEnrollment(token: string, code: string, meta: RequestMeta) {
    await enforce(this.limiter, [[LIMITS.enrollPerIp, meta.ip]]);
    const now = this.clock.now();
    const operatorId = await this.db.transaction().execute(async (trx) => {
      const row = await this.openEnrollment(trx, token, true);
      const secret = this.box.open(row.pending_secret_enc);
      const step = verifyTotp(secret, code, now, null);
      if (step === null) {
        throw new ApiError(
          HttpStatus.BAD_REQUEST,
          'CODE_INVALID',
          'That code is not correct. Check the time on your phone and try the next code.',
        );
      }
      await sql`UPDATE demo_portal.enrollments SET used_at = ${now} WHERE id = ${row.id}`.execute(
        trx,
      );
      await sql`UPDATE demo_portal.operators
          SET totp_secret_enc = ${row.pending_secret_enc}, last_step = ${step}, enrolled_at = ${now}
        WHERE id = ${row.operator_id}`.execute(trx);
      return row.operator_id;
    });
    await this.event(operatorId, 'operator.enrolled');
    return this.startSession(operatorId);
  }

  private async startSession(operatorId: string) {
    const token = randomToken();
    const now = this.clock.now();
    const expiresAt = addSeconds(now, PORTAL_SESSION_SECONDS);
    await sql`INSERT INTO demo_portal.sessions (operator_id, token_hash, expires_at)
      VALUES (${operatorId}, ${sha256(token)}, ${expiresAt})`.execute(this.db);
    await sql`UPDATE demo_portal.operators SET last_sign_in_at = ${now} WHERE id = ${operatorId}`.execute(
      this.db,
    );
    const { rows } = await sql<{ label: string }>`
      SELECT label FROM demo_portal.operators WHERE id = ${operatorId}`.execute(this.db);
    return {
      token,
      expiresAt: expiresAt.toISOString(),
      operator: { id: operatorId, label: (rows[0] as { label: string }).label },
    };
  }

  async signIn(label: string, code: string, meta: RequestMeta) {
    await enforce(this.limiter, [
      [LIMITS.signInPerIp, meta.ip],
      [LIMITS.signInPerLabel, sha256(label.toLowerCase())],
    ]);
    if (!(await this.schemaReady())) throw signInFailed();
    const now = this.clock.now();
    const operatorId = await this.db.transaction().execute(async (trx) => {
      const { rows } = await sql<OperatorRow>`
        SELECT * FROM demo_portal.operators
         WHERE lower(label) = lower(${label}) AND revoked_at IS NULL AND totp_secret_enc IS NOT NULL
         FOR UPDATE`.execute(trx);
      const op = rows[0];
      if (!op?.totp_secret_enc) return null;
      const step = verifyTotp(
        this.box.open(op.totp_secret_enc),
        code,
        now,
        op.last_step === null ? null : Number(op.last_step),
      );
      if (step === null) return null;
      await sql`UPDATE demo_portal.operators SET last_step = ${step} WHERE id = ${op.id}`.execute(
        trx,
      );
      return op.id;
    });
    if (!operatorId) {
      await this.event(null, 'operator.sign_in_failed', { label: label.slice(0, 60) });
      throw signInFailed();
    }
    await this.event(operatorId, 'operator.signed_in');
    return this.startSession(operatorId);
  }

  /** The operator behind a portal session token, or 401. */
  async authenticate(token: string | undefined): Promise<Operator> {
    const unauthorized = new ApiError(
      HttpStatus.UNAUTHORIZED,
      'PORTAL_SESSION_REQUIRED',
      'Sign in to the demo portal.',
    );
    if (!token || !(await this.schemaReady())) throw unauthorized;
    const { rows } = await sql<{ id: string; label: string; session_id: string }>`
      SELECT o.id, o.label, s.id AS session_id
        FROM demo_portal.sessions s JOIN demo_portal.operators o ON o.id = s.operator_id
       WHERE s.token_hash = ${sha256(token)} AND s.revoked_at IS NULL
         AND s.expires_at > ${this.clock.now()} AND o.revoked_at IS NULL`.execute(this.db);
    const row = rows[0];
    if (!row) throw unauthorized;
    return { id: row.id, label: row.label, sessionId: row.session_id };
  }

  async signOut(op: Operator): Promise<void> {
    await sql`UPDATE demo_portal.sessions SET revoked_at = ${this.clock.now()}
      WHERE id = ${op.sessionId}`.execute(this.db);
    await this.event(op.id, 'operator.signed_out');
  }

  async addOperator(op: Operator, label: string) {
    const enrollment = await this.db
      .transaction()
      .execute((trx) => this.createOperator(trx, label, op.id));
    await this.event(op.id, 'operator.added', { label });
    return enrollment;
  }

  async revokeOperator(op: Operator, operatorId: string): Promise<void> {
    const now = this.clock.now();
    const { rows } = await sql<{ label: string }>`
      UPDATE demo_portal.operators SET revoked_at = ${now}
       WHERE id = ${operatorId} AND revoked_at IS NULL RETURNING label`.execute(this.db);
    if (!rows[0]) throw notFound();
    await sql`UPDATE demo_portal.sessions SET revoked_at = ${now}
      WHERE operator_id = ${operatorId} AND revoked_at IS NULL`.execute(this.db);
    await this.event(op.id, 'operator.revoked', { label: rows[0].label });
  }

  async overview(op: Operator): Promise<DemoPortalOverview> {
    const data = await this.dataState();
    const accounts = data.databaseReady ? await this.resolveAccounts() : new Map();
    const personas = DEMO_PERSONAS.map((persona) => {
      const account = PERSONA_ACCOUNTS[persona];
      const available =
        persona === 'customer_new' ||
        (persona === 'business_new' && data.databaseReady) ||
        (account ? accounts.has(account.email) : false);
      return {
        persona,
        app: DEMO_PERSONA_APP[persona],
        label: DEMO_PERSONA_LABELS[persona],
        available,
        account: account?.email ?? null,
        detail:
          account?.detail ??
          (persona === 'customer_new'
            ? 'Opens registration signed out; the sign-up code is issued in Admin → Customers'
            : 'A fresh verified account with no business, at the start of business onboarding'),
      };
    });
    const { rows: operators } = await sql<OperatorRow>`
      SELECT * FROM demo_portal.operators ORDER BY created_at`.execute(this.db);
    const { rows: resets } = await sql<{
      started_at: Date;
      status: 'running' | 'succeeded' | 'failed';
      detail: string | null;
      label: string | null;
    }>`
      SELECT r.started_at, r.status, r.detail, o.label
        FROM demo_portal.resets r LEFT JOIN demo_portal.operators o ON o.id = r.operator_id
       ORDER BY r.started_at DESC LIMIT 1`.execute(this.db);
    const { rows: events } = await sql<{ created_at: Date; action: string; label: string | null }>`
      SELECT e.created_at, e.action, o.label
        FROM demo_portal.events e LEFT JOIN demo_portal.operators o ON o.id = e.operator_id
       ORDER BY e.created_at DESC LIMIT 15`.execute(this.db);
    const last = resets[0];
    return {
      operator: { id: op.id, label: op.label },
      personas,
      operators: operators.map((o) => ({
        id: o.id,
        label: o.label,
        status: o.revoked_at ? 'revoked' : o.enrolled_at ? 'active' : 'pending',
        createdAt: o.created_at.toISOString(),
        enrolledAt: iso(o.enrolled_at),
        lastSignInAt: iso(o.last_sign_in_at),
      })),
      data: {
        databaseReady: data.databaseReady,
        demoLoaded: data.demoLoaded,
        counts: data.counts,
        lastReset: last
          ? {
              at: last.started_at.toISOString(),
              by: last.label ?? 'unknown',
              status: last.status,
              detail: last.detail,
            }
          : null,
      },
      recentActivity: events.map((e) => ({
        at: e.created_at.toISOString(),
        operator: e.label,
        action: e.action,
      })),
    };
  }

  private async resolveAccounts(): Promise<Map<string, string>> {
    const emails = Object.values(PERSONA_ACCOUNTS).map((a) => a.email);
    const users = await this.db
      .selectFrom('users')
      .select(['id', 'email'])
      .where('email', 'in', emails)
      .where('status', '=', 'active')
      .execute();
    const admins = await this.db
      .selectFrom('admin_accounts')
      .select(['id', 'email'])
      .where('email', 'in', emails)
      .where('status', '=', 'active')
      .execute();
    return new Map([...users, ...admins].map((r) => [r.email as string, r.id]));
  }

  /**
   * Creates a one-time code (two minutes, single use) that the persona's application redeems for
   * a session of that demo account. Only demo accounts can be targeted: the subject is looked up
   * by its fixed demo address, or created fresh on the demo domain (new business).
   */
  async createHandoff(op: Operator, persona: DemoPersona, meta: RequestMeta) {
    if (persona === 'customer_new') {
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'NO_HANDOFF_NEEDED',
        'The new-customer journey starts signed out in the customer app.',
      );
    }
    const app = DEMO_PERSONA_APP[persona];
    let audience: 'user' | 'admin' = 'user';
    let subjectId: string;
    let businessId: string | null = null;
    let workspace: 'shop' | 'services' | null = null;
    if (persona === 'business_new') {
      subjectId = await this.createFreshBusinessUser();
    } else {
      const account = PERSONA_ACCOUNTS[persona];
      if (!account) throw notFound();
      if (persona === 'admin') {
        audience = 'admin';
        const admin = await this.db
          .selectFrom('admin_accounts')
          .select('id')
          .where('email', '=', account.email)
          .where('status', '=', 'active')
          .executeTakeFirst();
        if (!admin) throw this.missingAccount();
        subjectId = admin.id;
      } else {
        const user = await this.db
          .selectFrom('users')
          .select('id')
          .where('email', '=', account.email)
          .where('status', '=', 'active')
          .where('is_demo', '=', true)
          .executeTakeFirst();
        if (!user) throw this.missingAccount();
        subjectId = user.id;
        if (app === 'business') {
          const membership = await this.db
            .selectFrom('memberships')
            .select('business_id')
            .where('user_id', '=', user.id)
            .where('status', '=', 'active')
            .orderBy('created_at')
            .executeTakeFirst();
          businessId = membership?.business_id ?? null;
          workspace = account.workspace;
        }
      }
    }
    const code = randomToken();
    const expiresAt = addSeconds(this.clock.now(), HANDOFF_SECONDS);
    await sql`INSERT INTO demo_portal.handoffs
        (code_hash, operator_id, persona, app, audience, subject_id, business_id, workspace, expires_at)
      VALUES (${sha256(code)}, ${op.id}, ${persona}, ${app}, ${audience}, ${subjectId},
              ${businessId}, ${workspace}, ${expiresAt})`.execute(this.db);
    await this.event(op.id, 'persona.opened', { persona, ip: meta.ip });
    return { code, app, expiresAt: expiresAt.toISOString() };
  }

  private missingAccount() {
    return new ApiError(
      HttpStatus.CONFLICT,
      'DEMO_DATA_MISSING',
      'This demo account does not exist yet. Load the demo data from the portal first.',
    );
  }

  private async createFreshBusinessUser(): Promise<string> {
    const now = this.clock.now();
    const suffix = randomToken(4)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, 'x');
    const row = await this.db
      .insertInto('users')
      .values({
        email: `new-business-${suffix}@${DEMO_EMAIL_DOMAIN}`,
        email_verified_at: now,
        // A random password nobody knows: the account is reachable only through the portal.
        password_hash: await hashPassword(randomToken(24)),
        status: 'active',
        display_name: 'New demo business owner',
        locale: 'en',
        terms_version: TERMS_VERSION,
        terms_accepted_at: now,
        is_demo: true,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /**
   * Redeems a handoff code in the application it was made for. Called by the business and admin
   * servers and by the customer web app; the code itself is the credential (32 random bytes, two
   * minutes, once). The new session is an ordinary session of the demo account.
   */
  async redeem(code: string, app: DemoApp, meta: RequestMeta): Promise<DemoRedeemResponse> {
    await enforce(this.limiter, [[LIMITS.redeemPerIp, meta.ip]]);
    const now = this.clock.now();
    const invalid = new ApiError(
      HttpStatus.BAD_REQUEST,
      'HANDOFF_INVALID',
      'This demo link has expired or was already used. Open it again from the demo portal.',
    );
    if (!(await this.schemaReady())) throw invalid;
    const handoff = await this.db.transaction().execute(async (trx) => {
      const { rows } = await sql<{
        id: string;
        operator_id: string;
        persona: DemoPersona;
        app: DemoApp;
        audience: 'user' | 'admin';
        subject_id: string;
        business_id: string | null;
        workspace: 'shop' | 'services' | null;
      }>`
        SELECT h.id, h.operator_id, h.persona, h.app, h.audience, h.subject_id, h.business_id, h.workspace
          FROM demo_portal.handoffs h JOIN demo_portal.operators o ON o.id = h.operator_id
         WHERE h.code_hash = ${sha256(code)} AND h.used_at IS NULL AND h.expires_at > ${now}
           AND o.revoked_at IS NULL
         FOR UPDATE OF h`.execute(trx);
      const row = rows[0];
      if (!row || row.app !== app) return null;
      await sql`UPDATE demo_portal.handoffs SET used_at = ${now} WHERE id = ${row.id}`.execute(trx);
      return row;
    });
    if (!handoff) throw invalid;
    let tokens;
    if (handoff.audience === 'admin') {
      const admin = await this.db
        .selectFrom('admin_accounts')
        .select('id')
        .where('id', '=', handoff.subject_id)
        .where('status', '=', 'active')
        .where('email', 'like', `%@${DEMO_EMAIL_DOMAIN}`)
        .executeTakeFirst();
      if (!admin) throw invalid;
      ({ tokens } = await this.adminSessions.create(this.db, admin.id, now, meta.userAgent));
    } else {
      const user = await this.db
        .selectFrom('users')
        .select('id')
        .where('id', '=', handoff.subject_id)
        .where('status', '=', 'active')
        .where('is_demo', '=', true)
        .executeTakeFirst();
      if (!user) throw invalid;
      ({ tokens } = await this.userSessions.create(this.db, user.id, now, meta.userAgent));
    }
    await this.event(handoff.operator_id, 'persona.entered', { persona: handoff.persona, app });
    return {
      persona: handoff.persona,
      audience: handoff.audience,
      tokens,
      businessId: handoff.business_id,
      workspace: handoff.workspace,
    };
  }

  /**
   * Lets an operator try the real admin sign-in with MFA: gives the demo super admin a new random
   * password and a new authenticator secret, shown once to this operator. The admin sign-in itself
   * is unchanged (password plus a 6-digit code, rate limited, audited).
   */
  async adminMfaTest(op: Operator) {
    const account = PERSONA_ACCOUNTS.admin as { email: string };
    const password = `${randomToken(12)}-Aa1`;
    const secret = generateTotpSecret();
    const updated = await this.db
      .updateTable('admin_accounts')
      .set({
        password_hash: await hashPassword(password),
        mfa_secret_enc: this.box.seal(secret),
        mfa_last_step: null,
      })
      .where('email', '=', account.email)
      .returning('id')
      .executeTakeFirst();
    if (!updated) throw this.missingAccount();
    await this.event(op.id, 'admin_mfa_test.issued', { account: account.email });
    return {
      email: account.email,
      password,
      secret,
      otpauthUri: otpauthUri('JOIE Admin (demo)', account.email, secret),
    };
  }

  /** Rebuilds the staging database with fresh demo data. One at a time. */
  async reset(op: Operator) {
    if (this.resetRunning) {
      throw new ApiError(HttpStatus.CONFLICT, 'RESET_RUNNING', 'A reset is already running.');
    }
    this.resetRunning = true;
    const started = Date.now();
    const { rows } = await sql<{ id: string }>`
      INSERT INTO demo_portal.resets (operator_id, status) VALUES (${op.id}, 'running')
      RETURNING id`.execute(this.db);
    const resetId = (rows[0] as { id: string }).id;
    await this.event(op.id, 'demo_data.reset_started');
    try {
      const summary = await resetDemoDatabase({
        databaseUrl: this.env.DATABASE_URL,
        mfaEncryptionKey: this.env.MFA_ENCRYPTION_KEY,
        size: 'full',
        env: process.env,
        log: (m) => this.logger.log(m),
      });
      await sql`UPDATE demo_portal.resets
          SET status = 'succeeded', summary = ${JSON.stringify(summary)}::jsonb, finished_at = now()
        WHERE id = ${resetId}`.execute(this.db);
      await this.event(op.id, 'demo_data.reset_succeeded');
      return {
        status: 'succeeded' as const,
        durationMs: Date.now() - started,
        summary,
        detail: null,
      };
    } catch (error) {
      const detail =
        error instanceof DemoResetRefused
          ? error.message
          : `Reset failed: ${error instanceof Error ? error.message.slice(0, 300) : 'unknown error'}`;
      this.logger.error(detail);
      await sql`UPDATE demo_portal.resets SET status = 'failed', detail = ${detail}, finished_at = now()
        WHERE id = ${resetId}`.execute(this.db);
      await this.event(op.id, 'demo_data.reset_failed');
      if (error instanceof DemoResetRefused) {
        throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'RESET_REFUSED', error.message);
      }
      return { status: 'failed' as const, durationMs: Date.now() - started, summary: {}, detail };
    } finally {
      this.resetRunning = false;
    }
  }
}
