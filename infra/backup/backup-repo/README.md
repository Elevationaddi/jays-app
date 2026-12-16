# JAYS encrypted backups (private repository template)

This folder is a template for a **separate, private** GitHub repository, for example
`Elevationaddi/jays-backups`. Decision: [ADR-0037](../../../docs/adr/0037-encrypted-backups.md).
The live copy is `Elevationaddi/jays-backups` (switched on 16 December 2026 for staging, ADR-0051).
Settings live in `config/backup.env` and the age **public** key in `config/database.age.pub`
(repository variables and secrets with the same names override them).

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
- **Uploaded files** (weekly, separate switch `FILE_BACKUPS_ENABLED`): images (`media/`) and private
  documents (`private/`: licences, ticket attachments) in the Vercel Blob store are exported and
  encrypted as two separate archives, each to its **own** age public key, and kept 30 days as
  `media-…` and `documents-…` releases. Their restore is a separate procedure (below).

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
     Make **three** key pairs the same way: `jays-backup-key.txt` (database),
     `jays-media-key.txt` (images) and `jays-documents-key.txt` (licences and attachments).
4. In Render, open the database and copy the **External Database URL** (setup guide, backups
   section). If Render lets you create a read-only role, use that role's URL instead.
5. In the backup repository, add under Settings > Secrets and variables > Actions:
   - secret `BACKUP_DATABASE_URL`: the Render external connection string;
   - secret `BACKUP_AGE_RECIPIENT`: the database `age1...` public key;
   - secrets `BACKUP_MEDIA_AGE_RECIPIENT` and `BACKUP_DOCUMENTS_AGE_RECIPIENT`: the other two public keys;
   - secret `BLOB_READ_WRITE_TOKEN`: the Vercel Blob store token (for file backups);
   - variable `JAYS_SCRIPTS_COMMIT`: the jays-app commit to take the scripts from;
   - variable `PG_MAJOR`: the PostgreSQL major version shown on the Render database page.
6. Run the workflow once by hand (Actions > Encrypted database backup > Run workflow) with
   `BACKUPS_ENABLED` unset: it should be skipped. Then set the variable `BACKUPS_ENABLED=true`
   **only after approval**, run it by hand, and confirm a release appears.

## Monthly (founder, about 15 minutes)

1. **Offline copy:** download the newest release's two files to the encrypted USB drive. Keep the
   last three monthly copies there.
2. **Restore check:** on a computer with PostgreSQL of the same major version, run
   `ADMIN_URL=postgresql://... BACKUP_AGE_IDENTITY_FILE=jays-backup-key.txt infra/backup/restore-check.sh <file>.dump.age`
   from a jays-app checkout. It restores into a scratch database, checks it and drops it.

## Restoring uploaded files (separate procedure)

Images and documents are restored separately from the database and with their own keys:

1. Test (no upload): `gh release download <media-…tag>` then
   `age --decrypt -i jays-media-key.txt media-….ndjson.age | node infra/backup/storage-import.mjs`.
   Every file's SHA-256 is checked and counted.
2. Real restore: create a **new, empty** Vercel Blob store (private), then run the same command
   with `--upload` and that store's `BLOB_READ_WRITE_TOKEN`. It refuses to overwrite a file.
3. Documents: the same with the `documents-…` release and `jays-documents-key.txt`. Only the
   compliance owner should hold the documents key.

## Restoring for real

Follow `docs/DEPLOYMENT.md` > "Restore from backup": create an **empty** database, then run
`infra/backup/restore.sh <file>.dump.age` with `TARGET_DATABASE_URL` and
`BACKUP_AGE_IDENTITY_FILE`. The script refuses a database that already has tables.

## Limits (GitHub Free, private repository)

- 2,000 Actions minutes a month; one run takes about 2 to 3 minutes (about 90 minutes a month).
- Release assets: up to 2 GB each. At pilot size a backup is a few MB, so 30 days is well under 1 GB.
- No point-in-time recovery: the worst case loses up to 24 hours of data (a week for files).
- Render Free PostgreSQL itself has no backups and is deleted 30 days after it is created (plus a
  14-day grace period), so these backups are the only copy. It is for staging with fictional
  data only; a production database is an open blocker (docs/INFRASTRUCTURE_COSTS.md).
