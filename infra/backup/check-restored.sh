#!/usr/bin/env bash
# Proves a restored copy is complete and consistent. Used by drill.sh and restore-check.sh.
#
#   check-restored.sh <restored database url> [source database url]
# With a source: the exact row count of every table and the migration list must match.
# Without one (a backup restored on its own): the copy must have tables, rows and migrations.
# Both: the ledger is balanced and the append-only triggers are present.
set -euo pipefail

target="${1:?usage: check-restored.sh <restored-url> [source-url]}"
source="${2:-}"
PSQL="${PSQL:-psql}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

counts() {
  $PSQL "$1" -tAc "
    SELECT string_agg(t || '=' || n, E'\n' ORDER BY t) FROM (
      SELECT table_name AS t,
             (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text AS n
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE') s"
}
check() {
  local label="$1" sql="$2" want="$3" got
  got="$($PSQL "$target" -tAc "$sql")"
  if [ "$got" != "$want" ]; then echo "FAIL: $label (got $got, want $want)" >&2; exit 1; fi
  echo "ok: $label"
}

counts "$target" > "$work/restored.txt"
if [ -n "$source" ]; then
  counts "$source" > "$work/source.txt"
  if ! diff -u "$work/source.txt" "$work/restored.txt"; then
    echo "FAIL: row counts differ" >&2
    exit 1
  fi
  echo "tables compared: $(wc -l < "$work/source.txt")"
  migrations="$($PSQL "$source" -tAc "SELECT string_agg(name, ',' ORDER BY name) FROM schema_migrations")"
  check "migrations match" "SELECT string_agg(name, ',' ORDER BY name) FROM schema_migrations" "$migrations"
else
  check "tables present" "SELECT count(*) > 50 FROM information_schema.tables WHERE table_schema = 'public'" "t"
  check "migrations present" "SELECT count(*) > 0 FROM schema_migrations" "t"
  check "accounts present" "SELECT count(*) > 0 FROM users" "t"
  echo "tables restored: $(wc -l < "$work/restored.txt")"
fi
check "ledger balanced" "SELECT count(*) FROM (SELECT transaction_id FROM ledger_entries GROUP BY transaction_id HAVING sum(debit_fils) <> sum(credit_fils)) t" "0"
check "append-only triggers present" "SELECT count(*) > 0 FROM pg_trigger WHERE tgname LIKE '%append_only%'" "t"
