# JAYS encrypted backups (private repository template)

This folder is a template for a **separate, private** GitHub repository, for example
`Elevationaddi/jays-backups`. Decision: [ADR-0037](../../../docs/adr/0037-encrypted-backups.md).
**Backups are not switched on** until the founder approves the final configuration.

## What it does

- Every day at 02:30 Dubai time, GitHub Actions dumps the database with `pg_dump`, checks the dump
  can be read (`pg_restore --list`) while it streams, and encrypts it with an `age` **public** key.
  No unencrypted copy is written to disk or uploaded.
- The encrypted file and its SHA-256 checksum are uploaded as assets of a dated **release**.
  Releases are not part of git history, so deleting one really deletes it.
- The uploaded copy is downloaded again and checked: checksum, encrypted envelope, size, and a
  byte-for-byte comparison.
- Releases older than **30 days** are deleted.
- A failed run opens an issue assigned to the owner, and GitHub emails the owner. A second check
  opens an issue if the newest backup is more than 36 hours old.

## What is never stored here

- Unencrypted dumps or any personal data in readable form.
- The **private** key. It lives in the founder's password manager and on one offline copy.
- Database passwords. The connection string is an encrypted Actions secret, not a file.

## One-time setup (founder)

1. Create a **private** repository, for example `jays-backups`. Give access to no one else.
2. Copy this folder's contents into it (`README.md`, `.gitignore`, `.github/workflows/backup.yml`).
3. On your own computer, install `age` and run `age-keygen -o jays-backup-key.txt`.
   - Save the whole file in your password manager, and keep one copy on an encrypted USB drive.
   - The line starting `# public key: age1...` is the public key. Only that goes to GitHub.
   - If the private key is lost, every backup is lost. If it leaks, make a new pair at once.
4. In Supabase, create a read-only database role for backups (setup guide, backups section).
5. In the backup repository, add under Settings > Secrets and variables > Actions:
   - secret `BACKUP_DATABASE_URL`: the Supabase **Session pooler** connection (port 5432) with the
     read-only role, user `jays_backup.<project-ref>` (the direct connection is IPv6-only on Free);
   - secret `BACKUP_AGE_RECIPIENT`: the `age1...` public key;
   - variable `JAYS_SCRIPTS_COMMIT`: the jays-app commit to take the scripts from;
   - variable `PG_MAJOR`: Supabase's PostgreSQL major version (shown in its dashboard).
6. Run the workflow once by hand (Actions > Encrypted database backup > Run workflow) with
   `BACKUPS_ENABLED` unset: it should be skipped. Then set the variable `BACKUPS_ENABLED=true`
   **only after approval**, run it by hand, and confirm a release appears.

## Monthly (founder, about 15 minutes)

1. **Offline copy:** download the newest release's two files to the encrypted USB drive. Keep the
   last three monthly copies there.
2. **Restore check:** on a computer with PostgreSQL of the same major version, run
   `ADMIN_URL=postgresql://... BACKUP_AGE_IDENTITY_FILE=jays-backup-key.txt infra/backup/restore-check.sh <file>.dump.age`
   from a jays-app checkout. It restores into a scratch database, checks it and drops it.

## Restoring for real

Follow `docs/DEPLOYMENT.md` > "Restore from backup": create an **empty** database, then run
`infra/backup/restore.sh <file>.dump.age` with `TARGET_DATABASE_URL` and
`BACKUP_AGE_IDENTITY_FILE`. The script refuses a database that already has tables.

## Limits (GitHub Free, private repository)

- 2,000 Actions minutes a month; one run takes about 2 to 3 minutes (about 90 minutes a month).
- Release assets: up to 2 GB each. At pilot size a backup is a few MB, so 30 days is well under 1 GB.
- No point-in-time recovery: the worst case loses up to 24 hours of data.
