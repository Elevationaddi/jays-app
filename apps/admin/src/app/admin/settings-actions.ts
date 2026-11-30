'use server';

import { ApiClientError } from '@jays/api-client';
import { PLATFORM_SETTING_KEYS, type PlatformSettingKeyName } from '@jays/contracts';
import { redirect } from 'next/navigation';
import { serverApi } from '../../lib/api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

function fail(path: string, error: unknown): never {
  const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
  redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(code)}`);
}

/** Maintenance mode or a feature switch (ADR-0045). The API checks the reason and confirmation. */
export async function setSwitch(f: FormData) {
  const path = '/admin/settings';
  const key = str(f, 'key') as PlatformSettingKeyName;
  if (!(PLATFORM_SETTING_KEYS as readonly string[]).includes(key)) redirect(path);
  const en = str(f, 'messageEn');
  const ar = str(f, 'messageAr');
  try {
    await (
      await serverApi()
    ).adminSetSwitch(key, {
      enabled: str(f, 'enabled') === 'on',
      reason: str(f, 'reason'),
      message: en && ar ? { en, ar } : null,
      confirm: str(f, 'confirm') || undefined,
    });
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=1`);
}

export async function createIncident(f: FormData) {
  const path = '/admin/settings/incidents';
  let id = '';
  try {
    const severity = str(f, 'severity');
    const incident = await (
      await serverApi()
    ).adminCreateIncident({
      title: str(f, 'title'),
      severity: (['low', 'medium', 'high', 'critical'].includes(severity) ? severity : 'medium') as
        'low' | 'medium' | 'high' | 'critical',
      summary: str(f, 'summary'),
      personalDataInvolved: f.get('personalData') === 'on',
    });
    id = incident.id;
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}/${id}?saved=1`);
}

export async function updateIncident(f: FormData) {
  const id = str(f, 'incidentId');
  if (!UUID.test(id)) redirect('/admin/settings/incidents');
  const path = `/admin/settings/incidents/${id}`;
  const status = str(f, 'status');
  try {
    await (
      await serverApi()
    ).adminUpdateIncident(id, {
      note: str(f, 'note'),
      ...(status === 'contained' || status === 'resolved' ? { status } : {}),
    });
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=1`);
}

export async function reviewRiskFlag(f: FormData) {
  const path = '/admin/settings/risk';
  const id = str(f, 'flagId');
  if (!UUID.test(id)) redirect(path);
  const status = str(f, 'status') === 'actioned' ? 'actioned' : 'dismissed';
  try {
    await (await serverApi()).adminReviewRiskFlag(id, { status, note: str(f, 'note') });
  } catch (error) {
    fail(path, error);
  }
  redirect(`${path}?saved=1`);
}
