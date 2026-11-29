import { sql } from 'kysely';
import type { Db } from '@jays/db';
import type { Clock } from '../common/clock.js';
import type { SimulatedStore, WebhookDelivery } from './mock-provider.js';
import type { ProviderRecord } from './provider.js';

type IntentRow = {
  id: string;
  client_secret: string | null;
  amount_fils: number | null;
  currency: string | null;
  status: string;
  updated_at: Date;
};

function toIntent(row: IntentRow) {
  return {
    intentId: row.id,
    clientSecret: row.client_secret ?? '',
    amountFils: row.amount_fils ?? 0,
    currency: (row.currency ?? 'AED').trim(),
    status: row.status as 'requires_payment' | 'succeeded' | 'failed',
    updatedAt: row.updated_at,
  };
}

const MAX_ATTEMPTS = 12;

/**
 * The simulated provider's books in PostgreSQL (ADR-0041), so every API instance on Vercel sees
 * the same intents, refunds and payouts. Events are stored first and delivered afterwards: right
 * away by `deliverPending` when the caller can wait, and by the every-minute cron otherwise.
 */
export class PostgresSimulatedStore implements SimulatedStore {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly webhookUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private intents() {
    return this.db
      .selectFrom('simulated_psp_objects')
      .select(['id', 'client_secret', 'amount_fils', 'currency', 'status', 'updated_at'])
      .where('kind', '=', 'intent');
  }

  async findIntentByKey(key: string) {
    const row = await this.intents().where('idempotency_key', '=', key).executeTakeFirst();
    return row ? toIntent(row) : null;
  }

  async findIntent(intentId: string) {
    const row = await this.intents().where('id', '=', intentId).executeTakeFirst();
    return row ? toIntent(row) : null;
  }

  async insertIntent(intent: ReturnType<typeof toIntent>, key: string) {
    await this.db
      .insertInto('simulated_psp_objects')
      .values({
        id: intent.intentId,
        kind: 'intent',
        idempotency_key: key,
        status: intent.status,
        amount_fils: intent.amountFils,
        currency: intent.currency,
        client_secret: intent.clientSecret,
        updated_at: intent.updatedAt,
      })
      .onConflict((oc) => oc.columns(['kind', 'idempotency_key']).doNothing())
      .execute();
    // A concurrent request with the same key may have won; return whichever row is stored.
    return (await this.findIntentByKey(key)) as ReturnType<typeof toIntent>;
  }

  async settleIntent(intentId: string, status: 'succeeded' | 'failed', at: Date) {
    const result = await this.db
      .updateTable('simulated_psp_objects')
      .set({ status, updated_at: at })
      .where('kind', '=', 'intent')
      .where('id', '=', intentId)
      .where('status', '=', 'requires_payment')
      .executeTakeFirst();
    return Number(result.numUpdatedRows) === 1;
  }

  async findRecordByKey(kind: 'refund' | 'payout', key: string) {
    const row = await this.db
      .selectFrom('simulated_psp_objects')
      .select('id')
      .where('kind', '=', kind)
      .where('idempotency_key', '=', key)
      .executeTakeFirst();
    return row?.id ?? null;
  }

  async insertRefund(record: ProviderRecord, key: string, capturedFils: number) {
    return this.db.transaction().execute(async (trx) => {
      // Lock the intent so two refunds cannot both pass the captured-amount check.
      await trx
        .selectFrom('simulated_psp_objects')
        .select('id')
        .where('kind', '=', 'intent')
        .where('id', '=', record.intentId as string)
        .forUpdate()
        .executeTakeFirst();
      const done = await trx
        .selectFrom('simulated_psp_objects')
        .select('id')
        .where('kind', '=', 'refund')
        .where('idempotency_key', '=', key)
        .executeTakeFirst();
      if (done) return done.id;
      const refunded = await trx
        .selectFrom('simulated_psp_objects')
        .select(sql<number>`coalesce(sum(amount_fils), 0)::int`.as('total'))
        .where('kind', '=', 'refund')
        .where('intent_id', '=', record.intentId as string)
        .executeTakeFirstOrThrow();
      if (Number(refunded.total) + record.amountFils > capturedFils) return null;
      await trx
        .insertInto('simulated_psp_objects')
        .values(this.recordRow(record, key))
        .execute();
      return record.ref;
    });
  }

  async insertPayout(record: ProviderRecord, key: string) {
    await this.db
      .insertInto('simulated_psp_objects')
      .values(this.recordRow(record, key))
      .onConflict((oc) => oc.columns(['kind', 'idempotency_key']).doNothing())
      .execute();
    return (await this.findRecordByKey('payout', key)) as string;
  }

  private recordRow(record: ProviderRecord, key: string) {
    return {
      id: record.ref,
      kind: record.kind as 'refund' | 'payout',
      idempotency_key: key,
      status: record.status,
      intent_id: record.intentId,
      amount_fils: record.amountFils,
      currency: record.currency,
      client_secret: null,
      updated_at: record.at,
    };
  }

  async accountFor(key: string, proposedId: string) {
    await this.db
      .insertInto('simulated_psp_objects')
      .values({
        id: proposedId,
        kind: 'account',
        idempotency_key: key,
        status: 'enabled',
        intent_id: null,
        amount_fils: null,
        currency: null,
        client_secret: null,
        updated_at: this.clock.now(),
      })
      .onConflict((oc) => oc.columns(['kind', 'idempotency_key']).doNothing())
      .execute();
    const row = await this.db
      .selectFrom('simulated_psp_objects')
      .select('id')
      .where('kind', '=', 'account')
      .where('idempotency_key', '=', key)
      .executeTakeFirstOrThrow();
    return row.id;
  }

  async listRecords(from: Date, to: Date): Promise<ProviderRecord[]> {
    const rows = await this.db
      .selectFrom('simulated_psp_objects')
      .select(['id', 'kind', 'status', 'intent_id', 'amount_fils', 'currency', 'updated_at'])
      .where('kind', 'in', ['intent', 'refund', 'payout'])
      .where('status', '!=', 'requires_payment')
      .where('updated_at', '>=', from)
      .where('updated_at', '<', to)
      .execute();
    return rows.map((row) => ({
      kind: row.kind === 'intent' ? 'payment' : (row.kind as 'refund' | 'payout'),
      ref: row.id,
      intentId: row.kind === 'intent' ? row.id : row.intent_id,
      amountFils: row.amount_fils ?? 0,
      currency: (row.currency ?? 'AED').trim(),
      status: row.status as ProviderRecord['status'],
      at: row.updated_at,
    }));
  }

  async tamperAmount(ref: string, amountFils: number) {
    await this.db
      .updateTable('simulated_psp_objects')
      .set({ amount_fils: amountFils })
      .where('id', '=', ref)
      .execute();
  }

  async enqueue(id: string, delivery: WebhookDelivery) {
    await this.db
      .insertInto('simulated_psp_events')
      .values({
        id,
        body: delivery.body,
        headers: JSON.stringify(delivery.headers),
        next_attempt_at: this.clock.now(),
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .execute();
    // Try to deliver shortly, outside the caller's transaction, as a real provider would. If this
    // instance is frozen or the delivery fails, the every-minute cron route retries it.
    setTimeout(() => {
      this.deliverPending().catch(() => undefined);
    }, 300).unref();
  }

  /**
   * Delivers due events to the API's own webhook endpoint, oldest first. Each event is claimed
   * with SKIP LOCKED so two instances never deliver the same row at once; failures back off
   * exponentially and stop after 12 attempts, like a real provider's retry schedule.
   */
  async deliverPending(limit = 20): Promise<{ delivered: number; failed: number }> {
    let delivered = 0;
    let failed = 0;
    for (let i = 0; i < limit; i += 1) {
      const done = await this.db.transaction().execute(async (trx) => {
        const now = this.clock.now();
        const event = await trx
          .selectFrom('simulated_psp_events')
          .select(['id', 'body', 'headers', 'attempts'])
          .where('delivered_at', 'is', null)
          .where('next_attempt_at', '<=', now)
          .where('attempts', '<', MAX_ATTEMPTS)
          .orderBy('created_at')
          .limit(1)
          .forUpdate()
          .skipLocked()
          .executeTakeFirst();
        if (!event) return null;
        let error: string | null = null;
        try {
          const res = await this.fetchImpl(this.webhookUrl, {
            method: 'POST',
            headers: event.headers,
            body: event.body,
            signal: AbortSignal.timeout(10_000),
          });
          // 4xx other than 409/429 means our endpoint refused it for good (as a provider sees it).
          if (res.status >= 500 || res.status === 409 || res.status === 429) {
            error = `HTTP ${res.status}`;
          }
        } catch (cause) {
          error = cause instanceof Error ? cause.name : 'network error';
        }
        const attempts = event.attempts + 1;
        await trx
          .updateTable('simulated_psp_events')
          .set(
            error
              ? {
                  attempts,
                  last_error: error,
                  next_attempt_at: new Date(now.getTime() + 30_000 * 2 ** Math.min(attempts, 8)),
                }
              : { attempts, delivered_at: now, last_error: null },
          )
          .where('id', '=', event.id)
          .execute();
        return error ? 'failed' : 'delivered';
      });
      if (!done) break;
      if (done === 'delivered') delivered += 1;
      else failed += 1;
    }
    return { delivered, failed };
  }
}
