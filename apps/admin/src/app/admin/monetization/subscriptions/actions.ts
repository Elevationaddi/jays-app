'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../../lib/api';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function back(id: string, query: string): never {
  redirect(`/admin/monetization/subscriptions/${id}?${query}`);
}

async function run(id: string, action: () => Promise<unknown>): Promise<never> {
  try {
    await action();
  } catch (error) {
    const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
    back(id, `error=${encodeURIComponent(code)}`);
  }
  back(id, 'saved=1');
}

/** Finance records a bank transfer received for an invoice (M-01 option B). */
export async function recordTransfer(f: FormData) {
  const id = str(f, 'subscriptionId');
  const invoiceId = str(f, 'invoiceId');
  const amount = Number(str(f, 'amount'));
  const reference = str(f, 'reference');
  const receivedOn = str(f, 'receivedOn');
  if (
    !UUID.test(id) ||
    !UUID.test(invoiceId) ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    reference.length < 3 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)
  ) {
    back(id, 'error=VALIDATION_FAILED');
  }
  await run(id, async () =>
    (await serverApi()).adminRecordBankTransfer({
      invoiceId,
      amountFils: Math.round(amount * 100),
      bankReference: reference,
      receivedOn,
    }),
  );
}

/** A second admin approves or rejects the recorded transfer. */
export async function decideTransfer(f: FormData) {
  const id = str(f, 'subscriptionId');
  const transferId = str(f, 'transferId');
  const approve = str(f, 'approve') === 'true';
  const note = str(f, 'note');
  if (!UUID.test(id) || !UUID.test(transferId)) back(id, 'error=VALIDATION_FAILED');
  await run(id, async () =>
    (await serverApi()).adminDecideBankTransfer(transferId, {
      approve,
      ...(note ? { note } : {}),
    }),
  );
}

export async function voidInvoice(f: FormData) {
  const id = str(f, 'subscriptionId');
  const invoiceId = str(f, 'invoiceId');
  const reason = str(f, 'reason');
  if (!UUID.test(id) || !UUID.test(invoiceId) || reason.length < 3) {
    back(id, 'error=VALIDATION_FAILED');
  }
  await run(id, async () => (await serverApi()).adminVoidBillingInvoice(invoiceId, { reason }));
}

export async function cancelSubscription(f: FormData) {
  const id = str(f, 'subscriptionId');
  const reason = str(f, 'reason');
  const immediately = str(f, 'immediately') === 'true';
  if (!UUID.test(id) || reason.length < 3) back(id, 'error=VALIDATION_FAILED');
  await run(id, async () =>
    (await serverApi()).adminCancelSubscription(id, { reason, immediately }),
  );
}

export async function settleRefund(f: FormData) {
  const id = str(f, 'subscriptionId');
  const refundId = str(f, 'refundId');
  const reference = str(f, 'reference');
  if (!UUID.test(id) || !UUID.test(refundId) || reference.length < 3) {
    back(id, 'error=VALIDATION_FAILED');
  }
  await run(id, async () =>
    (await serverApi()).adminSettleBillingRefund(refundId, { bankReference: reference }),
  );
}
