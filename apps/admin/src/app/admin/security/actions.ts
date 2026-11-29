'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../lib/api';

/** Offboarding (ADR-0039): suspend signs the admin out everywhere; reactivate restores access. */
export async function changeAdminStatus(formData: FormData) {
  const action = String(formData.get('action') ?? '');
  if (action !== 'suspend' && action !== 'reactivate')
    redirect('/admin/security?error=VALIDATION_FAILED');
  try {
    await (
      await serverApi()
    ).changeAdminStatus(String(formData.get('adminId') ?? ''), {
      action,
      reason: String(formData.get('reason') ?? ''),
    });
  } catch (error) {
    redirect(
      `/admin/security?error=${encodeURIComponent(error instanceof ApiClientError ? error.code : 'INTERNAL')}`,
    );
  }
  redirect(`/admin/security?${action === 'suspend' ? 'suspended' : 'reactivated'}=1`);
}
