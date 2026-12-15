import {
  demoPortalEnabled,
  demoRedeemResponseSchema,
  type DemoRedeemResponse,
} from '@jays/contracts';
import { API_URL, stagingHeaders } from './api';

/**
 * Staging-only demonstration portal (ADR-0050). Inert unless the web build was made with
 * EXPO_PUBLIC_APP_ENV=staging and EXPO_PUBLIC_DEMO_PORTAL=on; production builds never set them.
 */
export const DEMO_ENABLED = demoPortalEnabled({
  APP_ENV: process.env['EXPO_PUBLIC_APP_ENV'],
  DEMO_PORTAL: process.env['EXPO_PUBLIC_DEMO_PORTAL'],
});
export const DEMO_PORTAL_URL = (process.env['EXPO_PUBLIC_DEMO_PORTAL_URL'] ?? '').replace(
  /\/$/,
  '',
);

export interface DemoEntry {
  code: string | null;
  signOut: boolean;
  next: 'register' | null;
}

/** Reads `#code=…` or `#signout=1&next=register` from the /demo-enter address. */
export function parseDemoFragment(hash: string): DemoEntry {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const code = params.get('code');
  return {
    code: code && code.length >= 20 && code.length <= 200 ? code : null,
    signOut: params.get('signout') === '1',
    next: params.get('next') === 'register' ? 'register' : null,
  };
}

/** Redeems a one-time portal code (two minutes, single use) for a session of the demo customer. */
export async function redeemDemoCode(code: string): Promise<DemoRedeemResponse> {
  const res = await fetch(`${API_URL}/staging/demo-portal/handoffs/redeem`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...stagingHeaders() },
    body: JSON.stringify({ code, app: 'customer' }),
  });
  if (!res.ok) throw new Error(`demo handoff refused (${res.status})`);
  const parsed = demoRedeemResponseSchema.parse(await res.json());
  if (parsed.audience !== 'user') throw new Error('demo handoff for another app');
  return parsed;
}
