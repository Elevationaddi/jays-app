import { demoPortalEnabled } from '@jays/contracts';

/**
 * Staging-only demonstration portal (ADR-0050). Inert unless APP_ENV=staging and DEMO_PORTAL=on;
 * production never sets them, so the entry route answers 404 and no switcher is rendered.
 */
export const demoEnabled = () =>
  demoPortalEnabled({ APP_ENV: process.env['APP_ENV'], DEMO_PORTAL: process.env['DEMO_PORTAL'] });

/** The demo portal's address (the switcher bar's links go there, never straight to an account). */
export const demoPortalUrl = () =>
  (process.env['DEMO_PORTAL_URL'] ?? 'http://localhost:3002').replace(/\/$/, '');
