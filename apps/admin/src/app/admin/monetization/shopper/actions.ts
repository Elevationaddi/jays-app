'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../../lib/api';

const PATH = '/admin/monetization/shopper';
const UUID = /^[0-9a-f-]{36}$/i;
const DECISIONS = ['approve', 'reject', 'suspend'] as const;

/** Approve, reject or suspend a shopper or florist application. Audited by the API. */
export async function decide(f: FormData) {
  const kind = String(f.get('kind') ?? '');
  const businessId = String(f.get('businessId') ?? '');
  const decision = String(f.get('decision') ?? '') as (typeof DECISIONS)[number];
  const reason = String(f.get('reason') ?? '').trim();
  if (
    (kind !== 'profiles' && kind !== 'gift-partners') ||
    !UUID.test(businessId) ||
    !DECISIONS.includes(decision) ||
    reason.length < 3
  ) {
    redirect(`${PATH}?error=VALIDATION_FAILED`);
  }
  try {
    await (await serverApi()).adminShopperDecision(kind, businessId, { decision, reason });
  } catch (error) {
    const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
    redirect(`${PATH}?error=${encodeURIComponent(code)}`);
  }
  redirect(`${PATH}?done=1`);
}
