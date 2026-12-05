// Loads the staging demonstration dataset (docs/DEMO_DATA.md, ADR-0038) from the command line.
// The staging API can also load it itself, from the demo portal's protected reset (ADR-0050).
//
// Usage (from a trusted machine):
//   DATABASE_URL=... MFA_ENCRYPTION_KEY=<same as the API's> APP_ENV=staging \
//   DEMO_DATA_CONFIRM=fictional-demo-data pnpm --filter @jays/api demo:load
//
// Credentials: every demo account gets its own random password; admins also get a TOTP secret.
// They are written ONLY to DEMO_CREDENTIALS_FILE (default ./demo-credentials.json, mode 0600),
// never to the log. Keep that file out of git and in a password manager.
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { DEMO_STORAGE_ENV_KEYS, pickEnv } from '../../src/staging/demo-env.js';
import { DemoLoadRefused, runDemoLoad } from './demo-loader.js';

const env = z
  .object({
    APP_ENV: z.enum(['local', 'test', 'staging', 'production']).default('local'),
    DATABASE_URL: z.string().min(1),
    MFA_ENCRYPTION_KEY: z.string().min(32),
    DEMO_DATA_CONFIRM: z.string().optional(),
    DEMO_CREDENTIALS_FILE: z.string().default('demo-credentials.json'),
    DEMO_SIZE: z.enum(['full', 'small']).default('full'),
  })
  .parse(process.env);

try {
  const result = await runDemoLoad({
    APP_ENV: env.APP_ENV,
    DATABASE_URL: env.DATABASE_URL,
    MFA_ENCRYPTION_KEY: env.MFA_ENCRYPTION_KEY,
    DEMO_DATA_CONFIRM: env.DEMO_DATA_CONFIRM,
    DEMO_SIZE: env.DEMO_SIZE,
    storageEnv: pickEnv(process.env, DEMO_STORAGE_ENV_KEYS),
    rateLimitStore: process.env['REDIS_URL'] ? 'redis' : 'postgres',
    log: (message) => console.log(message),
  });
  const path = resolve(env.DEMO_CREDENTIALS_FILE);
  await writeFile(
    path,
    `${JSON.stringify(
      {
        notice:
          'FICTIONAL STAGING DEMO ACCOUNTS. Store in a password manager, never in git or chat. Admins need the TOTP secret in an authenticator app.',
        generatedAt: new Date().toISOString(),
        environment: env.APP_ENV,
        accounts: result.credentials,
      },
      null,
      2,
    )}\n`,
    { mode: 0o600 },
  );
  console.log(
    `[demo] ${result.credentials.length} account credentials written to ${path} (mode 0600).`,
  );
} catch (error) {
  if (error instanceof DemoLoadRefused) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
