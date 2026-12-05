import { demoRedeemResponseSchema } from '@jays/contracts';
import { type NextRequest, NextResponse } from 'next/server';
import { API_URL, stagingHeaders } from '../../../lib/api';
import { demoEnabled, demoPortalUrl } from '../../../lib/demo';
import { ACCESS_COOKIE, REFRESH_COOKIE, cookieOptions } from '../../../lib/session';

/**
 * Entry from the staging demo portal (ADR-0050). Redeems a one-time code (two minutes, single
 * use) for an ordinary admin session of the demo super admin. The operator already proved an
 * authenticator code at the portal sign-in; the admin console's own sign-in (password plus
 * authenticator) is unchanged and can be tried from the portal's "Test admin MFA sign-in".
 * Answers 404 unless the demo portal is enabled (never in production).
 */
export async function GET(request: NextRequest) {
  if (!demoEnabled()) return new NextResponse('Not found', { status: 404 });
  const code = request.nextUrl.searchParams.get('code') ?? '';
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
      'user-agent': request.headers.get('user-agent') ?? 'admin-console',
    },
    body: JSON.stringify({ code, app: 'admin' }),
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return failed();
  const session = demoRedeemResponseSchema.safeParse(await res.json());
  if (!session.success || session.data.audience !== 'admin') return failed();

  const previous = request.cookies.get(REFRESH_COOKIE)?.value;
  if (previous) {
    await fetch(`${API_URL}/admin/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...stagingHeaders() },
      body: JSON.stringify({ refreshToken: previous }),
      cache: 'no-store',
    }).catch(() => undefined);
  }
  const { tokens } = session.data;
  const out = NextResponse.redirect(new URL('/admin/dashboard', request.url));
  out.cookies.set(ACCESS_COOKIE, tokens.accessToken, cookieOptions(tokens.accessTokenExpiresAt));
  out.cookies.set(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(tokens.refreshTokenExpiresAt));
  out.headers.set('Cache-Control', 'no-store');
  return out;
}
