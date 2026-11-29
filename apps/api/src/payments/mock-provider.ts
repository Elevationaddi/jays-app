import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { MockPaymentOutcome } from '@jays/domain';
import type { Clock } from '../common/clock.js';
import {
  type PaymentIntent,
  type PaymentProvider,
  type PayoutAccountStatus,
  type ProviderEvent,
  type ProviderRecord,
  ProviderUnavailableError,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TOLERANCE_SECONDS,
} from './provider.js';

export interface WebhookDelivery {
  body: string;
  headers: Record<string, string>;
}

/** Where the simulated provider sends its signed webhooks (in-memory store only). */
export type WebhookSink = (delivery: WebhookDelivery) => void;

interface MockIntent {
  intentId: string;
  clientSecret: string;
  amountFils: number;
  currency: string;
  status: 'requires_payment' | 'succeeded' | 'failed';
  updatedAt: Date;
}

export class MockIntentError extends Error {
  constructor(readonly code: 'NOT_FOUND' | 'ALREADY_CONFIRMED') {
    super(code);
  }
}

export function signWebhook(secret: string, body: string, now: Date): string {
  const t = Math.floor(now.getTime() / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

/** Verifies `t=<unix>,v1=<hex>` over `${t}.${body}` with a time tolerance. */
export function verifySignature(
  secret: string,
  body: Buffer,
  header: string | undefined,
  now: Date,
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts['t']);
  const v1 = parts['v1'];
  if (!Number.isSafeInteger(t) || typeof v1 !== 'string' || !/^[0-9a-f]{64}$/.test(v1)) {
    return false;
  }
  if (Math.abs(now.getTime() / 1000 - t) > WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(`${t}.`), body]))
    .digest();
  return timingSafeEqual(expected, Buffer.from(v1, 'hex'));
}

/**
 * Where the simulated provider keeps its own books (ADR-0041). `MemorySimulatedStore` for unit and
 * integration tests (and one-process local runs); `PostgresSimulatedStore` wherever more than one
 * API instance can serve requests (Vercel), so an intent created by one instance can be paid
 * through another.
 */
export interface SimulatedStore {
  findIntentByKey(key: string): Promise<MockIntent | null>;
  findIntent(intentId: string): Promise<MockIntent | null>;
  insertIntent(intent: MockIntent, key: string): Promise<MockIntent>;
  /** Moves an unpaid intent to a final status atomically; false when it was already final. */
  settleIntent(intentId: string, status: 'succeeded' | 'failed', at: Date): Promise<boolean>;
  findRecordByKey(kind: 'refund' | 'payout', key: string): Promise<string | null>;
  /**
   * Records a refund if the intent's refunds stay within its captured amount, atomically. Returns
   * the existing refund id when the key was used before, or null when the refund is refused.
   */
  insertRefund(record: ProviderRecord, key: string, capturedFils: number): Promise<string | null>;
  insertPayout(record: ProviderRecord, key: string): Promise<string>;
  accountFor(key: string, proposedId: string): Promise<string>;
  listRecords(from: Date, to: Date): Promise<ProviderRecord[]>;
  tamperAmount(ref: string, amountFils: number): Promise<void>;
  /** Hands a signed event over for delivery. */
  enqueue(id: string, delivery: WebhookDelivery): Promise<void>;
  /** Stores that queue events deliver them here (the cron route calls it every minute). */
  deliverPending?(limit?: number): Promise<{ delivered: number; failed: number }>;
}

export class MemorySimulatedStore implements SimulatedStore {
  private readonly intents = new Map<string, MockIntent>();
  private readonly intentKeys = new Map<string, string>();
  private readonly recordKeys = new Map<string, string>();
  private readonly accountKeys = new Map<string, string>();
  private readonly records = new Map<string, ProviderRecord>();

  constructor(private readonly sink: WebhookSink) {}

  async findIntentByKey(key: string) {
    const id = this.intentKeys.get(key);
    return id ? (this.intents.get(id) ?? null) : null;
  }

  async findIntent(intentId: string) {
    return this.intents.get(intentId) ?? null;
  }

  async insertIntent(intent: MockIntent, key: string) {
    this.intents.set(intent.intentId, intent);
    this.intentKeys.set(key, intent.intentId);
    return intent;
  }

  async settleIntent(intentId: string, status: 'succeeded' | 'failed', at: Date) {
    const intent = this.intents.get(intentId);
    if (!intent || intent.status !== 'requires_payment') return false;
    intent.status = status;
    intent.updatedAt = at;
    return true;
  }

  async findRecordByKey(kind: 'refund' | 'payout', key: string) {
    return this.recordKeys.get(`${kind}:${key}`) ?? null;
  }

  async insertRefund(record: ProviderRecord, key: string, capturedFils: number) {
    const done = this.recordKeys.get(`refund:${key}`);
    if (done) return done;
    const refunded = [...this.records.values()]
      .filter((r) => r.kind === 'refund' && r.intentId === record.intentId)
      .reduce((total, r) => total + r.amountFils, 0);
    if (refunded + record.amountFils > capturedFils) return null;
    this.recordKeys.set(`refund:${key}`, record.ref);
    this.records.set(record.ref, record);
    return record.ref;
  }

  async insertPayout(record: ProviderRecord, key: string) {
    const done = this.recordKeys.get(`payout:${key}`);
    if (done) return done;
    this.recordKeys.set(`payout:${key}`, record.ref);
    this.records.set(record.ref, record);
    return record.ref;
  }

  async accountFor(key: string, proposedId: string) {
    const existing = this.accountKeys.get(key);
    if (existing) return existing;
    this.accountKeys.set(key, proposedId);
    return proposedId;
  }

  async listRecords(from: Date, to: Date) {
    const inWindow = (d: Date) => d >= from && d < to;
    const payments: ProviderRecord[] = [...this.intents.values()]
      .filter((i) => i.status !== 'requires_payment' && inWindow(i.updatedAt))
      .map((i) => ({
        kind: 'payment',
        ref: i.intentId,
        intentId: i.intentId,
        amountFils: i.amountFils,
        currency: i.currency,
        status: i.status === 'succeeded' ? 'succeeded' : 'failed',
        at: i.updatedAt,
      }));
    return [...payments, ...[...this.records.values()].filter((r) => inWindow(r.at))];
  }

  async tamperAmount(ref: string, amountFils: number) {
    const intent = this.intents.get(ref);
    if (intent) intent.amountFils = amountFils;
    const record = this.records.get(ref);
    if (record) record.amountFils = amountFils;
  }

  async enqueue(_id: string, delivery: WebhookDelivery) {
    this.sink(delivery);
  }
}

/**
 * Simulated payment system (ADR-0041, formerly "mock PSP"). It behaves like a real provider where
 * it matters: intents are idempotent, the customer "pays" on a separate hosted step (`confirm`)
 * where the tester picks the outcome, and the outcome arrives later as a signed webhook, never as
 * a return value. **No card details are collected and no money moves.** Outcomes for testing
 * (ADR-0006): success, fail (declined), timeout (no webhook at all) and duplicate (the same event
 * delivered twice). Production refuses this provider, so real payments stay off.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const;
  readonly signatureHeader = WEBHOOK_SIGNATURE_HEADER;
  readonly requiresPayoutAccount = false;
  private readonly store: SimulatedStore;
  /** Test seams: make the provider unreachable, make refunds or payouts fail, lose webhooks. */
  unavailable = false;
  failRefunds = false;
  failPayouts = false;
  /** When true, events are recorded by the provider but never delivered (T15). */
  dropWebhooks = false;

  constructor(
    private readonly secret: string,
    sinkOrStore: WebhookSink | SimulatedStore,
    private readonly clock: Clock,
  ) {
    this.store =
      typeof sinkOrStore === 'function' ? new MemorySimulatedStore(sinkOrStore) : sinkOrStore;
  }

  async createIntent(input: {
    amountFils: number;
    currency: 'AED';
    idempotencyKey: string;
    metadata: Record<string, string>;
  }): Promise<PaymentIntent> {
    if (this.unavailable) throw new ProviderUnavailableError();
    const existing = await this.store.findIntentByKey(input.idempotencyKey);
    if (existing) return { intentId: existing.intentId, clientSecret: existing.clientSecret };
    const intent = await this.store.insertIntent(
      {
        intentId: `pi_mock_${randomUUID().replaceAll('-', '')}`,
        clientSecret: `pi_secret_${randomBytes(24).toString('base64url')}`,
        amountFils: input.amountFils,
        currency: input.currency,
        status: 'requires_payment',
        updatedAt: this.clock.now(),
      },
      input.idempotencyKey,
    );
    return { intentId: intent.intentId, clientSecret: intent.clientSecret };
  }

  /** The hosted payment step. Returns how many webhooks were queued. */
  async confirm(intentId: string, clientSecret: string, outcome: MockPaymentOutcome) {
    const intent = await this.store.findIntent(intentId);
    if (
      !intent ||
      intent.clientSecret.length !== clientSecret.length ||
      !timingSafeEqual(Buffer.from(intent.clientSecret), Buffer.from(clientSecret))
    ) {
      throw new MockIntentError('NOT_FOUND');
    }
    if (intent.status !== 'requires_payment') throw new MockIntentError('ALREADY_CONFIRMED');
    if (outcome === 'timeout') return 0; // The customer never finishes; no callback.
    const status = outcome === 'fail' ? 'failed' : 'succeeded';
    if (!(await this.store.settleIntent(intentId, status, this.clock.now()))) {
      throw new MockIntentError('ALREADY_CONFIRMED');
    }
    if (outcome === 'fail') {
      await this.emit('payment_intent.payment_failed', intent, { failureCode: 'card_declined' });
      return 1;
    }
    const delivery = await this.emit('payment_intent.succeeded', intent);
    if (outcome === 'duplicate') {
      if (!this.dropWebhooks) {
        await this.store.enqueue(`evt_mock_${randomUUID().replaceAll('-', '')}`, delivery);
      }
      return 2;
    }
    return 1;
  }

  async refund(input: {
    intentId: string;
    amountFils: number;
    idempotencyKey: string;
    reference: string;
  }): Promise<{ refundId: string }> {
    if (this.unavailable) throw new ProviderUnavailableError();
    const done = await this.store.findRecordByKey('refund', input.idempotencyKey);
    if (done) return { refundId: done };
    const intent = await this.store.findIntent(input.intentId);
    if (!intent || intent.status !== 'succeeded' || input.amountFils > intent.amountFils) {
      throw new Error('refund refused by provider');
    }
    if (this.failRefunds) throw new Error('refund refused by provider');
    const refundId = await this.store.insertRefund(
      {
        kind: 'refund',
        ref: `re_mock_${randomUUID().replaceAll('-', '')}`,
        intentId: intent.intentId,
        amountFils: input.amountFils,
        currency: intent.currency,
        status: 'succeeded',
        at: this.clock.now(),
      },
      input.idempotencyKey,
      intent.amountFils,
    );
    if (!refundId) throw new Error('refund refused by provider: exceeds captured amount');
    await this.emit('refund.succeeded', intent, {
      refundId,
      amountFils: input.amountFils,
      reference: input.reference,
    });
    return { refundId };
  }

  async createPayout(input: {
    reference: string;
    businessId: string;
    destinationAccount: string | null;
    amountFils: number;
    currency: 'AED';
    idempotencyKey: string;
  }): Promise<{ payoutId: string }> {
    if (this.unavailable) throw new ProviderUnavailableError();
    const done = await this.store.findRecordByKey('payout', input.idempotencyKey);
    if (done) return { payoutId: done };
    const failed = this.failPayouts;
    const payoutId = await this.store.insertPayout(
      {
        kind: 'payout',
        ref: `po_mock_${randomUUID().replaceAll('-', '')}`,
        intentId: null,
        amountFils: input.amountFils,
        currency: input.currency,
        status: failed ? 'failed' : 'paid',
        at: this.clock.now(),
      },
      input.idempotencyKey,
    );
    await this.emitRaw(failed ? 'payout.failed' : 'payout.paid', {
      payoutId,
      reference: input.reference,
      amountFils: input.amountFils,
      currency: input.currency,
      ...(failed ? { failureCode: 'account_closed' } : {}),
    });
    return { payoutId };
  }

  /**
   * Simulated onboarding: the account is ready at once, and the onboarding link goes straight back
   * to the business portal. No identity or bank details are collected.
   */
  async createPayoutAccount(input: {
    businessId: string;
    idempotencyKey: string;
  }): Promise<PayoutAccountStatus> {
    if (this.unavailable) throw new ProviderUnavailableError();
    const accountId = await this.store.accountFor(
      input.idempotencyKey,
      `acct_mock_${randomBytes(8).toString('hex')}`,
    );
    return { accountId, detailsSubmitted: true, payoutsEnabled: true };
  }

  async createOnboardingLink(input: {
    accountId: string;
    returnUrl: string;
    refreshUrl: string;
  }): Promise<{ url: string }> {
    if (this.unavailable) throw new ProviderUnavailableError();
    return { url: input.returnUrl };
  }

  async getPayoutAccount(accountId: string): Promise<PayoutAccountStatus> {
    if (this.unavailable) throw new ProviderUnavailableError();
    return { accountId, detailsSubmitted: true, payoutsEnabled: true };
  }

  async listRecords(input: { from: Date; to: Date }): Promise<ProviderRecord[]> {
    if (this.unavailable) throw new ProviderUnavailableError();
    return this.store.listRecords(input.from, input.to);
  }

  /** Delivers queued webhook events, when the store queues them (PostgreSQL store). */
  async deliverPending(limit?: number): Promise<{ delivered: number; failed: number }> {
    return this.store.deliverPending
      ? this.store.deliverPending(limit)
      : { delivered: 0, failed: 0 };
  }

  /** Test seam: make the provider's books disagree with ours (T15). */
  async tamperAmount(ref: string, amountFils: number) {
    await this.store.tamperAmount(ref, amountFils);
  }

  verifyWebhook(rawBody: Buffer, signature: string | undefined, now: Date): ProviderEvent | null {
    if (!verifySignature(this.secret, rawBody, signature, now)) return null;
    try {
      const parsed = JSON.parse(rawBody.toString('utf8')) as {
        id?: unknown;
        type?: unknown;
        data?: Record<string, unknown>;
      };
      const data = parsed.data ?? {};
      if (
        typeof parsed.id !== 'string' ||
        typeof parsed.type !== 'string' ||
        (typeof data['intentId'] !== 'string' && typeof data['payoutId'] !== 'string') ||
        typeof data['amountFils'] !== 'number' ||
        typeof data['currency'] !== 'string'
      ) {
        return null;
      }
      return {
        id: parsed.id,
        type: parsed.type,
        intentId: typeof data['intentId'] === 'string' ? data['intentId'] : '',
        amountFils: data['amountFils'],
        currency: data['currency'],
        refundId: typeof data['refundId'] === 'string' ? data['refundId'] : null,
        payoutId: typeof data['payoutId'] === 'string' ? data['payoutId'] : null,
        reference: typeof data['reference'] === 'string' ? data['reference'] : null,
        failureCode: typeof data['failureCode'] === 'string' ? data['failureCode'] : null,
      };
    } catch {
      return null;
    }
  }

  private emit(
    type: string,
    intent: MockIntent,
    extra: {
      failureCode?: string;
      refundId?: string;
      amountFils?: number;
      reference?: string;
    } = {},
  ): Promise<WebhookDelivery> {
    return this.emitRaw(type, {
      intentId: intent.intentId,
      amountFils: extra.amountFils ?? intent.amountFils,
      currency: intent.currency,
      ...(extra.failureCode ? { failureCode: extra.failureCode } : {}),
      ...(extra.refundId ? { refundId: extra.refundId } : {}),
      ...(extra.reference ? { reference: extra.reference } : {}),
    });
  }

  private async emitRaw(type: string, data: Record<string, unknown>): Promise<WebhookDelivery> {
    const id = `evt_mock_${randomUUID().replaceAll('-', '')}`;
    const body = JSON.stringify({
      id,
      type,
      created: Math.floor(this.clock.now().getTime() / 1000),
      data,
    });
    const delivery = {
      body,
      headers: {
        'content-type': 'application/json',
        [WEBHOOK_SIGNATURE_HEADER]: signWebhook(this.secret, body, this.clock.now()),
      },
    };
    if (!this.dropWebhooks) await this.store.enqueue(id, delivery);
    return delivery;
  }
}

/**
 * Default sink for local development: POSTs each webhook to this API's own webhook endpoint
 * shortly afterwards, retrying a few times like a real provider would.
 */
export function httpWebhookSink(
  url: string,
  onError: (error: unknown) => void,
  fetchImpl: typeof fetch = fetch,
): WebhookSink {
  return (delivery) => {
    const attempt = (n: number) => {
      setTimeout(
        () => {
          fetchImpl(url, { method: 'POST', headers: delivery.headers, body: delivery.body })
            .then((res) => {
              if (!res.ok && res.status >= 500 && n < 4) attempt(n + 1);
            })
            .catch((error: unknown) => {
              if (n < 4) attempt(n + 1);
              else onError(error);
            });
        },
        250 * 2 ** n,
      ).unref();
    };
    attempt(0);
  };
}
