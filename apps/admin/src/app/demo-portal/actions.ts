'use server';

import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import {
  clearPortalSession,
  PortalApiError,
  portalApi,
  portalEnabled,
  portalSession,
  setPortalSession,
} from '../../lib/demo-portal';

type PortalSession = { token: string; expiresAt: string; operator: { id: string; label: string } };

function guard() {
  if (!portalEnabled()) redirect('/');
}

function fail(path: string, error: unknown, extra: Record<string, string> = {}): never {
  const code = error instanceof PortalApiError ? error.code : 'UNKNOWN';
  const message = error instanceof PortalApiError ? error.message : 'Something went wrong.';
  const query = new URLSearchParams({ error: code, message, ...extra });
  redirect(`${path}?${query.toString()}`);
}

export async function bootstrapPortal(formData: FormData) {
  guard();
  let token: string;
  try {
    ({ token } = await portalApi<{ token: string }>('/bootstrap', {
      method: 'POST',
      body: { label: String(formData.get('label') ?? '').trim() },
    }));
  } catch (error) {
    fail('/demo-portal', error);
  }
  redirect(`/demo-portal/enroll/${encodeURIComponent(token)}`);
}

export async function confirmEnrollment(formData: FormData) {
  guard();
  const token = String(formData.get('token') ?? '');
  try {
    const session = await portalApi<PortalSession>(
      `/enrollments/${encodeURIComponent(token)}/confirm`,
      { method: 'POST', body: { code: String(formData.get('code') ?? '').trim() } },
    );
    await setPortalSession(session.token, session.expiresAt);
  } catch (error) {
    fail(`/demo-portal/enroll/${encodeURIComponent(token)}`, error);
  }
  redirect('/demo-portal');
}

export async function signInPortal(formData: FormData) {
  guard();
  const label = String(formData.get('label') ?? '').trim();
  const next = String(formData.get('next') ?? '');
  try {
    const session = await portalApi<PortalSession>('/sign-in', {
      method: 'POST',
      body: { label, code: String(formData.get('code') ?? '').trim() },
    });
    await setPortalSession(session.token, session.expiresAt);
  } catch (error) {
    fail('/demo-portal', error, { label });
  }
  redirect(/^[a-z_]+$/.test(next) ? `/demo-portal/go/${next}` : '/demo-portal');
}

export async function signOutPortal() {
  guard();
  const session = await portalSession();
  if (session) await portalApi('/sign-out', { method: 'POST', session }).catch(() => undefined);
  await clearPortalSession();
  redirect('/demo-portal');
}

export async function addOperator(formData: FormData) {
  guard();
  let token: string;
  try {
    ({ token } = await portalApi<{ token: string }>('/operators', {
      method: 'POST',
      body: { label: String(formData.get('label') ?? '').trim() },
      session: await portalSession(),
    }));
  } catch (error) {
    fail('/demo-portal', error);
  }
  redirect(`/demo-portal?invite=${encodeURIComponent(token)}#operators`);
}

export async function revokeOperator(formData: FormData) {
  guard();
  try {
    await portalApi(`/operators/${encodeURIComponent(String(formData.get('id') ?? ''))}`, {
      method: 'DELETE',
      session: await portalSession(),
    });
  } catch (error) {
    if (error instanceof PortalApiError && error.status === 401) {
      // Removing your own access ends your sign-in.
      await clearPortalSession();
      redirect('/demo-portal');
    }
    fail('/demo-portal', error);
  }
  redirect('/demo-portal#operators');
}

export type MfaTestState =
  | { ok: true; email: string; password: string; secret: string; qr: string }
  | { ok: false; message: string }
  | null;

export async function issueAdminMfaTest(_prev: MfaTestState): Promise<MfaTestState> {
  guard();
  try {
    const res = await portalApi<{
      email: string;
      password: string;
      secret: string;
      otpauthUri: string;
    }>('/admin-mfa-test', { method: 'POST', session: await portalSession() });
    const qr = await QRCode.toString(res.otpauthUri, { type: 'svg', margin: 1, width: 180 });
    return { ok: true, email: res.email, password: res.password, secret: res.secret, qr };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Failed.' };
  }
}

export type ResetState =
  | {
      status: 'succeeded' | 'failed';
      durationMs: number;
      summary: Record<string, number>;
      detail: string | null;
    }
  | { status: 'error'; message: string }
  | null;

export async function resetDemoData(_: ResetState, formData: FormData): Promise<ResetState> {
  guard();
  if (formData.get('confirm') !== 'reset-demo-data') {
    return { status: 'error', message: 'Type reset-demo-data to confirm.' };
  }
  try {
    return await portalApi<Exclude<ResetState, null | { status: 'error' }>>('/reset', {
      method: 'POST',
      body: { confirm: 'reset-demo-data' },
      session: await portalSession(),
    });
  } catch (error) {
    return { status: 'error', message: error instanceof Error ? error.message : 'Failed.' };
  }
}
