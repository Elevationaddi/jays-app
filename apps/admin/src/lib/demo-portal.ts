import {
  DEMO_PORTAL_SECRET_HEADER,
  DEMO_PORTAL_SESSION_HEADER,
  demoPortalEnabled,
} from '@jays/contracts';
import { cookies, headers } from 'next/headers';
import { API_URL, stagingHeaders } from './api';

/**
 * Staging-only demonstration portal (ADR-0050), served by the admin console's deployment.
 * Everything here is inert unless APP_ENV=staging and DEMO_PORTAL=on; production never sets them
 * (and the API refuses DEMO_PORTAL=on in production), so the routes answer 404 there.
 */
export const portalEnabled = () =>
  demoPortalEnabled({ APP_ENV: process.env['APP_ENV'], DEMO_PORTAL: process.env['DEMO_PORTAL'] });

export const PORTAL_COOKIE = 'jays_demo_portal';

/** The public addresses of the three applications and of the portal itself. */
export function demoUrls() {
  const clean = (value: string | undefined, fallback: string) =>
    (value ?? fallback).replace(/\/$/, '');
  return {
    portal: clean(process.env['DEMO_PORTAL_URL'], 'http://localhost:3002'),
    customer: clean(process.env['DEMO_CUSTOMER_URL'], 'http://localhost:8081'),
    business: clean(process.env['DEMO_BUSINESS_URL'], 'http://localhost:3001'),
    admin: clean(process.env['DEMO_ADMIN_URL'], 'http://localhost:3002'),
  };
}

export class PortalApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Calls a portal endpoint of the API from this server, with the staging header, the portal host's
 * secret and (when signed in) the operator's session. None of these ever reach the browser.
 */
export async function portalApi<T>(
  path: string,
  init: { method?: string; body?: unknown; session?: string | null } = {},
): Promise<T> {
  const secret = process.env['DEMO_PORTAL_SECRET'] ?? '';
  const list = await headers();
  const forwarded = list.get('x-forwarded-for')?.split(',')[0]?.trim();
  const res = await fetch(`${API_URL}/staging/demo-portal${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...stagingHeaders(),
      [DEMO_PORTAL_SECRET_HEADER]: secret,
      ...(init.session ? { [DEMO_PORTAL_SESSION_HEADER]: init.session } : {}),
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(forwarded ? { 'x-forwarded-for': forwarded } : {}),
      'user-agent': list.get('user-agent') ?? 'demo-portal',
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    cache: 'no-store',
  });
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as
    (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok) {
    throw new PortalApiError(
      res.status,
      json?.error?.code ?? 'UNKNOWN',
      json?.error?.message ?? `Request failed (${res.status})`,
    );
  }
  return json as T;
}

export async function portalSession(): Promise<string | null> {
  return (await cookies()).get(PORTAL_COOKIE)?.value ?? null;
}

export async function setPortalSession(token: string, expiresAt: string): Promise<void> {
  (await cookies()).set(PORTAL_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: new Date(expiresAt),
  });
}

export async function clearPortalSession(): Promise<void> {
  (await cookies()).delete(PORTAL_COOKIE);
}

/**
 * Whether a GET that opens a demo account came from one of our own pages (the portal or a
 * switcher bar) or was typed in. Anything else (a link on another site) gets a confirm button,
 * so a stranger's page cannot silently switch the operator's session.
 */
export function trustedNavigation(
  fetchSite: string | null,
  referer: string | null,
  urls: ReturnType<typeof demoUrls>,
): boolean {
  if (fetchSite === 'same-origin' || fetchSite === 'none') return true;
  if (!referer) return false;
  try {
    const origin = new URL(referer).origin;
    return [urls.portal, urls.customer, urls.business, urls.admin].some(
      (u) => new URL(u).origin === origin,
    );
  } catch {
    return false;
  }
}
