import { randomBytes } from 'node:crypto';
import { demoPortalEnabled, demoRedeemResponseSchema } from '@jays/contracts';
import { sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword, SecretBox, sha256 } from '../auth/crypto.js';
import { generateTotpSecret, totpAt } from '../auth/totp.js';
import { bearer, createBusiness, type Harness, signUp, startHarness } from '../testing/harness.js';
import { testEnv } from '../testing/test-env.js';
import { assertResettable, DemoResetRefused } from './demo-reset.js';
import { PERSONA_ACCOUNTS } from './demo-portal.service.js';

// Staging demonstration portal (ADR-0050): operators, one-time handoffs, refusals.
const SECRET = `local-dev-only-${randomBytes(24).toString('hex')}`;
const box = new SecretBox(testEnv().MFA_ENCRYPTION_KEY);
let h: Harness;
let off: Harness;
beforeAll(async () => {
  h = await startHarness({ env: { DEMO_PORTAL: 'on', DEMO_PORTAL_SECRET: SECRET } });
  off = await startHarness();
  // The portal tables (migration 0031) exist after the normal test migrations. No other test
  // file uses them; start each run without operators left by an earlier run.
  await sql`UPDATE demo_portal.operators SET revoked_at = now() WHERE revoked_at IS NULL`.execute(
    h.db,
  );
});
afterAll(async () => {
  // Leave no demonstration accounts behind: the production database guard test refuses them.
  await h.db.updateTable('users').set({ is_demo: false }).where('is_demo', '=', true).execute();
  await h.close();
  await off.close();
});

const portal = (path: string) => `/v1/staging/demo-portal${path}`;
const withSecret = (req: ReturnType<Harness['http']>) => req;

function api() {
  const http = h.http();
  return {
    get: (path: string, session?: string) =>
      withSecret(http)
        .get(portal(path))
        .set('x-demo-portal-secret', SECRET)
        .set('x-demo-portal-session', session ?? ''),
    post: (path: string, body: object, session?: string) =>
      withSecret(http)
        .post(portal(path))
        .set('x-demo-portal-secret', SECRET)
        .set('x-demo-portal-session', session ?? '')
        .send(body),
    delete: (path: string, session?: string) =>
      withSecret(http)
        .delete(portal(path))
        .set('x-demo-portal-secret', SECRET)
        .set('x-demo-portal-session', session ?? ''),
  };
}

/** Creates a pending operator with a known enrolment token (as bootstrap or "add operator" do). */
async function pendingOperator(label = `Tester ${randomBytes(4).toString('hex')}`) {
  const token = randomBytes(32).toString('base64url');
  const secret = generateTotpSecret();
  const { rows } = await sql<{ id: string }>`
    INSERT INTO demo_portal.operators (label) VALUES (${label}) RETURNING id`.execute(h.db);
  const id = (rows[0] as { id: string }).id;
  await sql`INSERT INTO demo_portal.enrollments (operator_id, token_hash, pending_secret_enc, expires_at)
    VALUES (${id}, ${sha256(token)}, ${box.seal(secret)}, now() + interval '1 day')`.execute(h.db);
  return { id, label, token, secret };
}

async function enrolledOperator() {
  const op = await pendingOperator();
  h.clock.advance(30);
  const res = await api()
    .post(`/enrollments/${op.token}/confirm`, { code: totpAt(op.secret, h.clock.now()) })
    .expect(200);
  return { ...op, session: res.body.token as string };
}

/** The fixed demo accounts the personas open, created here if this test database lacks them. */
async function demoUser(email: string) {
  const existing = await h.db
    .selectFrom('users')
    .select('id')
    .where('email', '=', email)
    .executeTakeFirst();
  if (existing) {
    await h.db
      .updateTable('users')
      .set({ is_demo: true, status: 'active' })
      .where('id', '=', existing.id)
      .execute();
    return existing.id;
  }
  const session = await signUp(h, email);
  await h.db
    .updateTable('users')
    .set({ is_demo: true })
    .where('id', '=', session.user.id)
    .execute();
  return session.user.id;
}

describe('demo portal access', () => {
  it('does not exist without the switch (production can never turn it on)', async () => {
    await off.http().get(portal('/state')).set('x-demo-portal-secret', SECRET).expect(404);
    expect(demoPortalEnabled({ APP_ENV: 'production', DEMO_PORTAL: 'on' })).toBe(false);
    expect(demoPortalEnabled({ APP_ENV: 'staging', DEMO_PORTAL: 'off' })).toBe(false);
    expect(demoPortalEnabled({ APP_ENV: 'staging', DEMO_PORTAL: 'on' })).toBe(true);
  });

  it('hides every operator endpoint without the portal host secret', async () => {
    await h.http().get(portal('/state')).expect(404);
    await h
      .http()
      .get(portal('/state'))
      .set('x-demo-portal-secret', 'wrong-secret-value')
      .expect(404);
    await h.http().post(portal('/bootstrap')).send({ label: 'Someone' }).expect(404);
    await api().get('/state').expect(200);
  });

  it('refuses a second bootstrap once an operator has enrolled', async () => {
    await enrolledOperator();
    const res = await api().post('/bootstrap', { label: 'Intruder' }).expect(409);
    expect(res.body.error.code).toBe('ALREADY_SET_UP');
  });

  it('enrols with an authenticator code, once', async () => {
    const op = await pendingOperator();
    const view = await api().get(`/enrollments/${op.token}`).expect(200);
    expect(view.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    await api().post(`/enrollments/${op.token}/confirm`, { code: '000000' }).expect(400);
    h.clock.advance(30);
    const ok = await api()
      .post(`/enrollments/${op.token}/confirm`, { code: totpAt(op.secret, h.clock.now()) })
      .expect(200);
    expect(ok.body.operator.label).toBe(op.label);
    await api().get(`/enrollments/${op.token}`).expect(404);
  });

  it('signs in with name and a fresh code, and refuses a replayed code', async () => {
    const op = await enrolledOperator();
    h.clock.advance(30);
    const code = totpAt(op.secret, h.clock.now());
    const res = await api().post('/sign-in', { label: op.label.toUpperCase(), code }).expect(200);
    await api().get('/overview', res.body.token).expect(200);
    await api().post('/sign-in', { label: op.label, code }).expect(401);
    await api().get('/overview', 'not-a-session').expect(401);
  });

  it('adds and revokes operators; a revoked operator loses its sessions', async () => {
    const admin = await enrolledOperator();
    const added = await api()
      .post('/operators', { label: `Guest ${Date.now()}` }, admin.session)
      .expect(201);
    expect(added.body.token).toBeTruthy();
    const other = await enrolledOperator();
    await api().delete(`/operators/${other.id}`, admin.session).expect(204);
    await api().get('/overview', other.session).expect(401);
  });
});

describe('demo handoffs', () => {
  it('opens the demo customer once, in the customer app only', async () => {
    const op = await enrolledOperator();
    const userId = await demoUser(PERSONA_ACCOUNTS.customer!.email);
    const handoff = await api().post('/handoffs', { persona: 'customer' }, op.session).expect(201);
    expect(handoff.body.app).toBe('customer');
    const code = handoff.body.code as string;

    await h.http().post(portal('/handoffs/redeem')).send({ code, app: 'business' }).expect(400);
    const res = await h.http().post(portal('/handoffs/redeem')).send({ code, app: 'customer' });
    // A code presented to the wrong application is refused and stays unused.
    expect(res.status).toBe(200);
    const session = demoRedeemResponseSchema.parse(res.body);
    expect(session.audience).toBe('user');
    const me = await h.http().get('/v1/me').set('Authorization', bearer(session)).expect(200);
    expect(me.body.id).toBe(userId);
    await h.http().post(portal('/handoffs/redeem')).send({ code, app: 'customer' }).expect(400);
  });

  it('opens a business owner with the business and workspace', async () => {
    const op = await enrolledOperator();
    const email = PERSONA_ACCOUNTS.business_product!.email;
    const userId = await demoUser(email);
    const hasBusiness = await h.db
      .selectFrom('memberships')
      .select('business_id')
      .where('user_id', '=', userId)
      .executeTakeFirst();
    if (!hasBusiness) {
      // The portal never knows the password: the business is created through a demo session.
      const { tokens } = await (async () => {
        const handoff = await api().post('/handoffs', { persona: 'business_product' }, op.session);
        return demoRedeemResponseSchema.parse(
          (
            await h
              .http()
              .post(portal('/handoffs/redeem'))
              .send({ code: handoff.body.code, app: 'business' })
          ).body,
        );
      })();
      await createBusiness(h, { tokens }, ['shop']);
    }
    const handoff = await api()
      .post('/handoffs', { persona: 'business_product' }, op.session)
      .expect(201);
    const res = await h
      .http()
      .post(portal('/handoffs/redeem'))
      .send({ code: handoff.body.code, app: 'business' })
      .expect(200);
    const session = demoRedeemResponseSchema.parse(res.body);
    expect(session.businessId).toBeTruthy();
    expect(session.workspace).toBe('shop');
  });

  it('opens the demo super admin with an admin session', async () => {
    const op = await enrolledOperator();
    const email = PERSONA_ACCOUNTS.admin!.email;
    let admin = await h.db
      .selectFrom('admin_accounts')
      .select('id')
      .where('email', '=', email)
      .executeTakeFirst();
    if (!admin) {
      admin = await h.db
        .insertInto('admin_accounts')
        .values({
          email,
          display_name: 'Demo superadmin admin',
          password_hash: await hashPassword(randomBytes(16).toString('hex')),
          status: 'active',
          mfa_secret_enc: box.seal(generateTotpSecret()),
          mfa_enabled_at: new Date(),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await h.db
        .insertInto('admin_roles')
        .values({ admin_id: admin.id, role: 'superadmin' })
        .execute();
    }
    const handoff = await api().post('/handoffs', { persona: 'admin' }, op.session).expect(201);
    const res = await h
      .http()
      .post(portal('/handoffs/redeem'))
      .send({ code: handoff.body.code, app: 'admin' })
      .expect(200);
    const session = demoRedeemResponseSchema.parse(res.body);
    expect(session.audience).toBe('admin');
    const me = await h.http().get('/v1/admin/me').set('Authorization', bearer(session)).expect(200);
    expect(me.body.email).toBe(email);
    // A user-audience call with an admin token is refused (separate sessions, separate rights).
    await h.http().get('/v1/me').set('Authorization', bearer(session)).expect(401);
  });

  it('creates a fresh demo account for the new-business journey', async () => {
    const op = await enrolledOperator();
    const handoff = await api()
      .post('/handoffs', { persona: 'business_new' }, op.session)
      .expect(201);
    const res = await h
      .http()
      .post(portal('/handoffs/redeem'))
      .send({ code: handoff.body.code, app: 'business' })
      .expect(200);
    const session = demoRedeemResponseSchema.parse(res.body);
    const me = await h.http().get('/v1/me').set('Authorization', bearer(session)).expect(200);
    expect(me.body.email).toMatch(/^new-business-.+@demo\.jays\.example$/);
    expect(me.body.hasBusinessMembership).toBe(false);
  });

  it('never opens an account that is not demo data, and expires codes', async () => {
    const op = await enrolledOperator();
    const userId = await demoUser(PERSONA_ACCOUNTS.customer!.email);
    const handoff = await api().post('/handoffs', { persona: 'customer' }, op.session).expect(201);
    await h.db.updateTable('users').set({ is_demo: false }).where('id', '=', userId).execute();
    try {
      await h
        .http()
        .post(portal('/handoffs/redeem'))
        .send({ code: handoff.body.code, app: 'customer' })
        .expect(400);
    } finally {
      await h.db.updateTable('users').set({ is_demo: true }).where('id', '=', userId).execute();
    }
    const late = await api().post('/handoffs', { persona: 'customer' }, op.session).expect(201);
    h.clock.advance(180);
    await h
      .http()
      .post(portal('/handoffs/redeem'))
      .send({ code: late.body.code, app: 'customer' })
      .expect(400);
  });

  it('a revoked operator’s unused codes stop working', async () => {
    const op = await enrolledOperator();
    const keeper = await enrolledOperator();
    await demoUser(PERSONA_ACCOUNTS.customer!.email);
    const handoff = await api().post('/handoffs', { persona: 'customer' }, op.session).expect(201);
    await api().delete(`/operators/${op.id}`, keeper.session).expect(204);
    await h
      .http()
      .post(portal('/handoffs/redeem'))
      .send({ code: handoff.body.code, app: 'customer' })
      .expect(400);
  });
});

describe('demo reset safety', () => {
  it('refuses to wipe a database that holds non-demo accounts', async () => {
    // The shared test database always holds ordinary test accounts.
    await signUp(h);
    const client = new pg.Client({ connectionString: process.env['DATABASE_URL'] });
    await client.connect();
    try {
      await expect(assertResettable(client)).rejects.toBeInstanceOf(DemoResetRefused);
    } finally {
      await client.end();
    }
  });
});
