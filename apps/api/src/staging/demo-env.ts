import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Storage settings the demo loader needs, so images land where the API will look for them. */
export const DEMO_STORAGE_ENV_KEYS = [
  'STORAGE_PROVIDER',
  'STORAGE_BUCKET',
  'STORAGE_LOCAL_DIR',
  'STORAGE_SIGNING_SECRET',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'BLOB_READ_WRITE_TOKEN',
  'API_PUBLIC_URL',
] as const;

export function pickEnv(
  source: Record<string, string | undefined>,
  keys: readonly string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const value = source[key];
    if (value) out[key] = value;
  }
  return out;
}

/**
 * Files the staging reset reads at run time: the SQL migrations and the draft legal documents.
 * The API build copies them into dist/assets (scripts/copy-assets.mjs) so they ship inside the
 * Vercel function; from the source tree (tests, local runs) the repository copies are used.
 */
export function assetDir(name: 'migrations' | 'legal-drafts'): string {
  const candidates =
    name === 'migrations'
      ? [
          '../../assets/migrations',
          '../../../../packages/db/migrations',
          '../../../../../packages/db/migrations',
        ]
      : [
          '../../assets/legal-drafts',
          '../../../../docs/legal/drafts',
          '../../../../../docs/legal/drafts',
        ];
  for (const relative of candidates) {
    const path = fileURLToPath(new URL(relative, import.meta.url));
    if (existsSync(path)) return path;
  }
  throw new Error(`staging asset directory not found: ${name}`);
}
