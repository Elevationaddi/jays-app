import { postings } from '@jays/domain';
import { sql } from 'kysely';
import { post } from '../finance/ledger.js';
import type { ProviderEvent } from '../payments/provider.js';
import {
  failInvoicePayment,
  recordEvent,
  releaseDeferred,
  settleInvoice,
  type Trx,
} from './subscription-lifecycle.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Applies a verified payment webhook to a JOIE invoice, inside the webhook's transaction (the
 * event id is recorded once in the same transaction, so a replay is a no-op). Returns null when
 * the intent is not a billing invoice, so the caller tries orders and bookings.
 */
export async function applyBillingPayment(
  trx: Trx,
  provider: string,
  event: ProviderEvent,
  now: Date,
): Promise<{ result: string } | null> {
  const inv = await trx
    .selectFrom('billing_invoices')
    .select(['id', 'status', 'total_fils', 'currency'])
    .where('provider', '=', provider)
    .where('provider_intent_id', '=', event.intentId)
    .executeTakeFirst();
  if (!inv) return null;
  if (event.type === 'payment_intent.payment_failed') {
    return { result: `billing_${await failInvoicePayment(trx, inv.id, now)}` };
  }
  if (event.amountFils !== inv.total_fils || event.currency !== inv.currency.trim()) {
    return { result: 'billing_amount_mismatch' };
  }
  const out = await settleInvoice(trx, inv.id, 'simulated', { type: 'provider', id: null }, now);
  return { result: `billing_${out}` };
}

type RefundRow = {
  id: string;
  invoice_id: string;
  business_id: string;
  status: string;
  net_fils: number;
  vat_fils: number;
  amount_fils: number;
  method: 'simulated' | 'bank_transfer';
};

async function findRefund(trx: Trx, event: ProviderEvent) {
  const cols = [
    'id',
    'invoice_id',
    'business_id',
    'status',
    'net_fils',
    'vat_fils',
    'amount_fils',
    'method',
    'provider_ref',
  ] as const;
  const byRef = event.refundId
    ? await trx
        .selectFrom('billing_refunds')
        .select(cols)
        .where('provider_ref', '=', event.refundId)
        .forUpdate()
        .executeTakeFirst()
    : undefined;
  if (byRef) return byRef;
  if (!event.reference || !UUID.test(event.reference)) return undefined;
  const byId = await trx
    .selectFrom('billing_refunds')
    .select(cols)
    .where('id', '=', event.reference)
    .forUpdate()
    .executeTakeFirst();
  if (byId && !byId.provider_ref && event.refundId) {
    await trx
      .updateTable('billing_refunds')
      .set({ provider_ref: event.refundId })
      .where('id', '=', byId.id)
      .execute();
  }
  return byId;
}

/** A provider refund webhook for a subscription refund; null when it is not one. */
export async function applyBillingRefund(
  trx: Trx,
  event: ProviderEvent,
  now: Date,
): Promise<{ result: string } | null> {
  const refund = await findRefund(trx, event);
  if (!refund) return null;
  const ok = event.type === 'refund.succeeded';
  return { result: `billing_refund_${await settleBillingRefund(trx, refund, ok, null, now)}` };
}

/**
 * Settles a subscription refund. On success the ledger gives the money back out of deferred
 * revenue first, then earned revenue, and what is left of the prepayment is earned at once (the
 * subscription has ended). On failure the invoice's refunded amount is restored.
 */
export async function settleBillingRefund(
  trx: Trx,
  refund: RefundRow,
  ok: boolean,
  adminId: string | null,
  now: Date,
  bankReference?: string,
) {
  if (refund.status !== 'pending') return 'already_settled';
  await trx
    .updateTable('billing_refunds')
    .set({
      status: ok ? 'succeeded' : 'failed',
      settled_at: now,
      settled_by: adminId,
      ...(bankReference ? { bank_reference: bankReference } : {}),
    })
    .where('id', '=', refund.id)
    .execute();
  const inv = await trx
    .selectFrom('billing_invoices')
    .selectAll()
    .where('id', '=', refund.invoice_id)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (!ok) {
    await trx
      .updateTable('billing_invoices')
      .set({ refunded_fils: sql`greatest(refunded_fils - ${refund.amount_fils}, 0)` })
      .where('id', '=', inv.id)
      .execute();
    return 'failed';
  }
  const deferredLeft = inv.billing_interval === 'year' ? inv.net_fils - inv.released_fils : 0;
  const fromDeferred = Math.min(refund.net_fils, deferredLeft);
  await post(
    trx,
    {
      kind: 'subscription_refund',
      sourceType: 'billing_refund',
      sourceId: refund.id,
      businessId: refund.business_id,
      occurredAt: now,
      memo: inv.number,
    },
    postings.subscriptionRefund({
      via: refund.method === 'simulated' ? 'psp' : 'bank',
      fromDeferredFils: fromDeferred,
      fromRevenueFils: refund.net_fils - fromDeferred,
      vatFils: refund.vat_fils,
    }),
  );
  if (fromDeferred > 0) {
    await trx
      .updateTable('billing_invoices')
      .set({ released_fils: inv.released_fils + fromDeferred })
      .where('id', '=', inv.id)
      .execute();
  }
  await releaseDeferred(trx, inv.id, now, true);
  await recordEvent(
    trx,
    { id: inv.subscription_id, business_id: inv.business_id },
    'refunded',
    {
      at: now,
      actor: adminId ? { type: 'admin', id: adminId } : { type: 'provider', id: null },
      invoiceId: inv.id,
      reason: `Refund of ${refund.amount_fils} fils`,
    },
  );
  return 'succeeded';
}
