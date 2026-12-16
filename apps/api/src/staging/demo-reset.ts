import { createDb, loadMigrations, runMigrations } from '@jays/db';
import pg from 'pg';
import { importLegalDrafts } from '../legal/import-drafts.js';
import { assetDir, DEMO_STORAGE_ENV_KEYS, pickEnv } from './demo-env.js';

export const DEMO_EMAIL_DOMAIN = 'demo.jays.example';

/** Applies every pending migration (they are idempotent for the demo_portal schema). */
export async function migrateDatabase(databaseUrl: string, log: (m: string) => void) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const applied = await runMigrations(client, await loadMigrations(assetDir('migrations')), {
      log,
    });
    return applied.length;
  } finally {
    await client.end();
  }
}

/**
 * The loader's connection string with `synchronous_commit = off` for its own sessions: tens of
 * thousands of small commits no longer each wait for the disk, which on the free staging database
 * is most of the load time. Durability is unchanged for everything else, and a crash during a load
 * can only lose demo rows that the next reset recreates anyway.
 */
export function fastLoadUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  if (!url.searchParams.has('options'))
    url.searchParams.set('options', '-c synchronous_commit=off');
  return url.toString();
}

export class DemoResetRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DemoResetRefused';
  }
}

/**
 * Refuses unless this is plainly a staging demo database: marked staging (or not marked yet and
 * empty), and every account on the reserved demo domain. A database holding anything else is
 * never wiped, whatever the caller asks.
 */
export async function assertResettable(client: pg.ClientBase): Promise<void> {
  const exists = await client.query<{ users: string | null; marker: string | null }>(
    `SELECT to_regclass('public.users')::text AS users, to_regclass('public.environment_marker')::text AS marker`,
  );
  const row = exists.rows[0];
  if (!row?.users) return; // Nothing there yet (first load).
  if (row.marker) {
    const marker = await client.query<{ environment: string }>(
      'SELECT environment FROM public.environment_marker',
    );
    const environment = marker.rows[0]?.environment;
    if (environment && environment !== 'staging') {
      throw new DemoResetRefused(`This database is marked as ${environment}, not staging.`);
    }
  }
  const foreign = await client.query<{ n: string }>(
    `SELECT (SELECT count(*) FROM public.users WHERE email IS NULL OR email NOT LIKE $1)
          + (SELECT count(*) FROM public.admin_accounts WHERE email NOT LIKE $1) AS n`,
    [`%@${DEMO_EMAIL_DOMAIN}`],
  );
  if (Number(foreign.rows[0]?.n ?? 0) > 0) {
    throw new DemoResetRefused(
      `Some accounts are not on @${DEMO_EMAIL_DOMAIN}; a database with non-demo accounts is never reset.`,
    );
  }
}

export interface DemoResetOptions {
  databaseUrl: string;
  mfaEncryptionKey: string;
  size: 'full' | 'small';
  env: Record<string, string | undefined>;
  log: (message: string) => void;
}

/**
 * Rebuilds the staging database: drops and recreates the `public` schema (the `demo_portal`
 * schema with the enrolled operators is kept), applies every migration, publishes the draft legal
 * documents (marked as drafts awaiting legal review) and loads the fictional dataset through the
 * application's own flows (ADR-0038). Staging only: callers check APP_ENV and the portal switch.
 */
export async function resetDemoDatabase(
  options: DemoResetOptions,
): Promise<Record<string, number>> {
  const { log } = options;
  const started = Date.now();
  const elapsed = () => `+${((Date.now() - started) / 1000).toFixed(1)}s`;
  const client = new pg.Client({ connectionString: options.databaseUrl });
  await client.connect();
  try {
    await assertResettable(client);
    log('dropping and recreating the public schema');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }
  const applied = await migrateDatabase(options.databaseUrl, () => undefined);
  log(`applied ${applied} migrations (${elapsed()})`);

  const db = createDb(new pg.Pool({ connectionString: options.databaseUrl, max: 1 }));
  try {
    await db.insertInto('environment_marker').values({ environment: 'staging' }).execute();
    const lines = await importLegalDrafts(db, assetDir('legal-drafts'), true);
    log(`legal drafts: ${lines.length} published as drafts awaiting legal review (${elapsed()})`);
  } finally {
    await db.destroy();
  }

  // The loader starts its own in-process copy of the API (with an in-memory notifier), so it is
  // loaded only when a reset actually runs.
  const { runDemoLoad } = await import('../../scripts/demo/demo-loader.js');
  const result = await runDemoLoad({
    APP_ENV: 'staging',
    DATABASE_URL: fastLoadUrl(options.databaseUrl),
    MFA_ENCRYPTION_KEY: options.mfaEncryptionKey,
    DEMO_DATA_CONFIRM: 'fictional-demo-data',
    DEMO_SIZE: options.size,
    storageEnv: pickEnv(options.env, DEMO_STORAGE_ENV_KEYS),
    rateLimitStore: 'postgres',
    log,
  });
  // Passwords are deliberately dropped: the portal opens demo accounts without them.
  return result.counts;
}
