'use server';

import { serverApi } from '../lib/api';

/**
 * Reports a page crash (audit P1-7; ADR-0045). Next.js hides the real message in production, so
 * the report carries the error digest that matches the server log. Never throws.
 */
export async function reportPageError(digest: string | null, route: string | null): Promise<void> {
  try {
    await (
      await serverApi()
    ).reportClientError({
      app: 'business',
      platform: 'web',
      appVersion: process.env['VERCEL_GIT_COMMIT_SHA']?.slice(0, 12) ?? 'local',
      message: digest ? `Page error ${digest}` : 'Page error',
      stack: null,
      route: route ? route.slice(0, 200) : null,
    });
  } catch {
    // Reporting must not fail the error page.
  }
}
