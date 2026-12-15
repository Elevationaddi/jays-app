import { demoRedeemResponseSchema } from '@jays/contracts';
import { type NextRequest, NextResponse } from 'next/server';
import { API_URL, stagingHeaders } from '../../../lib/api';
import { demoEnabled, demoPortalUrl } from '../../../lib/demo';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  WORKSPACE_COOKIE,
  cookieOptions,
} from '../../../lib/session';
import { WORKSPACE_MODE_COOKIE } from '../../../lib/workspace';

const longCookie = (path: string) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path,
  maxAge: 365 * 24 * 3600,
});

/**
 * Entry from the staging demo portal (ADR-0050). Redeems a one-time code (two minutes, single
 * use) for an ordinary session of the chosen demo business account, ends the previous session in
 * this browser, and opens the business. `?signout=1&next=/register` starts the registration
 * journey signed out. Answers 404 unless the demo portal is enabled (never in production).
 */
export async function GET(request: NextRequest) {
  if (!demoEnabled()) return new NextResponse('Not found', { status: 404 });
  const url = request.nextUrl;
  const previous = request.cookies.get(REFRESH_COOKIE)?.value;
  const endPrevious = async () => {
    if (!previous) return;
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...stagingHeaders() },
      body: JSON.stringify({ refreshToken: previous }),
      cache: 'no-store',
    }).catch(() => undefined);
  };

  if (url.searchParams.get('signout') === '1') {
    await endPrevious();
    const next = url.searchParams.get('next') === '/register' ? '/register' : '/sign-in';
    const res = NextResponse.redirect(new URL(next, request.url));
    for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, WORKSPACE_COOKIE]) res.cookies.delete(name);
    return res;
  }

  const code = url.searchParams.get('code') ?? '';
  const failed = () =>
    NextResponse.redirect(`${demoPortalUrl()}/demo-portal?error=HANDOFF_INVALID`);
  if (code.length < 20 || code.length > 200) return failed();
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const res = await fetch(`${API_URL}/staging/demo-portal/handoffs/redeem`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...stagingHeaders(),
      ...(forwarded ? { 'x-forwarded-for': forwarded } : {}),
      'user-agent': request.headers.get('user-agent') ?? 'business-portal',
    },
    body: JSON.stringify({ code, app: 'business' }),
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return failed();
  const session = demoRedeemResponseSchema.safeParse(await res.json());
  if (!session.success || session.data.audience !== 'user') return failed();
  await endPrevious();

  const { tokens, businessId, workspace } = session.data;
  const target = businessId ? `/business/${businessId}/dashboard` : '/business/gateway';
  const out = NextResponse.redirect(new URL(target, request.url));
  out.cookies.set(ACCESS_COOKIE, tokens.accessToken, cookieOptions(tokens.accessTokenExpiresAt));
  out.cookies.set(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(tokens.refreshTokenExpiresAt));
  if (businessId) out.cookies.set(WORKSPACE_COOKIE, businessId, longCookie('/'));
  else out.cookies.delete(WORKSPACE_COOKIE);
  if (workspace) out.cookies.set(WORKSPACE_MODE_COOKIE, workspace, longCookie('/business'));
  out.headers.set('Cache-Control', 'no-store');
  out.headers.set('Referrer-Policy', 'no-referrer');
  return out;
}
