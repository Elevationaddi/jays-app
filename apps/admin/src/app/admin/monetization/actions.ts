'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../lib/api';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const KEY = /^[a-z][a-z0-9_]*\.[a-z0-9_.]+$/;
const INTERVALS = ['month', 'year', 'week', 'campaign', 'one_time'] as const;
const UNITS = ['business', 'seat', 'branch', 'area', 'city'] as const;
const STATUSES = ['live', 'coming_soon', 'disabled'] as const;

function fail(error: unknown): never {
  const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
  redirect(`/admin/monetization?error=${encodeURIComponent(code)}`);
}

/** datetime-local in UAE time to an ISO instant; empty means now. */
function instantOf(value: string): string | undefined | null {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  return new Date(`${value}:00+04:00`).toISOString();
}

/** AED with up to two decimals to whole fils, without floating-point rounding. */
function filsOf(value: string): number | null {
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** A new price version from now or later (ADR-0049). History is never edited. */
export async function schedulePrice(f: FormData) {
  const productKey = str(f, 'productKey');
  const interval = str(f, 'interval') as (typeof INTERVALS)[number];
  const unit = str(f, 'unit') as (typeof UNITS)[number];
  const amountFils = filsOf(str(f, 'amount'));
  const effectiveAt = instantOf(str(f, 'effectiveAt'));
  const reason = str(f, 'reason');
  if (
    !KEY.test(productKey) ||
    !INTERVALS.includes(interval) ||
    !UNITS.includes(unit) ||
    amountFils === null ||
    effectiveAt === null ||
    reason.length < 3
  ) {
    redirect('/admin/monetization?error=VALIDATION_FAILED');
  }
  try {
    await (
      await serverApi()
    ).adminScheduleBillingPrice({
      productKey,
      interval,
      unit,
      amountFils,
      fromPrice: f.get('fromPrice') === 'on',
      reason,
      ...(effectiveAt ? { effectiveAt } : {}),
    });
  } catch (error) {
    fail(error);
  }
  redirect('/admin/monetization?saved=1');
}

export async function setStatus(f: FormData) {
  const target = str(f, 'target');
  const key = str(f, 'key');
  const status = str(f, 'status') as (typeof STATUSES)[number];
  const reason = str(f, 'reason');
  if (
    (target !== 'product' && target !== 'feature') ||
    !KEY.test(key) ||
    !STATUSES.includes(status) ||
    reason.length < 3
  ) {
    redirect('/admin/monetization?error=VALIDATION_FAILED');
  }
  try {
    const api = await serverApi();
    if (target === 'product') await api.adminSetBillingProductStatus(key, { status, reason });
    else await api.adminSetBillingFeatureStatus(key, { status, reason });
  } catch (error) {
    fail(error);
  }
  redirect('/admin/monetization?saved=1');
}

/** Approves or rejects the words of a Custom Homepage Banner (promotions.manage). */
export async function reviewAdBanner(f: FormData) {
  const bookingId = str(f, 'bookingId');
  const decision = str(f, 'decision');
  const reason = str(f, 'reason');
  if (
    !/^[0-9a-f-]{36}$/i.test(bookingId) ||
    (decision !== 'approve' && decision !== 'reject') ||
    reason.length < 3
  ) {
    redirect('/admin/monetization/ads?error=VALIDATION_FAILED');
  }
  try {
    await (await serverApi()).adminReviewAdBanner(bookingId, { decision, reason });
  } catch (error) {
    const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
    redirect(`/admin/monetization/ads?error=${encodeURIComponent(code)}`);
  }
  redirect(`/admin/monetization/ads?done=${decision === 'approve' ? 'approved' : 'rejected'}`);
}
