import { ADMIN_SETUP_SECRET_HEADER } from '@jays/contracts';
import { API_URL, stagingHeaders } from './api';

/** Whether this console can offer first-admin set-up (ADMIN_SETUP_SECRET is set on the server). */
export function adminSetupConfigured(): boolean {
  return (process.env['ADMIN_SETUP_SECRET'] ?? '').length >= 32;
}

/**
 * Calls the API's first-admin set-up from this server. The secret never reaches the browser.
 * Returns the parsed JSON and the HTTP status; network failures throw.
 */
export async function adminSetupApi(
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const res = await fetch(`${API_URL}/admin-setup${method === 'GET' ? '/status' : ''}`, {
    method,
    headers: {
      ...stagingHeaders(),
      [ADMIN_SETUP_SECRET_HEADER]: process.env['ADMIN_SETUP_SECRET'] ?? '',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as never };
}
