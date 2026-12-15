import type { Db } from '@jays/db';
import { sql } from 'kysely';
import { randomToken, sha256 } from '../auth/crypto.js';
import { ADMIN_INVITE_TTL_SECONDS } from '../auth/policy.js';

export class SuperadminExistsError extends Error {
  constructor() {
    super('A superadmin already exists. Invite further admins from the admin console.');
  }
}

/** True while the platform has no superadmin at all (a new database). */
export async function needsFirstAdmin(db: Db): Promise<boolean> {
  const row = await db
    .selectFrom('admin_roles')
    .select('id')
    .where('role', '=', 'superadmin')
    .executeTakeFirst();
  return !row;
}

/**
 * Creates the first superadmin as an invitation and returns the one-time invitation token. Works
 * only while no superadmin exists (checked under a lock), so it cannot become a back door. Used by
 * the admin:bootstrap command and the admin console's first-time set-up page.
 */
export async function bootstrapFirstAdmin(
  db: Db,
  input: { email: string; displayName: string; via: 'command' | 'console' },
): Promise<{ token: string; expiresAt: Date; adminId: string }> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + ADMIN_INVITE_TTL_SECONDS * 1000);
  const adminId = await db.transaction().execute(async (trx) => {
    // One set-up at a time: lock the superadmin rows (and the table, when there are none).
    await sql`LOCK TABLE admin_roles IN SHARE ROW EXCLUSIVE MODE`.execute(trx);
    const existing = await trx
      .selectFrom('admin_roles')
      .select('id')
      .where('role', '=', 'superadmin')
      .executeTakeFirst();
    if (existing) throw new SuperadminExistsError();
    const admin = await trx
      .insertInto('admin_accounts')
      .values({
        email: input.email.toLowerCase(),
        display_name: input.displayName,
        status: 'invited',
        invite_token_hash: sha256(token),
        invite_expires_at: expiresAt,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('admin_roles')
      .values({ admin_id: admin.id, role: 'superadmin' })
      .execute();
    await trx
      .insertInto('audit_logs')
      .values({
        actor_type: 'system',
        action: 'admin.bootstrapped',
        target_type: 'admin_account',
        target_id: admin.id,
        reason:
          input.via === 'console'
            ? 'First superadmin set-up from the admin console'
            : 'First superadmin bootstrap',
      })
      .execute();
    return admin.id;
  });
  return { token, expiresAt, adminId };
}
