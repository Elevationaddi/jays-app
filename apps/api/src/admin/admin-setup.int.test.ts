import { ADMIN_SETUP_SECRET_HEADER } from '@jays/contracts';
import { createDb, loadMigrations, runMigrations } from '@jays/db';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, provisionAdmin, startHarness } from '../testing/harness.js';
import { bootstrapFirstAdmin, needsFirstAdmin, SuperadminExistsError } from './bootstrap.js';

const SECRET = 'fictional-admin-setup-secret-0000000000000';
let h: Harness;
beforeAll(async () => {
  h = await startHarness({ env: { ADMIN_SETUP_SECRET: SECRET } });
  // The shared test database always has a superadmin once this has run.
  await provisionAdmin(h, ['superadmin']);
});
afterAll(async () => {
  await h.close();
});

describe('first-admin set-up from the admin console', () => {
  it('answers 404 without the console secret, even for a bad body', async () => {
    await h.http().get('/v1/admin-setup/status').expect(404);
    await h
      .http()
      .get('/v1/admin-setup/status')
      .set(ADMIN_SETUP_SECRET_HEADER, 'wrong')
      .expect(404);
    await h.http().post('/v1/admin-setup').send({ nonsense: true }).expect(404);
  });

  it('refuses once a superadmin exists, so it cannot become a back door', async () => {
    const status = await h
      .http()
      .get('/v1/admin-setup/status')
      .set(ADMIN_SETUP_SECRET_HEADER, SECRET)
      .expect(200);
    expect(status.body).toEqual({ needed: false });
    await h
      .http()
      .post('/v1/admin-setup')
      .set(ADMIN_SETUP_SECRET_HEADER, SECRET)
      .send({ email: 'not-an-email', displayName: 'X' })
      .expect(400);
    const refused = await h
      .http()
      .post('/v1/admin-setup')
      .set(ADMIN_SETUP_SECRET_HEADER, SECRET)
      .send({ email: 'first.admin@example.test', displayName: 'First Admin' })
      .expect(409);
    expect(refused.body.error.code).toBe('ALREADY_SET_UP');
  });

  it('creates exactly one superadmin invitation on a new database', async () => {
    // A scratch database with no admins at all, like a freshly created staging database.
    const base = process.env['DATABASE_URL']!;
    const name = `it_setup_${process.pid}_${Date.now()}`;
    const admin = new pg.Client({ connectionString: base });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const url = base.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
    const pool = new pg.Pool({ connectionString: url, max: 3 });
    try {
      const client = await pool.connect();
      await runMigrations(client, await loadMigrations());
      client.release();
      const db = createDb(pool);
      expect(await needsFirstAdmin(db)).toBe(true);
      // Two set-ups at once: exactly one wins.
      const results = await Promise.allSettled([
        bootstrapFirstAdmin(db, { email: 'A@example.test', displayName: 'A', via: 'console' }),
        bootstrapFirstAdmin(db, { email: 'b@example.test', displayName: 'B', via: 'console' }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const lost = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(lost.reason).toBeInstanceOf(SuperadminExistsError);
      expect(await needsFirstAdmin(db)).toBe(false);
      const accounts = await db.selectFrom('admin_accounts').select(['email', 'status']).execute();
      expect(accounts).toHaveLength(1);
      expect(accounts[0]?.status).toBe('invited');
      const audit = await db
        .selectFrom('audit_logs')
        .select('reason')
        .where('action', '=', 'admin.bootstrapped')
        .execute();
      expect(audit.map((a) => a.reason)).toEqual([
        'First superadmin set-up from the admin console',
      ]);
    } finally {
      await pool.end();
      await admin.query(`DROP DATABASE IF EXISTS ${name}`);
      await admin.end();
    }
  });
});
