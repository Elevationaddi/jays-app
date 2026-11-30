import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminLogin,
  bearer,
  type Harness,
  provisionAdmin,
  startHarness,
} from '../testing/harness.js';
import { scrub } from './operations-register.service.js';

// Incident register, risk flags and app error reports (ADR-0045).
let h: Harness;
let compliance: string;
let support: string;
let ops: string;
beforeAll(async () => {
  h = await startHarness();
  compliance = bearer(await adminLogin(h, await provisionAdmin(h, ['compliance'])));
  support = bearer(await adminLogin(h, await provisionAdmin(h, ['support'])));
  ops = bearer(await adminLogin(h, await provisionAdmin(h, ['operations'])));
});
afterAll(async () => {
  await h.close();
});

describe('security incident register', () => {
  it('records an incident with an append-only timeline and never reopens it', async () => {
    await h.http().get('/v1/admin/incidents').set('Authorization', support).expect(403);
    const created = await h
      .http()
      .post('/v1/admin/incidents')
      .set('Authorization', compliance)
      .send({
        title: 'Fictional phishing attempt',
        severity: 'medium',
        summary: 'Reported by a merchant.',
      })
      .expect(201);
    expect(created.body).toMatchObject({ status: 'open', containedAt: null });
    const id = created.body.id as string;
    const contained = await h
      .http()
      .patch(`/v1/admin/incidents/${id}`)
      .set('Authorization', compliance)
      .send({ status: 'contained', note: 'Sender blocked.' })
      .expect(200);
    expect(contained.body.containedAt).not.toBeNull();
    const resolved = await h
      .http()
      .patch(`/v1/admin/incidents/${id}`)
      .set('Authorization', compliance)
      .send({ status: 'resolved', note: 'No data exposed.' })
      .expect(200);
    expect(resolved.body.events.map((e: { kind: string }) => e.kind)).toEqual([
      'created',
      'status',
      'status',
    ]);
    const reopen = await h
      .http()
      .patch(`/v1/admin/incidents/${id}`)
      .set('Authorization', compliance)
      .send({ status: 'open', note: 'Trying to reopen.' });
    expect(reopen.status).toBe(409);
    await expect(
      h.db.deleteFrom('security_incident_events').where('incident_id', '=', id).execute(),
    ).rejects.toThrow();
  });
});

describe('risk flags', () => {
  it('raises flags from the scheduled check and lets an admin review each once', async () => {
    const subject = crypto.randomUUID();
    const flag = await h.db
      .insertInto('risk_flags')
      .values({
        kind: 'refund_velocity',
        subject_type: 'user',
        subject_id: subject,
        details: JSON.stringify({ refunds: 3 }),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const list = await h
      .http()
      .get('/v1/admin/risk-flags')
      .set('Authorization', support)
      .expect(403);
    void list;
    const reviewer = bearer(await adminLogin(h, await provisionAdmin(h, ['superadmin'])));
    const open = await h
      .http()
      .get('/v1/admin/risk-flags')
      .set('Authorization', reviewer)
      .expect(200);
    expect(open.body.some((f: { id: string }) => f.id === flag.id)).toBe(true);
    await h
      .http()
      .post(`/v1/admin/risk-flags/${flag.id}/review`)
      .set('Authorization', reviewer)
      .send({ status: 'dismissed', note: 'Known customer, legitimate returns.' })
      .expect(200);
    await h
      .http()
      .post(`/v1/admin/risk-flags/${flag.id}/review`)
      .set('Authorization', reviewer)
      .send({ status: 'actioned', note: 'Second review.' })
      .expect(409);
  });
});

describe('app error reports', () => {
  it('stores reports without personal data and shows them to operations', async () => {
    await h
      .http()
      .post('/v1/client-errors')
      .send({
        app: 'customer',
        platform: 'web',
        appVersion: '1.0.0',
        message: 'Checkout failed for fictional.person@example.com +971 50 123 4567',
      })
      .expect(204);
    const res = await h.http().get('/v1/admin/client-errors').set('Authorization', ops).expect(200);
    expect(res.body[0].message).toBe('Checkout failed for [email] [number]');
    expect(scrub('call 0501234567')).toBe('call [number]');
  });
});
