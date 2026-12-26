#!/bin/bash
set -euo pipefail

# Read-only GET against the Sentry REST API for the collector (Part B). The token stays in the
# env file; the routine never sees it or reads the file itself.
#
# Usage: sentry-get.sh "<path under api/0>"
#   e.g. sentry-get.sh "projects/barcdevs/pulse-client/issues/?query=is:unresolved%20environment:production&limit=25"
# Only paths under projects/barcdevs/ or organizations/barcdevs/ are allowed.
# Prints the response body. Exit 0 on HTTP 2xx; 1 on bad usage or a missing token; 2 on any other
# HTTP status or a network error (the status line goes to stderr, never the body).

WATCHERS="C:/Users/66bar/Claude/second-brain/Projects/pulse/code/.watchers"
PATH_ARG="${1:-}"
case "$PATH_ARG" in
    projects/barcdevs/*|organizations/barcdevs/*) ;;
    *) echo "sentry-get: path must start with projects/barcdevs/ or organizations/barcdevs/" >&2; exit 1 ;;
esac
case "$PATH_ARG" in *" "*|*"
"*) echo "sentry-get: path must not contain spaces" >&2; exit 1 ;; esac

TOKEN="$(sed -n 's/^SENTRY_TOKEN=//p' "$WATCHERS/sentry-reader.env" 2>/dev/null | tr -d '\r"')"
[ -n "$TOKEN" ] || { echo "sentry-get: no SENTRY_TOKEN in sentry-reader.env" >&2; exit 1; }

OUT="$(mktemp)"; trap 'rm -f "$OUT"' EXIT
CODE="$(curl -sS -o "$OUT" -w '%{http_code}' -H "Authorization: Bearer $TOKEN" \
    "https://sentry.io/api/0/$PATH_ARG" 2>/dev/null || echo 000)"
case "$CODE" in
    2??) cat "$OUT" ;;
    *) echo "sentry-get: HTTP $CODE" >&2; exit 2 ;;
esac
