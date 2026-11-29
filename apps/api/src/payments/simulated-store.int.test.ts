import { createDb, type Db } from '@jays/db';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MockPaymentProvider, verifySignature } from './mock-provider.js';
import { PostgresSimulatedStore } from './simulated-store.js';

/**
 * The simulated payment system keeps its books in PostgreSQL (ADR-0041), so a payment started on
 * one API instance can be finished on another, as on Vercel.
 */
describe('simulated payment system on PostgreSQL', () => {
  const secret = 'local-dev-only-simulated-webhook-secret';
  let pool: pg.Pool;
  let db: Db;
  const now = new Date();
  const clock = { now: () => now };
  const received: { body: string; signature: string }[] = [];
  let status = 200;
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    received.push({ body: String(init.body), signature: headers['x-psp-signature'] ?? '' });
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  const provider = () =>
    new MockPaymentProvider(
      secret,
      new PostgresSimulatedStore(db, clock, 'http://api.test/v1/webhooks/payments', fakeFetch),
      clock,
    );

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: process.env['DATABASE_URL'], max: 3 });
    db = createDb(pool);
  });
  afterAll(async () => {
    await pool.end();
  });

  it('pays on another instance, delivers one signed webhook and refuses a second payment', async () => {
    const key = `sim-${crypto.randomUUID()}`;
    const intent = await provider().createIntent({
      amountFils: 12_500,
      currency: 'AED',
      idempotencyKey: key,
      metadata: {},
    });
    // Same key, other instance: the same intent.
    expect(
      (
        await provider().createIntent({
          amountFils: 12_500,
          currency: 'AED',
          idempotencyKey: key,
          metadata: {},
        })
      ).intentId,
    ).toBe(intent.intentId);

    received.length = 0;
    const other = provider();
    expect(await other.confirm(intent.intentId, intent.clientSecret, 'success')).toBe(1);
    await other.deliverPending();
    const mine = received.filter((r) => r.body.includes(intent.intentId));
    expect(mine).toHaveLength(1);
    const delivery = mine[0] as { body: string; signature: string };
    expect(verifySignature(secret, Buffer.from(delivery.body), delivery.signature, now)).toBe(true);
    expect(JSON.parse(delivery.body).type).toBe('payment_intent.succeeded');
    await expect(
      provider().confirm(intent.intentId, intent.clientSecret, 'success'),
    ).rejects.toThrow('ALREADY_CONFIRMED');
    await expect(provider().confirm(intent.intentId, 'pi_secret_wrong', 'success')).rejects.toThrow(
      'NOT_FOUND',
    );
  });

  it('declines, and never refunds more than was captured even when two refunds race', async () => {
    const declined = await provider().createIntent({
      amountFils: 5_000,
      currency: 'AED',
      idempotencyKey: `sim-${crypto.randomUUID()}`,
      metadata: {},
    });
    expect(await provider().confirm(declined.intentId, declined.clientSecret, 'fail')).toBe(1);
    await expect(
      provider().refund({
        intentId: declined.intentId,
        amountFils: 100,
        idempotencyKey: `r-${crypto.randomUUID()}`,
        reference: 'x',
      }),
    ).rejects.toThrow('refund refused');

    const paid = await provider().createIntent({
      amountFils: 10_000,
      currency: 'AED',
      idempotencyKey: `sim-${crypto.randomUUID()}`,
      metadata: {},
    });
    await provider().confirm(paid.intentId, paid.clientSecret, 'success');
    const results = await Promise.allSettled(
      [1, 2].map((n) =>
        provider().refund({
          intentId: paid.intentId,
          amountFils: 7_000,
          idempotencyKey: `r-${paid.intentId}-${n}`,
          reference: `ref-${n}`,
        }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    // The same key returns the same refund.
    const first = results.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{
      refundId: string;
    }>;
    const winner = (
      await db
        .selectFrom('simulated_psp_objects')
        .select('idempotency_key')
        .where('id', '=', first.value.refundId)
        .executeTakeFirstOrThrow()
    ).idempotency_key;
    expect(
      (
        await provider().refund({
          intentId: paid.intentId,
          amountFils: 7_000,
          idempotencyKey: winner,
          reference: 'again',
        })
      ).refundId,
    ).toBe(first.value.refundId);

    const records = await provider().listRecords({
      from: new Date(now.getTime() - 1000),
      to: new Date(now.getTime() + 1000),
    });
    expect(
      records.some(
        (r) => r.kind === 'payment' && r.ref === declined.intentId && r.status === 'failed',
      ),
    ).toBe(true);
    expect(records.filter((r) => r.kind === 'refund' && r.intentId === paid.intentId)).toHaveLength(
      1,
    );
  });

  it('retries a webhook the API refused with a server error, and keeps payouts idempotent', async () => {
    status = 503;
    const p = provider();
    const key = `po-${crypto.randomUUID()}`;
    const payout = await p.createPayout({
      reference: crypto.randomUUID(),
      businessId: crypto.randomUUID(),
      destinationAccount: null,
      amountFils: 3_000,
      currency: 'AED',
      idempotencyKey: key,
    });
    await p.deliverPending();
    const pending = await db
      .selectFrom('simulated_psp_events')
      .select(['attempts', 'delivered_at', 'last_error'])
      .where('body', 'like', `%${payout.payoutId}%`)
      .executeTakeFirstOrThrow();
    expect(pending.delivered_at).toBeNull();
    expect(pending.last_error).toBe('HTTP 503');
    status = 200;
    expect(
      (
        await provider().createPayout({
          reference: 'x',
          businessId: crypto.randomUUID(),
          destinationAccount: null,
          amountFils: 3_000,
          currency: 'AED',
          idempotencyKey: key,
        })
      ).payoutId,
    ).toBe(payout.payoutId);
  });
});
