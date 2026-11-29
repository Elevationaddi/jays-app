#!/usr/bin/env bash
# Checks an encrypted backup WITHOUT its key, so the backup job can run it (ADR-0037):
# the checksum matches, the file is a complete age or openssl envelope, and it is not suspiciously
# small. It cannot prove the contents restore: that needs the private key (restore-check.sh).
#
#   verify.sh <backup.dump.age | backup.dump.enc> [minimum bytes, default 1024]
set -euo pipefail

file="${1:?usage: verify.sh <backup.dump.age|backup.dump.enc> [min-bytes]}"
min="${2:-1024}"
[ -f "$file" ] || { echo "FAIL: $file not found" >&2; exit 1; }
[ -f "$file.sha256" ] || { echo "FAIL: no checksum file next to $file" >&2; exit 1; }
(cd "$(dirname "$file")" && sha256sum --check --quiet "$(basename "$file").sha256") ||
  { echo "FAIL: checksum does not match" >&2; exit 1; }
size="$(wc -c < "$file" | tr -d ' ')"
[ "$size" -ge "$min" ] || { echo "FAIL: only $size bytes" >&2; exit 1; }
case "$file" in
  *.age)
    head -c 21 "$file" | grep -q '^age-encryption.org/v1' ||
      { echo "FAIL: not an age file" >&2; exit 1; } ;;
  *.enc)
    head -c 8 "$file" | grep -q '^Salted__' ||
      { echo "FAIL: not an openssl salted file" >&2; exit 1; } ;;
  *) echo "FAIL: unknown backup type" >&2; exit 1 ;;
esac
echo "ok: $(basename "$file") ($size bytes, checksum matches, encrypted envelope present)"
