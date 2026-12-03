'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../lib/api';

/**
 * Invitation links (ADR-0046). The link holds a secret token, so it is returned to the page that
 * asked for it and shown once there: never put in a URL, cookie or log.
 */
export type LinkState =
  { status: 'idle' } | { status: 'error'; code: string } | { status: 'done'; link: string };

const UUID = /^[0-9a-f-]{36}$/i;

export async function createInviteLink(_prev: LinkState, f: FormData): Promise<LinkState> {
  const businessId = String(f.get('businessId') ?? '');
  if (!UUID.test(businessId)) return { status: 'error', code: 'VALIDATION_FAILED' };
  const permissions = f.getAll('permissions').map(String).filter(Boolean);
  try {
    const created = await (
      await serverApi()
    ).createInvitation(businessId, {
      identifier: String(f.get('identifier') ?? '').trim(),
      permissions: permissions as never,
    });
    return { status: 'done', link: created.link };
  } catch (error) {
    return { status: 'error', code: error instanceof ApiClientError ? error.code : 'INTERNAL' };
  }
}

export async function cancelInviteLink(f: FormData) {
  const businessId = String(f.get('businessId') ?? '');
  const invitationId = String(f.get('invitationId') ?? '');
  if (!UUID.test(businessId) || !UUID.test(invitationId)) redirect('/business/gateway');
  const path = `/business/${businessId}/team`;
  try {
    await (await serverApi()).revokeInvitation(businessId, invitationId);
  } catch (error) {
    redirect(
      `${path}?error=${encodeURIComponent(error instanceof ApiClientError ? error.code : 'INTERNAL')}`,
    );
  }
  redirect(path);
}

export type JoinState =
  | { status: 'idle' }
  | { status: 'error'; code: string }
  | {
      status: 'preview';
      businessName: { en: string; ar: string };
      permissions: string[];
      contactMatches: boolean;
    };

export async function previewInvite(token: string): Promise<JoinState> {
  try {
    const p = await (await serverApi()).previewInvitation(token);
    return {
      status: 'preview',
      businessName: p.businessName,
      permissions: p.permissions,
      contactMatches: p.contactMatches,
    };
  } catch (error) {
    return { status: 'error', code: error instanceof ApiClientError ? error.code : 'INTERNAL' };
  }
}

export async function acceptInvite(
  token: string,
): Promise<{ businessId: string } | { code: string }> {
  try {
    return await (await serverApi()).acceptInvitation(token);
  } catch (error) {
    return { code: error instanceof ApiClientError ? error.code : 'INTERNAL' };
  }
}
