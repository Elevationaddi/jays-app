import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  adminLogin,
  bearer,
  PASSWORD,
  type Harness,
  provisionAdmin,
  signUp,
  startHarness,
  uniqueEmail,
} from '../testing/harness.js';
import { PlatformSettingsService } from './platform-settings.service.js';

// Maintenance mode and feature switches (ADR-0045).
let h: Harness;
let ops: string;
let support: string;
beforeAll(async () => {
  h = await startHarness();
  ops = bearer(await adminLogin(h, await provisionAdmin(h, ['operations'])));
  support = bearer(await adminLogin(h, await provisionAdmin(h, ['support'])));
});
afterEach(async () => {
  await h.db.deleteFrom('platform_settings').execute();
  h.app.get(PlatformSettingsService).invalidate();
});
afterAll(async () => {
  await h.close();
});

const put = (key: string, body: Record<string, unknown>, auth = ops) =>
  h.http().put(`/v1/admin/settings/switches/${key}`).set('Authorization', auth).send(body);

describe('admin settings (ADR-0045)', () => {
  it('shows the overview without secrets, only to operations', async () => {
    await h.http().get('/v1/admin/settings').set('Authorization', support).expect(403);
    const res = await h.http().get('/v1/admin/settings').set('Authorization', ops).expect(200);
    expect(res.body.switches).toHaveLength(10);
    expect(res.body.switches.every((s: { isDefault: boolean }) => s.isDefault)).toBe(true);
    expect(res.body.environment.paymentProvider).toBe('mock');
    expect(JSON.stringify(res.body)).not.toMatch(/secret|token|password/i);
  });

  it('needs a reason, and typed confirmation for switches that stop the marketplace', async () => {
    await put('new_orders', { enabled: false }).expect(400);
    const unconfirmed = await put('new_orders', { enabled: false, reason: 'Payment incident' });
    expect(unconfirmed.status).toBe(422);
    expect(unconfirmed.body.error.code).toBe('CONFIRMATION_REQUIRED');
    await put('maintenance_mode', { enabled: true, reason: 'Database upgrade' }).expect(422);
    await put('nonsense', { enabled: false, reason: 'Testing it' }).expect(404);
    // Switching reviews off is reversible and affects one feature: no typed confirmation.
    const ok = await put('reviews', { enabled: false, reason: 'Spam wave' }).expect(200);
    expect(ok.body.find((s: { key: string }) => s.key === 'reviews').enabled).toBe(false);
    const history = await h
      .http()
      .get('/v1/admin/settings/history')
      .set('Authorization', ops)
      .expect(200);
    expect(history.body[0]).toMatchObject({ key: 'reviews', from: true, to: false });
  });

  it('pauses registration with 503 FEATURE_PAUSED and resumes it', async () => {
    await put('user_registration', { enabled: false, reason: 'Pausing sign-ups' }).expect(200);
    const res = await h
      .http()
      .post('/v1/auth/register')
      .send({ email: uniqueEmail(), password: PASSWORD, acceptTerms: true });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('FEATURE_PAUSED');
    const status = await h.http().get('/v1/platform/status').expect(200);
    expect(status.body.features.user_registration).toBe(false);
    await put('user_registration', { enabled: true, reason: 'Sign-ups back' }).expect(200);
    await signUp(h);
  });

  it('maintenance mode refuses changes but keeps browsing and admin working', async () => {
    const customer = await signUp(h);
    await put('maintenance_mode', {
      enabled: true,
      reason: 'Database upgrade',
      confirm: 'maintenance_mode',
      message: { en: 'Back soon.', ar: 'نعود قريبا.' },
    }).expect(200);
    const refused = await h
      .http()
      .post('/v1/businesses')
      .set('Authorization', bearer(customer))
      .send({ displayName: { en: 'Fictional', ar: 'تجريبي' }, modes: ['shop'] });
    expect(refused.status).toBe(503);
    expect(refused.body.error.code).toBe('MAINTENANCE');
    expect(refused.headers['retry-after']).toBe('300');
    await h.http().get('/v1/me').set('Authorization', bearer(customer)).expect(200);
    const status = await h.http().get('/v1/platform/status').expect(200);
    expect(status.body).toMatchObject({ maintenance: true, message: { en: 'Back soon.' } });
    await put('maintenance_mode', { enabled: false, reason: 'Upgrade finished' }).expect(200);
  });
});
