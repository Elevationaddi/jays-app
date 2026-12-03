import { sql } from 'kysely';
import { twoFactorSetupSchema, twoFactorStatusSchema } from '@jays/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminLogin,
  bearer,
  type Harness,
  PASSWORD,
  provisionAdmin,
  signUp,
  startHarness,
} from '../testing/harness.js';
import { totpAt, TOTP_STEP_SECONDS } from './totp.js';

// Optional two-step sign-in for customers and business owners (audit P2-7, ADR-0046).
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h.close();
});

const login = (email: string, totpCode?: string) =>
  h
    .http()
    .post('/v1/auth/login')
    .send({ identifier: email, password: PASSWORD, ...(totpCode ? { totpCode } : {}) });

describe('two-step sign-in', () => {
  it('turns on with a first code, then asks for a single-use code at sign-in', async () => {
    const user = await signUp(h);
    const auth = bearer(user);
    const off = twoFactorStatusSchema.parse(
      (await h.http().get('/v1/me/two-factor').set('Authorization', auth).expect(200)).body,
    );
    expect(off.enabled).toBe(false);

    const setup = twoFactorSetupSchema.parse(
      (await h.http().post('/v1/me/two-factor/setup').set('Authorization', auth).expect(200)).body,
    );
    expect(setup.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    // Not on until the first code matches (sign-in attempts are limited to five per 15 minutes,
    // so this checks the status rather than signing in).
    expect(
      (await h.http().get('/v1/me/two-factor').set('Authorization', auth).expect(200)).body.enabled,
    ).toBe(false);
    await h
      .http()
      .post('/v1/me/two-factor/enable')
      .set('Authorization', auth)
      .send({ code: '000000' })
      .expect(422);
    const first = totpAt(setup.secret, h.clock.now());
    const on = await h
      .http()
      .post('/v1/me/two-factor/enable')
      .set('Authorization', auth)
      .send({ code: first })
      .expect(200);
    expect(on.body.enabled).toBe(true);

    // Password alone is not enough; the same code cannot be used twice.
    expect((await login(user.email).expect(401)).body.error.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await login(user.email, first).expect(401)).body.error.code).toBe(
      'INVALID_TWO_FACTOR_CODE',
    );
    h.clock.advance(TOTP_STEP_SECONDS);
    const next = totpAt(setup.secret, h.clock.now());
    await login(user.email, next).expect(200);
    expect((await login(user.email, next).expect(401)).body.error.code).toBe(
      'INVALID_TWO_FACTOR_CODE',
    );

    // Code attempts count towards the same sign-in limit as passwords (LIMITS.loginPerIdentifier).

    // Turning it off needs the password and a fresh code.
    h.clock.advance(TOTP_STEP_SECONDS);
    await h
      .http()
      .post('/v1/me/two-factor/disable')
      .set('Authorization', auth)
      .send({ password: 'Not-the-password-1', code: totpAt(setup.secret, h.clock.now()) })
      .expect(422);
    await h
      .http()
      .post('/v1/me/two-factor/disable')
      .set('Authorization', auth)
      .send({ password: PASSWORD, code: totpAt(setup.secret, h.clock.now()) })
      .expect(200);
    await login(user.email).expect(200);

    const notices = await h.db
      .selectFrom('outbox')
      .select('payload')
      .where('event_type', '=', 'security.two_factor_changed')
      .where(sql<boolean>`payload->>'userId' = ${user.user.id}`)
      .execute();
    expect(notices).toHaveLength(2);
    const secrets = await h.db
      .selectFrom('users')
      .select(['mfa_secret_enc', 'mfa_pending_secret_enc'])
      .where('id', '=', user.user.id)
      .executeTakeFirstOrThrow();
    expect(secrets).toEqual({ mfa_secret_enc: null, mfa_pending_secret_enc: null });
  });

  it('lets support reset it for a lost phone, signing the person out everywhere', async () => {
    const user = await signUp(h);
    const auth = bearer(user);
    const setup = twoFactorSetupSchema.parse(
      (await h.http().post('/v1/me/two-factor/setup').set('Authorization', auth).expect(200)).body,
    );
    await h
      .http()
      .post('/v1/me/two-factor/enable')
      .set('Authorization', auth)
      .send({ code: totpAt(setup.secret, h.clock.now()) })
      .expect(200);
    const analyst = bearer(await adminLogin(h, await provisionAdmin(h, ['analyst'])));
    await h
      .http()
      .post(`/v1/admin/customers/${user.user.id}/two-factor/reset`)
      .set('Authorization', analyst)
      .send({ reason: 'Identity checked on a call; phone lost.' })
      .expect(403);
    const support = bearer(await adminLogin(h, await provisionAdmin(h, ['support'])));
    const reset = await h
      .http()
      .post(`/v1/admin/customers/${user.user.id}/two-factor/reset`)
      .set('Authorization', support)
      .send({ reason: 'Identity checked on a call; phone lost.' })
      .expect(200);
    expect(reset.body.twoFactorEnabled).toBe(false);
    await h.http().get('/v1/me/two-factor').set('Authorization', auth).expect(401);
    await login(user.email).expect(200);
  });
});
