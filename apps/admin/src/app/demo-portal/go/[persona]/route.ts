import { DEMO_PERSONAS, type DemoPersona } from '@jays/contracts';
import { type NextRequest, NextResponse } from 'next/server';
import {
  demoUrls,
  PORTAL_COOKIE,
  PortalApiError,
  portalApi,
  portalEnabled,
  trustedNavigation,
} from '../../../../lib/demo-portal';

type Params = Promise<{ persona: string }>;

/**
 * Opens one demo account (ADR-0050): checks the operator's portal sign-in, asks the API for a
 * one-time code and sends the browser to the persona's application, which redeems it. The
 * switcher bar in every app links here, so switching always passes the portal's own checks.
 */
async function open(request: NextRequest, persona: DemoPersona): Promise<NextResponse> {
  const urls = demoUrls();
  const back = (query: string) =>
    NextResponse.redirect(new URL(`/demo-portal?${query}`, request.url));
  const session = request.cookies.get(PORTAL_COOKIE)?.value;
  if (!session) return back(`next=${persona}`);

  if (persona === 'customer_new') {
    // The registration journey starts signed out; the customer app ends its own session.
    return NextResponse.redirect(`${urls.customer}/demo-enter#signout=1&next=register`);
  }
  try {
    const handoff = await portalApi<{ code: string; app: 'customer' | 'business' | 'admin' }>(
      '/handoffs',
      { method: 'POST', body: { persona }, session },
    );
    const code = encodeURIComponent(handoff.code);
    const target =
      handoff.app === 'customer'
        ? `${urls.customer}/demo-enter#code=${code}`
        : `${handoff.app === 'business' ? urls.business : urls.admin}/demo/enter?code=${code}`;
    const res = NextResponse.redirect(target);
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } catch (error) {
    if (error instanceof PortalApiError && error.status === 401) {
      const res = back(`next=${persona}&error=PORTAL_SESSION_REQUIRED`);
      res.cookies.delete(PORTAL_COOKIE);
      return res;
    }
    const code = error instanceof PortalApiError ? error.code : 'UNKNOWN';
    return back(`error=${encodeURIComponent(code)}`);
  }
}

function persona(value: string): DemoPersona | null {
  return (DEMO_PERSONAS as readonly string[]).includes(value) ? (value as DemoPersona) : null;
}

export async function GET(request: NextRequest, { params }: { params: Params }) {
  if (!portalEnabled()) return new NextResponse('Not found', { status: 404 });
  const p = persona((await params).persona);
  if (!p) return NextResponse.redirect(new URL('/demo-portal', request.url));
  if (
    !trustedNavigation(
      request.headers.get('sec-fetch-site'),
      request.headers.get('referer'),
      demoUrls(),
    )
  ) {
    // A link from somewhere else: ask before switching accounts.
    return NextResponse.redirect(new URL(`/demo-portal/confirm/${p}`, request.url));
  }
  return open(request, p);
}

export async function POST(request: NextRequest, { params }: { params: Params }) {
  if (!portalEnabled()) return new NextResponse('Not found', { status: 404 });
  const p = persona((await params).persona);
  const origin = request.headers.get('origin');
  if (!p || !origin || origin !== new URL(request.url).origin) {
    return NextResponse.redirect(new URL('/demo-portal', request.url), 303);
  }
  const res = await open(request, p);
  return new NextResponse(null, { status: 303, headers: res.headers });
}
