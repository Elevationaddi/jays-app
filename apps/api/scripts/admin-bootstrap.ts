// Creates the first superadmin as an invitation and prints the one-time link to this terminal.
// Works in any environment, but only while no superadmin exists, so it cannot become a back door.
// The admin console's first-time set-up page (/setup, ADMIN_SETUP_SECRET) does the same without
// a terminal.
// Usage: pnpm --filter @jays/api admin:bootstrap -- ops@company.example "Display Name"
import { createDb } from '@jays/db';
import pg from 'pg';
import { bootstrapFirstAdmin } from '../src/admin/bootstrap.js';
import { scriptEnv } from './script-env.js';

const env = scriptEnv();
const [email, displayName] = process.argv.slice(2).filter((a) => a !== '--');
if (!email || !displayName) {
  console.error('usage: admin:bootstrap -- <email> "<display name>"');
  process.exit(1);
}
const db = createDb(new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 }));
try {
  const { token, expiresAt } = await bootstrapFirstAdmin(db, {
    email,
    displayName,
    via: 'command',
  });
  const link = new URL('/invite', env.ADMIN_WEB_URL);
  link.searchParams.set('token', token);
  console.log(
    `Invitation for ${email} (expires ${expiresAt.toISOString()}). Open once, then set a password and authenticator:`,
  );
  console.log(link.toString());
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
