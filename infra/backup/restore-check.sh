#!/usr/bin/env bash
# Monthly restore check of a REAL backup (ADR-0037). Run on the founder's computer, where the age
# private key is kept: it restores the backup into a scratch database, checks it, then drops it.
# Nothing is uploaded anywhere.
#
#   restore-check.sh <backup.dump.age>
#   ADMIN_URL                 a local PostgreSQL server (same major version as the server), e.g.
#                             postgresql://postgres:postgres@localhost:5432/postgres
#   BACKUP_AGE_IDENTITY_FILE  the age private key
set -euo pipefail

file="${1:?usage: restore-check.sh <backup.dump.age>}"
: "${ADMIN_URL:?ADMIN_URL is required (a local PostgreSQL server)}"
here="$(cd "$(dirname "$0")" && pwd)"
PSQL="${PSQL:-psql}"
scratch="jays_restore_check_$$"
target="${ADMIN_URL%/*}/$scratch"
trap '$PSQL "$ADMIN_URL" -qc "DROP DATABASE IF EXISTS $scratch" >/dev/null 2>&1 || true' EXIT

"$here/verify.sh" "$file"
$PSQL "$ADMIN_URL" -qc "CREATE DATABASE $scratch"
TARGET_DATABASE_URL="$target" "$here/restore.sh" "$file"
"$here/check-restored.sh" "$target"
echo "restore check passed: $(basename "$file")"
