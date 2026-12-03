#!/usr/bin/env bash
# OWASP ZAP baseline scan (open source, runs locally in Docker; no account or service needed).
# Passive only: it spiders the target and reports issues without attacking it, so it is safe to
# point at private staging. Never point it at a site you do not own.
#
#   scripts/security/zap-baseline.sh <target-url> [report-dir]
#   BYPASS_TOKEN=...   optional: Vercel protection bypass for private staging (sent as a header)
#
# Exit codes follow zap-baseline.py: 0 clean, 1 failures, 2 warnings only, 3 other error.
set -euo pipefail
target="${1:?usage: zap-baseline.sh <target-url> [report-dir]}"
out="${2:-$(pwd)/zap-report}"
mkdir -p "$out"
extra=()
if [ -n "${BYPASS_TOKEN:-}" ]; then
  extra=(-z "-config replacer.full_list(0).description=bypass -config replacer.full_list(0).enabled=true -config replacer.full_list(0).matchtype=REQ_HEADER -config replacer.full_list(0).matchstr=x-vercel-protection-bypass -config replacer.full_list(0).replacement=${BYPASS_TOKEN}")
fi
docker run --rm --network host -v "$out:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t "$target" -r report.html -J report.json -I "${extra[@]}"
echo "ZAP report: $out/report.html"
