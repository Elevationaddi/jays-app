'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../../lib/api';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const BACK = '/admin/monetization/service-fees';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLANS = ['plan.retail', 'plan.services', 'plan.complete'] as const;
const EMIRATES = ['AUH', 'DXB', 'SHJ', 'AJM', 'UAQ', 'RAK', 'FUJ'] as const;

function fail(error: unknown, query = ''): never {
  const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
  redirect(`${BACK}?error=${encodeURIComponent(code)}${query}`);
}

/** datetime-local in UAE time to an ISO instant; empty means now. */
function instantOf(value: string): string | undefined | null {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  return new Date(`${value}:00+04:00`).toISOString();
}

/** A percentage with up to two decimals to basis points (12.5 -> 1250). */
function bpsOf(value: string): number | null {
  const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** A new fee rule version (ADR-0049, M-06). History is never edited. */
export async function createRule(f: FormData) {
  const mode = str(f, 'mode');
  const plan = str(f, 'planKey');
  const business = str(f, 'businessId');
  const category = str(f, 'categoryId');
  const emirate = str(f, 'emirate');
  const feeBps = bpsOf(str(f, 'rate'));
  const effectiveAt = instantOf(str(f, 'effectiveAt'));
  const reason = str(f, 'reason');
  if (
    (mode !== 'shop' && mode !== 'services') ||
    (plan && !(PLANS as readonly string[]).includes(plan)) ||
    (business && !UUID.test(business)) ||
    (category && !UUID.test(category)) ||
    (emirate && !(EMIRATES as readonly string[]).includes(emirate)) ||
    feeBps === null ||
    effectiveAt === null ||
    reason.length < 3
  ) {
    redirect(`${BACK}?error=VALIDATION_FAILED`);
  }
  try {
    await (
      await serverApi()
    ).adminCreateServiceFeeRule({
      mode,
      planKey: plan || null,
      businessId: business || null,
      categoryId: category || null,
      emirate: (emirate || null) as (typeof EMIRATES)[number] | null,
      feeBps,
      reason,
      ...(effectiveAt ? { effectiveAt } : {}),
    });
  } catch (error) {
    fail(error);
  }
  redirect(`${BACK}?saved=1`);
}

/** Moves one business between legacy commission and the subscription model (staging only). */
export async function setPricingModel(f: FormData) {
  const businessId = str(f, 'businessId');
  const model = str(f, 'model');
  const plan = str(f, 'planKey');
  const reason = str(f, 'reason');
  if (
    !UUID.test(businessId) ||
    (model !== 'legacy_commission' && model !== 'subscription') ||
    (model === 'subscription' && !(PLANS as readonly string[]).includes(plan)) ||
    reason.length < 3
  ) {
    redirect(`${BACK}?error=VALIDATION_FAILED`);
  }
  try {
    await (
      await serverApi()
    ).adminSetBusinessPricingModel(businessId, {
      model,
      planKey: model === 'subscription' ? plan : null,
      reason,
    });
  } catch (error) {
    fail(error, `&business=${businessId}`);
  }
  redirect(`${BACK}?saved=1&business=${businessId}`);
}
