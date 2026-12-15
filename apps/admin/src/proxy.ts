import { tokenPairSchema } from '@jays/contracts';
import { type NextRequest, NextResponse } from 'next/server';
import { stagingHeaders } from './lib/api';
import { demoEnabled } from './lib/demo';
import { ACCESS_COOKIE, REFRESH_COOKIE, cookieOptions } from './lib/session';

const API_URL = process.env['API_URL'] ?? 'http://localhost:3000/v1';

/**
 * Runs before each page render. When the short-lived access cookie has expired but a refresh
 * cookie exists, it rotates the tokens once and passes the new access token to this render.
 * Signed-out visitors to /admin are sent to sign in.
 */
export async function proxy(request: NextRequest) {
  // Staging demo portal (ADR-0050): on the portal's own address, the home page is the portal.
  const portalHost = demoPortalHost();
  if (
    portalHost &&
    request.nextUrl.pathname === '/' &&
    request.headers.get('host') === portalHost
  ) {
    return NextResponse.redirect(new URL('/demo-portal', request.url));
  }
  const isPrefetch =
    request.headers.has('next-router-prefetch') || request.headers.get('purpose') === 'prefetch';
  let access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  let rotated: ReturnType<typeof tokenPairSchema.parse> | null = null;
  let refreshFailed = false;

  if (!access && refresh && !isPrefetch) {
    try {
      const res = await fetch(`${API_URL}/admin/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...stagingHeaders() },
        body: JSON.stringify({ refreshToken: refresh }),
        cache: 'no-store',
      });
      if (res.ok) {
        rotated = tokenPairSchema.parse(await res.json());
        access = rotated.accessToken;
        request.cookies.set(ACCESS_COOKIE, rotated.accessToken);
        request.cookies.set(REFRESH_COOKIE, rotated.refreshToken);
      } else if (res.status === 401) {
        refreshFailed = true;
      }
    } catch {
      // API unreachable: leave cookies alone; the page shows its offline/error state.
    }
  }

  const needsAuth = request.nextUrl.pathname.startsWith('/admin');
  const response =
    needsAuth && !access && !isPrefetch
      ? NextResponse.redirect(
          new URL(
            `/sign-in?returnTo=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`,
            request.url,
          ),
        )
      : NextResponse.next({ request: { headers: request.headers } });
  if (rotated) {
    response.cookies.set(
      ACCESS_COOKIE,
      rotated.accessToken,
      cookieOptions(rotated.accessTokenExpiresAt),
    );
    response.cookies.set(
      REFRESH_COOKIE,
      rotated.refreshToken,
      cookieOptions(rotated.refreshTokenExpiresAt),
    );
  }
  if (refreshFailed) response.cookies.delete(REFRESH_COOKIE);
  return response;
}

function demoPortalHost(): string | null {
  const url = process.env['DEMO_PORTAL_URL'];
  if (!url || !demoEnabled()) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
