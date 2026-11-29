#!/usr/bin/env bash
# Restore drill (T12): back up the source, restore it into a scratch database, and prove the
# copy is complete and consistent. Run in CI on every change and on a schedule in production.
#
#   DATABASE_URL   source database (required)
#   ADMIN_URL      a database on the same server used to create/drop the scratch database
#                  (default: DATABASE_URL with the database name replaced by "postgres")
#   PG_DUMP, PG_RESTORE, PSQL   client commands matching the server's major version
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
here="$(cd "$(dirname "$0")" && pwd)"
PSQL="${PSQL:-psql}"
base="${DATABASE_URL%/*}"
admin="${ADMIN_URL:-$base/postgres}"
scratch="jays_restore_drill_$$"
target="$base/$scratch"
work="$(mktemp -d)"
trap '$PSQL "$admin" -qc "DROP DATABASE IF EXISTS $scratch" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

# Throwaway keys: the drill tests encryption and decryption, not key custody. With
# DRILL_ENCRYPTION=age (default when age is installed) it uses a fresh age key pair, as ADR-0037
# proposes; otherwise the openssl passphrase mode.
mode="${DRILL_ENCRYPTION:-$(command -v age >/dev/null 2>&1 && echo age || echo openssl)}"
if [ "$mode" = age ]; then
  age-keygen -o "$work/identity" 2>/dev/null
  export BACKUP_AGE_RECIPIENT="$(age-keygen -y "$work/identity")"
  export BACKUP_AGE_IDENTITY_FILE="$work/identity"
else
  openssl rand -hex 32 > "$work/passphrase"
  export BACKUP_PASSPHRASE_FILE="$work/passphrase"
fi
echo "encryption: $mode"

file="$(BACKUP_DIR="$work" "$here/backup.sh")"
echo "backup: $(basename "$file") ($(du -h "$file" | cut -f1))"
$PSQL "$admin" -qc "CREATE DATABASE $scratch"
TARGET_DATABASE_URL="$target" "$here/restore.sh" "$file"

# Exact row counts, migrations, a balanced ledger and the append-only triggers.
"$here/check-restored.sh" "$target" "$DATABASE_URL"
"$here/verify.sh" "$file"
echo "restore drill passed"
