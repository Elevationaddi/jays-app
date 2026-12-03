'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../lib/api';
import { parseAed } from '../../../lib/workspace';

/** Server actions for promotions, clients, settings and alerts (ADR-0042). */

const UUID = /^[0-9a-f-]{36}$/i;
const text = (f: FormData, name: string) => String(f.get(name) ?? '').trim();

function uuid(f: FormData, name: string): string {
  const id = text(f, name);
  if (!UUID.test(id)) redirect('/business/gateway');
  return id;
}

function fail(path: string, error: unknown): never {
  const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
  redirect(`${path}?error=${encodeURIComponent(code)}`);
}

/** A datetime-local value ("2026-12-01T09:00") read as Abu Dhabi / Dubai time (UTC+4, no DST). */
function dubaiInstant(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return '';
  return new Date(`${value}:00+04:00`).toISOString();
}

const optionalInt = (f: FormData, name: string) => {
  const v = text(f, name);
  return /^\d{1,9}$/.test(v) ? Number(v) : null;
};

function promoBody(f: FormData) {
  const discountType =
    text(f, 'discountType') === 'fixed' ? ('fixed' as const) : ('percent' as const);
  const value =
    discountType === 'fixed'
      ? (parseAed(f.get('discountValue')) ?? 0)
      : (optionalInt(f, 'discountValue') ?? 0);
  const appliesTo = text(f, 'appliesTo');
  const campaignId = text(f, 'campaignId');
  return {
    code: text(f, 'code').toUpperCase(),
    appliesTo: (['products', 'services', 'both'].includes(appliesTo) ? appliesTo : 'both') as
      'products' | 'services' | 'both',
    discountType,
    discountValue: value,
    maxDiscountFils: text(f, 'maxDiscount') ? parseAed(f.get('maxDiscount')) : null,
    minSubtotalFils: parseAed(f.get('minSubtotal')) ?? 0,
    startsAt: dubaiInstant(text(f, 'startsAt')),
    endsAt: dubaiInstant(text(f, 'endsAt')),
    usageLimit: optionalInt(f, 'usageLimit'),
    perCustomerLimit: optionalInt(f, 'perCustomerLimit') ?? 1,
    campaignId: UUID.test(campaignId) ? campaignId : null,
    // ADR-0043: optional limits to chosen products, services or categories, or first purchase.
    eligibleProductIds: ids(f, 'eligibleProductIds'),
    eligibleServiceIds: ids(f, 'eligibleServiceIds'),
    eligibleCategoryIds: ids(f, 'eligibleCategoryIds'),
    firstPurchaseOnly: f.get('firstPurchaseOnly') === 'on',
  };
}

const ids = (f: FormData, name: string) =>
  f
    .getAll(name)
    .map((v) => String(v))
    .filter((v) => UUID.test(v));

export async function createPromo(f: FormData) {
  const id = uuid(f, 'businessId');
  const path = `/business/${id}/promotions`;
  try {
    await (await serverApi()).createBusinessPromo(id, promoBody(f));
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=created`);
}

export async function updatePromo(f: FormData) {
  const id = uuid(f, 'businessId');
  const promoId = uuid(f, 'promoId');
  const path = `/business/${id}/promotions`;
  try {
    await (await serverApi()).updateBusinessPromo(id, promoId, promoBody(f));
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=updated`);
}

export async function setPromoStatus(f: FormData) {
  const id = uuid(f, 'businessId');
  const promoId = uuid(f, 'promoId');
  const path = `/business/${id}/promotions`;
  const status = text(f, 'status');
  if (!['active', 'paused', 'ended'].includes(status)) redirect(path);
  try {
    await (
      await serverApi()
    ).setBusinessPromoStatus(id, promoId, status as 'active' | 'paused' | 'ended');
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=${status}`);
}

export async function saveClientNote(f: FormData) {
  const id = uuid(f, 'businessId');
  const userId = uuid(f, 'userId');
  const path = `/business/${id}/clients/${userId}`;
  const tags = text(f, 'tags')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .filter((t, i, all) => all.indexOf(t) === i)
    .slice(0, 10);
  try {
    await (await serverApi()).saveClientNote(id, userId, { note: text(f, 'note'), tags });
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=1`);
}

export async function saveSettings(f: FormData) {
  const id = uuid(f, 'businessId');
  const path = `/business/${id}/settings`;
  const on = (name: string) => f.get(name) === 'on';
  try {
    await (
      await serverApi()
    ).saveBusinessSettings(id, {
      notifyNewOrder: on('notifyNewOrder'),
      notifyNewBooking: on('notifyNewBooking'),
      notifyCancellation: on('notifyCancellation'),
      notifyReview: on('notifyReview'),
      lowStockThreshold: Math.min(1000, optionalInt(f, 'lowStockThreshold') ?? 5),
      supportEmail: text(f, 'supportEmail') || null,
      supportPhone: text(f, 'supportPhone') || null,
    });
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=1`);
}

export async function markAlertsRead(f: FormData) {
  const id = uuid(f, 'businessId');
  const path = `/business/${id}/notifications`;
  try {
    await (await serverApi()).markNotificationsRead();
  } catch (error) {
    fail(path, error);
  }
  redirect(path);
}

/** My account (ADR-0043): change my own password; other devices are signed out. */
export async function changeMyPassword(f: FormData) {
  const id = uuid(f, 'businessId');
  const path = `/business/${id}/account`;
  let n = 0;
  try {
    const r = await (
      await serverApi()
    ).changePassword({
      currentPassword: String(f.get('currentPassword') ?? ''),
      newPassword: String(f.get('newPassword') ?? ''),
    });
    n = r.signedOutOtherSessions;
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?changed=${n || 'yes'}`);
}

export async function signOutDevice(f: FormData) {
  const id = uuid(f, 'businessId');
  const sessionId = uuid(f, 'sessionId');
  const path = `/business/${id}/account`;
  try {
    await (await serverApi()).revokeMySession(sessionId);
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?signedOut=1`);
}

/** Two-step sign-in (ADR-0046): the page shows a new key once `setup=1` is in the address. */
export async function startTwoFactor(f: FormData) {
  const id = uuid(f, 'businessId');
  redirect(`/business/${id}/account?setup=1#two-factor`);
}

export async function enableTwoFactor(f: FormData) {
  const id = uuid(f, 'businessId');
  const path = `/business/${id}/account`;
  try {
    await (await serverApi()).enableMyTwoFactor(text(f, 'code'));
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?twoFactor=on`);
}

export async function disableTwoFactor(f: FormData) {
  const id = uuid(f, 'businessId');
  const path = `/business/${id}/account`;
  try {
    await (await serverApi()).disableMyTwoFactor(String(f.get('password') ?? ''), text(f, 'code'));
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?twoFactor=off`);
}
