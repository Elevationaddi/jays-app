'use server';

import { ApiClientError } from '@jays/api-client';
import { ADMIN_ALERT_TYPES, PLATFORM_ROLES } from '@jays/domain';
import { redirect } from 'next/navigation';
import { serverApi } from '../../lib/api';

/** Server actions for customers, campaigns and promotion moderation (ADR-0042). */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

function fail(path: string, error: unknown): never {
  const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
  redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(code)}`);
}
function id(f: FormData, k: string, fallback: string) {
  const v = str(f, k);
  if (!UUID.test(v)) redirect(fallback);
  return v;
}
/** A datetime-local value read as UAE time (UTC+4, no daylight saving). */
function uaeInstant(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return '';
  return new Date(`${value}:00+04:00`).toISOString();
}

export async function restrictCustomer(f: FormData) {
  const userId = id(f, 'userId', '/admin/customers');
  const path = `/admin/customers/${userId}`;
  try {
    await (
      await serverApi()
    ).adminRestrictCustomer(userId, {
      restricted: str(f, 'restricted') === 'true',
      reason: str(f, 'reason'),
    });
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=1`);
}

/** Turns off a person's two-step sign-in after their identity was checked (ADR-0046). */
export async function resetCustomerTwoFactor(f: FormData) {
  const userId = id(f, 'userId', '/admin/customers');
  const path = `/admin/customers/${userId}`;
  try {
    await (await serverApi()).adminResetTwoFactor(userId, str(f, 'reason'));
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=1`);
}

/** The result a client form shows once: never put in a URL, cookie or log. */
export type OnceState =
  | { status: 'idle' }
  | { status: 'error'; code: string }
  | { status: 'done'; value: string | null; expiresAt?: string };

/** Admin-assisted verification (NOTIFY_PROVIDER=none): the code is shown once on screen. */
export async function issueAssistedCode(_prev: OnceState, f: FormData): Promise<OnceState> {
  const userId = str(f, 'userId');
  if (!UUID.test(userId)) return { status: 'error', code: 'VALIDATION_FAILED' };
  const purpose = str(f, 'purpose') === 'password_reset' ? 'password_reset' : 'verify_contact';
  try {
    const r = await (
      await serverApi()
    ).adminAssistedCode(userId, { purpose, reason: str(f, 'reason') });
    return { status: 'done', value: r.code, expiresAt: r.expiresAt };
  } catch (error) {
    return { status: 'error', code: error instanceof ApiClientError ? error.code : 'INTERNAL' };
  }
}

/** Invites an admin; without an email provider the one-time invite link is shown once instead. */
export async function inviteAdminOnce(_prev: OnceState, f: FormData): Promise<OnceState> {
  const roles = f
    .getAll('roles')
    .map(String)
    .filter((r) => (PLATFORM_ROLES as readonly string[]).includes(r));
  try {
    const r = await (
      await serverApi()
    ).inviteAdmin({
      email: str(f, 'email'),
      displayName: str(f, 'displayName'),
      roles: roles as never,
      reason: str(f, 'reason'),
    });
    return { status: 'done', value: r.inviteLink ?? null };
  } catch (error) {
    return { status: 'error', code: error instanceof ApiClientError ? error.code : 'INTERNAL' };
  }
}

function campaignBody(f: FormData) {
  const mode = str(f, 'mode');
  return {
    title: { en: str(f, 'titleEn'), ar: str(f, 'titleAr') },
    subtitle: { en: str(f, 'subtitleEn'), ar: str(f, 'subtitleAr') },
    mode: (['shop', 'services', 'both'].includes(mode) ? mode : 'both') as
      'shop' | 'services' | 'both',
    emirateCodes: f.getAll('emirates').map(String) as never,
    startsAt: uaeInstant(str(f, 'startsAt')),
    endsAt: uaeInstant(str(f, 'endsAt')),
  };
}

export async function createCampaign(f: FormData) {
  try {
    await (await serverApi()).adminCreateCampaign(campaignBody(f));
  } catch (error) {
    fail('/admin/campaigns', error);
  }
  redirect('/admin/campaigns?saved=1');
}

export async function updateCampaign(f: FormData) {
  const campaignId = id(f, 'campaignId', '/admin/campaigns');
  try {
    await (await serverApi()).adminUpdateCampaign(campaignId, campaignBody(f));
  } catch (error) {
    fail('/admin/campaigns', error);
  }
  redirect('/admin/campaigns?saved=1');
}

export async function setCampaignStatus(f: FormData) {
  const campaignId = id(f, 'campaignId', '/admin/campaigns');
  const status = str(f, 'status');
  if (!['draft', 'active', 'paused', 'ended'].includes(status)) redirect('/admin/campaigns');
  try {
    await (
      await serverApi()
    ).adminCampaignStatus(campaignId, {
      status: status as 'draft' | 'active' | 'paused' | 'ended',
      reason: str(f, 'reason'),
    });
  } catch (error) {
    fail('/admin/campaigns', error);
  }
  redirect('/admin/campaigns?saved=1');
}

export async function pausePromo(f: FormData) {
  const back = str(f, 'back').startsWith('/admin/promotions')
    ? str(f, 'back')
    : '/admin/promotions';
  const promoId = id(f, 'promoId', back);
  try {
    await (
      await serverApi()
    ).adminPausePromo(promoId, {
      paused: str(f, 'paused') === 'true',
      reason: str(f, 'reason'),
    });
  } catch (error) {
    fail(back, error);
  }
  redirect(`${back}${back.includes('?') ? '&' : '?'}saved=1`);
}

// Notification centre and featured items (ADR-0043) --------------------------------------------

export async function markAdminAlertsRead(f: FormData) {
  const one = str(f, 'id');
  try {
    await (await serverApi()).adminMarkAlertsRead(UUID.test(one) ? [one] : undefined);
  } catch (error) {
    fail('/admin/alerts', error);
  }
  redirect('/admin/alerts');
}

export async function saveAlertPreferences(f: FormData) {
  const shown = new Set(f.getAll('show').map(String));
  const visible = new Set(f.getAll('visible').map(String));
  const keep = new Set(f.getAll('keepMuted').map(String));
  // Muted: types this admin can see but unticked, plus earlier choices for types they cannot see.
  const muted = ADMIN_ALERT_TYPES.filter((t) => (visible.has(t) && !shown.has(t)) || keep.has(t));
  try {
    await (await serverApi()).adminSaveAlertPreferences({ muted });
  } catch (error) {
    fail('/admin/alerts', error);
  }
  redirect('/admin/alerts?saved=1');
}

export async function addFeatured(f: FormData) {
  const kind = str(f, 'kind') === 'product' ? ('product' as const) : ('business' as const);
  const choice = str(f, 'businessChoice');
  const [choiceMode, choiceId] = choice.split(':');
  const mode =
    kind === 'product' ? ('shop' as const) : choiceMode === 'services' ? 'services' : 'shop';
  const position = Number(str(f, 'position') || '0');
  const endsAt = uaeInstant(str(f, 'endsAt'));
  try {
    await (
      await serverApi()
    ).adminAddFeatured({
      kind,
      mode,
      ...(kind === 'product'
        ? { productId: id(f, 'productId', '/admin/featured') }
        : { businessId: UUID.test(choiceId ?? '') ? choiceId : '' }),
      position: Number.isInteger(position) ? position : 0,
      endsAt: endsAt || null,
    });
  } catch (error) {
    fail('/admin/featured', error);
  }
  redirect('/admin/featured?saved=1');
}

export async function removeFeatured(f: FormData) {
  const featuredId = id(f, 'featuredId', '/admin/featured');
  try {
    await (await serverApi()).adminRemoveFeatured(featuredId);
  } catch (error) {
    fail('/admin/featured', error);
  }
  redirect('/admin/featured?saved=1');
}
