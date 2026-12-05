// Loads the draft legal documents in docs/legal/drafts into the database as version 1 drafts,
// for kinds that have no version yet. With --publish it also publishes those drafts, which is
// refused in production until a UAE lawyer has reviewed them (ADR-0028).
// Usage: pnpm --filter @jays/api legal:import [--publish]
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from '@jays/db';
import { LEGAL_REVIEW_COMPLETE } from '@jays/domain';
import pg from 'pg';
import { importLegalDrafts } from '../src/legal/import-drafts.js';
import { scriptEnv } from './script-env.js';

const env = scriptEnv();
const publish = process.argv.includes('--publish');
if (publish && env.APP_ENV === 'production' && !LEGAL_REVIEW_COMPLETE) {
  console.error('Refusing to publish legal drafts in production before legal review.');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '../../../../docs/legal/drafts');

const db = createDb(new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 }));
try {
  for (const line of await importLegalDrafts(db, root, publish)) console.log(line);
} finally {
  await db.destroy();
}
