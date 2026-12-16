'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../lib/api';

const UUID = /^[0-9a-f-]{36}$/i;
const PLAN_KEY = /^[a-z0-9._-]{3,60}$/;

function target(f: FormData) {
  const id = String(f.get('businessId') ?? '');
  if (!UUID.test(id)) redirect('/business/gateway');
  return { id, path: `/business/${id}/billing` };
}

function plan(f: FormData) {
  const planKey = String(f.get('planKey') ?? '');
  const interval = f.get('interval') === 'year' ? ('year' as const) : ('month' as const);
  return PLAN_KEY.test(planKey) ? { planKey, interval } : null;
}

/** Add-on units chosen with a first plan (fields named `addon:<productKey>`). */
function checkoutAddons(f: FormData) {
  const out: { productKey: string; quantity: number }[] = [];
  for (const [name, value] of f.entries()) {
    if (!name.startsWith('addon:')) continue;
    const productKey = name.slice('addon:'.length);
    const quantity = Number(value);
    if (
      /^addon\.[a-z0-9._-]{2,70}$/.test(productKey) &&
      Number.isInteger(quantity) &&
      quantity >= 1 &&
      quantity <= 100
    ) {
      out.push({ productKey, quantity });
    }
  }
  return out.slice(0, 5);
}

async function run(path: string, work: () => Promise<string>) {
  let done: string;
  try {
    done = await work();
  } catch (error) {
    const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
    redirect(`${path}?error=${encodeURIComponent(code)}`);
  }
  redirect(`${path}?done=${done}`);
}

/** Chooses a first plan. The first invoice then waits for payment on the billing page. */
export async function choosePlan(f: FormData) {
  const { id, path } = target(f);
  const input = plan(f);
  if (!input) redirect(`${path}?error=VALIDATION_FAILED`);
  await run(path, async () => {
    const addons = checkoutAddons(f);
    const result = await (
      await serverApi()
    ).subscribe(id, addons.length > 0 ? { ...input, addons } : input);
    return result.payment ? 'chosen' : 'activated';
  });
}

/** Upgrades now (pro-rated invoice) or schedules a downgrade or interval change for the period end. */
export async function changePlan(f: FormData) {
  const { id, path } = target(f);
  const input = plan(f);
  if (!input) redirect(`${path}?error=VALIDATION_FAILED`);
  await run(path, async () => {
    const result = await (await serverApi()).changePlan(id, input);
    return result.invoice ? 'upgradeInvoiced' : 'changeScheduled';
  });
}

export async function cancelPlan(f: FormData) {
  const { id, path } = target(f);
  const reason = String(f.get('reason') ?? '')
    .trim()
    .slice(0, 500);
  await run(path, async () => {
    const result = await (await serverApi()).cancelSubscription(id, reason ? { reason } : {});
    return result.refund ? 'canceledRefund' : 'canceled';
  });
}

export async function resumePlan(f: FormData) {
  const { id, path } = target(f);
  await run(path, async () => {
    await (await serverApi()).resumeSubscription(id);
    return 'resumed';
  });
}

/**
 * Pays the open invoice through the simulated payment system (staging and development only; the
 * API refuses checkout elsewhere). `outcome=fail` lets a tester see the failed-payment path.
 */
export async function payInvoice(f: FormData) {
  const { id, path } = target(f);
  const invoiceId = String(f.get('invoiceId') ?? '');
  if (!UUID.test(invoiceId)) redirect(`${path}?error=VALIDATION_FAILED`);
  const outcome = f.get('outcome') === 'fail' ? ('fail' as const) : ('success' as const);
  await run(path, async () => {
    const api = await serverApi();
    const intent = await api.payBillingInvoice(id, invoiceId);
    await api.mockConfirmPayment(intent.intentId, intent.clientSecret, outcome);
    return outcome === 'fail' ? 'paymentFailed' : 'paymentSent';
  });
}

const ADDON_KEY = /^addon\.[a-z0-9._-]{2,70}$/;

function addon(f: FormData) {
  const productKey = String(f.get('productKey') ?? '');
  const quantity = Number(f.get('quantity') ?? '1');
  return ADDON_KEY.test(productKey) &&
    Number.isInteger(quantity) &&
    quantity >= 0 &&
    quantity <= 100
    ? { productKey, quantity }
    : null;
}

/** Buys add-on units: invoiced for the rest of the month, applied once paid. */
export async function buyAddon(f: FormData) {
  const { id, path } = target(f);
  const input = addon(f);
  if (!input || input.quantity < 1) redirect(`${path}?error=VALIDATION_FAILED`);
  await run(path, async () => {
    const result = await (await serverApi()).buyAddon(id, input);
    return result.payment ? 'addonInvoiced' : 'addonAdded';
  });
}

/** Sets how many units renew at the period end (0 removes the add-on). */
export async function scheduleAddon(f: FormData) {
  const { id, path } = target(f);
  const input = addon(f);
  if (!input) redirect(`${path}?error=VALIDATION_FAILED`);
  await run(path, async () => {
    await (await serverApi()).scheduleAddon(id, input);
    return 'addonScheduled';
  });
}
