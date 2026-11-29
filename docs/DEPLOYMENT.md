# Deployment runbook

Design: [ADR-0041](adr/0041-five-approved-platforms.md) (five approved platforms), building on [ADR-0033](adr/0033-vercel-deployment.md). Costs: [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).

> **Staging:** follow [STAGING.md](STAGING.md) and the [founder setup guide](FOUNDER_SETUP_GUIDE.md). Staging is four `jays-staging-*` Vercel projects, a private Vercel Blob store and a Render Free database. Nothing is deployed until the founder authorizes it.

> **Production is blocked.** Under the five-platform rule there is no authorized production database (Render Free expires and has no backups), no host for the malware scanner, no regulated payment provider (production refuses simulated payments) and no email provider for account recovery. See [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md). When each is authorized, a production runbook will be written here with the same project layout as staging and separate keys.

## Rules that already apply to production

- The API refuses to start with `APP_ENV=production` and any of: the simulated payment system (`PSP_PROVIDER=mock`), `MOCK_PAYMENT_OUTCOMES=true`, a mock scanner, local storage, `http` addresses, or a committed example value.
- Production never uses staging keys, the staging database or the staging Blob store.
- Live payments, the pilot and production tax rules each need the founder's explicit approval.

## Rollback

- Vercel keeps every deployment: **Deployments → ⋯ → Promote** on the previous one rolls back in seconds.
- Database migrations are forward-only. Each phase's rollback note in `IMPLEMENTATION_STATUS.md` says what a reverse migration involves. Take a backup (`infra/backup`) before a risky migration.

## Backups (ADR-0037; not switched on until the founder approves the final configuration)

The daily backup runs in a separate private repository from the template in `infra/backup/backup-repo/`. Its README has the founder's one-time setup and the monthly offline copy and restore check.

**Read-only backup role (optional).** Connect to the Render database with `psql` and the External Database URL from your own computer (generate the password in your password manager; never paste it into chat):

```sql
CREATE ROLE jays_backup LOGIN PASSWORD '<generated password>';
GRANT pg_read_all_data TO jays_backup;
```

If Render's free plan does not allow creating the role, the backup uses the External Database URL itself. Check it once from your computer: `pg_dump --schema=public --schema-only "<connection string>" | head`.

**Images and documents** are backed up weekly with separate keys (`infra/backup/storage-backup.sh`, switched on with `FILE_BACKUPS_ENABLED=true`). Restoring them is a separate procedure in the backup repository's README.

## Restore from backup

1. Decide the target. Never restore over a live database: create a **new, empty** database (a new Render Free database, or a local PostgreSQL of the same major version for a check).
2. Download the backup's two files (`.dump.age` and `.sha256`) from the backup repository's release.
3. With the private key from the password manager saved to a file only you can read:

   ```sh
   TARGET_DATABASE_URL='<empty target, Render External Database URL with ?sslmode=require>' \
   BACKUP_AGE_IDENTITY_FILE=./jays-backup-key.txt \
   infra/backup/restore.sh jays-<timestamp>.dump.age
   ```

   The script checks the checksum, refuses a target that already has tables, and restores in one transaction.

4. Check the copy: `infra/backup/check-restored.sh '<target url>'` (tables, migrations, a balanced ledger, append-only triggers).
5. Point the API at the restored database (`DATABASE_URL` on Vercel), redeploy, and check `/v1/health/ready`.
6. Delete the key file from the computer and write down what was restored, when and why.

Data written after the backup's time is not in it (up to 24 hours). With simulated payments, the simulated payment records are in the same database, so they are restored together; run reconciliation after a restore.
