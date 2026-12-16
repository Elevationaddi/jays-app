#!/usr/bin/env bash
# Restores an encrypted backup into an EMPTY database. It refuses a database that already has
# tables, so a restore can never overwrite live data by mistake.
#
#   restore.sh <backup.dump.age | backup.dump.enc>
#   TARGET_DATABASE_URL       empty target database (required)
#   BACKUP_AGE_IDENTITY_FILE  the age private key, for .dump.age (kept offline; ADR-0037)
#   BACKUP_PASSPHRASE_FILE    the passphrase, for .dump.enc
#   PG_RESTORE, PSQL        client commands matching the server's major version
#   RESTORE_EXTENSIONS      extensions to create when the archive has none (default: the app's)
set -euo pipefail

file="${1:?usage: restore.sh <backup.dump.age|backup.dump.enc>}"
: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL is required}"
case "$file" in
  *.age)
    : "${BACKUP_AGE_IDENTITY_FILE:?BACKUP_AGE_IDENTITY_FILE is required for .age backups}"
    decrypt() { age --decrypt --identity "$BACKUP_AGE_IDENTITY_FILE" "$file"; } ;;
  *)
    : "${BACKUP_PASSPHRASE_FILE:?BACKUP_PASSPHRASE_FILE is required}"
    decrypt() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$file"; } ;;
esac
PSQL="${PSQL:-psql}"

if [ -f "$file.sha256" ]; then
  (cd "$(dirname "$file")" && sha256sum --check --quiet "$(basename "$file").sha256")
else
  echo "warning: no checksum file next to the backup" >&2
fi

tables="$($PSQL "$TARGET_DATABASE_URL" -tAc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
if [ "$tables" != "0" ]; then
  echo "refusing to restore: the target database already has $tables tables" >&2
  exit 1
fi

# A dump taken with --schema=public (the hosted backups, BACKUP_SCHEMAS=public) creates the public
# schema itself, which every new database already has, and leaves out the extensions the tables
# need. So: read the archive's table of contents (no data), skip its "SCHEMA public" entry, and
# create the application's extensions (RESTORE_EXTENSIONS) first when the archive has none.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
decrypt | { ${PG_RESTORE:-pg_restore} --list; cat > /dev/null; } > "$work/toc"
list_args=()
if grep -qE '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public ' "$work/toc"; then
  # Only then is a list file needed (pg_restore must be able to read this local path).
  sed -i -E 's/^([0-9]+; [0-9]+ [0-9]+ SCHEMA - public )/;\1/' "$work/toc"
  list_args=(--use-list="$work/toc")
fi
if ! grep -qE '^[0-9]+; [0-9]+ [0-9]+ EXTENSION ' "$work/toc"; then
  for ext in ${RESTORE_EXTENSIONS:-btree_gist citext pgcrypto}; do
    $PSQL "$TARGET_DATABASE_URL" -qc "CREATE EXTENSION IF NOT EXISTS $ext"
  done
fi

decrypt |
  ${PG_RESTORE:-pg_restore} --no-owner --no-privileges --exit-on-error --single-transaction \
    "${list_args[@]}" --dbname="$TARGET_DATABASE_URL"
echo "restored $(basename "$file")"
