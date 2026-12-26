#!/bin/bash
set -euo pipefail

# Read-only GET of support tickets for the collector (feedback step). The secret stays in the env
# file; the routine never sees it or reads the file itself.
#
# Usage: support-get.sh [cursor]
# Fetches NEW tickets, 50 per page; pass the previous page's nextCursor to get the next page.
# Prints the JSON body. Exit 0 on HTTP 2xx; 1 on bad usage or a missing secret; 2 on any other
# HTTP status (401 included) or a network error (status line to stderr, never the body).

WATCHERS="C:/Users/66bar/Claude/second-brain/Projects/pulse/code/.watchers"
CURSOR="${1:-}"
case "$CURSOR" in *[!A-Za-z0-9_=.-]*) echo "support-get: bad cursor" >&2; exit 1 ;; esac

SECRET="$(sed -n 's/^SUPPORT_READER_SECRET=//p' "$WATCHERS/support-reader.env" 2>/dev/null | tr -d '\r"')"
[ -n "$SECRET" ] || { echo "support-get: no SUPPORT_READER_SECRET in support-reader.env" >&2; exit 1; }

URL="https://pulserehab.app/api/v2/support/claude/tickets?status=NEW&limit=50"
[ -z "$CURSOR" ] || URL="$URL&cursor=$CURSOR"

OUT="$(mktemp)"; trap 'rm -f "$OUT"' EXIT
CODE="$(curl -sS -o "$OUT" -w '%{http_code}' -H "Authorization: Bearer $SECRET" "$URL" 2>/dev/null || echo 000)"
case "$CODE" in
    2??) cat "$OUT" ;;
    *) echo "support-get: HTTP $CODE" >&2; exit 2 ;;
esac
