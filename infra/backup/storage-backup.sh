#!/usr/bin/env bash
# Encrypted backup of uploaded files in the private Vercel Blob store (ADR-0041). Media (product,
# portfolio and storefront images) and private documents (licences, ticket attachments) are
# separate archives encrypted to SEPARATE age public keys, so the key that opens images never
# opens identity or licence documents. Writes <dir>/<kind>-<UTC timestamp>.ndjson.age and .sha256.
#
#   BLOB_READ_WRITE_TOKEN          the store's token (required)
#   STORAGE_KIND                   media | documents (required)
#   BACKUP_MEDIA_AGE_RECIPIENT     age public key for media (STORAGE_KIND=media)
#   BACKUP_DOCUMENTS_AGE_RECIPIENT age public key for documents (STORAGE_KIND=documents)
#   BACKUP_DIR                     output directory (default ./backups)
set -euo pipefail
: "${BLOB_READ_WRITE_TOKEN:?BLOB_READ_WRITE_TOKEN is required}"
here="$(cd "$(dirname "$0")" && pwd)"
case "${STORAGE_KIND:-}" in
  media) prefix='media/'; recipient="${BACKUP_MEDIA_AGE_RECIPIENT:-}" ;;
  documents) prefix='private/'; recipient="${BACKUP_DOCUMENTS_AGE_RECIPIENT:-}" ;;
  *) echo "STORAGE_KIND must be media or documents" >&2; exit 2 ;;
esac
case "$recipient" in age1*) ;; *) echo "the age public key for $STORAGE_KIND is missing" >&2; exit 2 ;; esac
dir="${BACKUP_DIR:-./backups}"
mkdir -p "$dir"
umask 077
out="$dir/$STORAGE_KIND-$(date -u +%Y%m%dT%H%M%SZ).ndjson.age"
trap 'status=$?; [ "$status" -eq 0 ] || rm -f "$out" "$out.sha256"' EXIT
# Readable bytes exist only in this pipe, never on disk.
node "$here/storage-export.mjs" "$prefix" | age --encrypt --recipient "$recipient" --output "$out"
head -c 21 "$out" | grep -q '^age-encryption.org/v1' || { echo "output is not an age file" >&2; exit 1; }
(cd "$dir" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256")
echo "$out"
