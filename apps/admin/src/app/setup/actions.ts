'use server';

import { redirect } from 'next/navigation';
import { adminSetupApi, adminSetupConfigured } from '../../lib/admin-setup';

/** Creates the first superadmin invitation and continues straight to the invitation page. */
export async function createFirstAdmin(formData: FormData) {
  if (!adminSetupConfigured()) redirect('/sign-in');
  const email = String(formData.get('email') ?? '').trim();
  const displayName = String(formData.get('displayName') ?? '').trim();
  let token: string;
  try {
    const { status, json } = await adminSetupApi('POST', { email, displayName });
    if (status === 409) redirect('/setup?error=ALREADY_SET_UP');
    if (status === 400) redirect('/setup?error=VALIDATION_FAILED');
    if (status !== 201 || typeof json?.['inviteToken'] !== 'string') {
      redirect('/setup?error=INTERNAL');
    }
    token = json['inviteToken'] as string;
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw error;
    redirect('/setup?error=OFFLINE');
  }
  redirect(`/invite?token=${encodeURIComponent(token)}`);
}
