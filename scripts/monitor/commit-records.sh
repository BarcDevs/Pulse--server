#!/bin/bash
set -euo pipefail

# Commits the collector's records on the local branch monitor/records. Never pushes, never amends,
# never skips hooks. Quiet run (nothing changed): does nothing and exits 0.
#
# Usage: commit-records.sh server|client
# Server: flushes the live checkpoint into docs/prod-errors/index.md first, commits docs/prod-errors.
# Client: commits docs/sentry-errors.

ROOT="C:/Users/66bar/Claude/second-brain/Projects/pulse/code"
case "${1:-}" in
    server)
        WT="$ROOT/pulse--server.wt/monitor-records"; DIR="docs/prod-errors"
        MSG="docs(prod-errors): monitor records" ;;
    client)
        WT="$ROOT/pulse--client.wt/monitor-records"; DIR="docs/sentry-errors"
        MSG="docs(sentry-errors): monitor records" ;;
    *) echo "usage: commit-records.sh server|client" >&2; exit 1 ;;
esac

[ "$(git -C "$WT" branch --show-current)" = "monitor/records" ] \
    || { echo "commit-records: $WT is not on monitor/records" >&2; exit 1; }
[ -n "$(git -C "$WT" status --short)" ] || { echo "quiet: nothing to commit"; exit 0; }

if [ "$1" = "server" ]; then
    ( cd "$ROOT/pulse--server" && npx tsx "$WT/scripts/monitor/checkpoint.ts" flush )
fi
git -C "$WT" add "$DIR"
git -C "$WT" commit -m "$MSG" -- "$DIR"
