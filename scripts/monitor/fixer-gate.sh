#!/bin/bash
set -uo pipefail

# Hourly no-LLM gate for the fixer. Starts `claude -p` (the fixer routine) only when a cheap,
# read-only GitHub check finds work: an open `approved` or `small-fix` issue, a `limit-hit` issue, a legacy held fix with
# `ship-ok`, a cleared release PR inside the quiet window, a parked question with an owner `**Answer for #` comment, or an open dependabot PR.
# The fixer never plans: plans come from Claude Duet as an owner-authored `**Plan for #<n>**` comment.
#
# Usage: fixer-gate.sh server|client [--dry-run]
# Runs from .watchers/fixer, which holds the fixer's own permission file (.claude/settings.local.json).
# Sets GH_CONFIG_DIR itself (otherwise gh runs as the owner) and the Claude login token for
# unattended runs (claude-oauth.env). State and logs: .watchers/fixer/ (gate.log, runs/, last-wake-<profile>.txt).
# Its only GitHub writes go to the orphan branch monitor/status through writeStatus.ts: a heartbeat on
# every hourly check, and a status for a run that ended without a valid status of its own (`died`,
# `no-status` or `invalid-status`).

PULSE="C:/Users/66bar/Claude/work/projects/pulse"
WATCHERS="$PULSE/.watchers"
SERVER_WT="$PULSE/pulse--server.wt/monitor-records"
DIR="$WATCHERS/fixer"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

MIN_WAKE_GAP_HOURS=3     # never wake the fixer twice inside this gap for the same profile
RUN_TIMEOUT_MIN=120      # a fixer run is killed after this long
LOCK_STALE_MIN=180       # a fresh lock file means another fixer run is working

PROFILE="${1:-}"
case "$PROFILE" in
    server) REPO="BarcDevs/Pulse--server"; LOCK="$WATCHERS/records.lock" ;;
    client) REPO="BarcDevs/Pulse--client"; LOCK="$WATCHERS/client.lock" ;;
    *) echo "usage: fixer-gate.sh server|client [--dry-run]" >&2; exit 1 ;;
esac
DRY_RUN=0; [ "${2:-}" = "--dry-run" ] && DRY_RUN=1

mkdir -p "$DIR/runs"
LOG="$DIR/gate.log"
log() { printf '%s [%s] %s\n' "$(date -u +%FT%TZ)" "$PROFILE" "$*" >> "$LOG"; [ "$DRY_RUN" -eq 1 ] && printf '%s\n' "$*"; return 0; }

export GH_CONFIG_DIR="${GATE_GH_CONFIG_DIR:-$WATCHERS/gh-bot}"
export GIT_TERMINAL_PROMPT=0

# shellcheck source=gate-lib.sh
source "$SCRIPT_DIR/gate-lib.sh"
hours_since() { [ -f "$1" ] || { echo 9999; return; }; echo $(( ( $(date +%s) - $(date -r "$1" +%s) ) / 3600 )); }
fresh_lock() { [ -f "$1" ] && [ -n "$(find "$1" -mmin -"$LOCK_STALE_MIN" 2>/dev/null)" ]; }

# Run status on GitHub (branch monitor/status, see writeStatus.ts). A failure is logged, never fatal.
GATE_NAME="fixer${PROFILE^}"
write_status() {
    [ "$DRY_RUN" -eq 1 ] && return 0
    ( cd "$SCRIPT_DIR/../.." && npx tsx scripts/monitor/writeStatus.ts "$@" ) >> "$LOG" 2>&1 \
        || log "status write failed: $1"
}
beat() { # woke: true|false. A quiet heartbeat goes out once per hourly check.
    if [ "$1" = "true" ] || beat_due "$DIR/last-beat-$PROFILE.txt"; then
        write_status heartbeat "$GATE_NAME" "$1" && touch "$DIR/last-beat-$PROFILE.txt"
    fi
}

if fresh_lock "$LOCK" || fresh_lock "$DIR/running-$PROFILE.lock"; then log "stopped: a lock is fresh"; exit 1; fi
if [ "$DRY_RUN" -eq 0 ]; then
    bash "$SCRIPT_DIR/require-bot.sh" "fixer gate $PROFILE" || exit 1
    command -v claude > /dev/null || { log "stopped: claude not on PATH"; exit 1; }
fi

# --- Cheap checks (read only). REASONS lists what found work. --------------------------------
REASONS=()
count() { gh issue list --repo "$REPO" --state open --label "$1" --json number,labels --jq "$2" 2>/dev/null || echo 0; }

# approved, not parked on a question, not already failed or fixed
N=$(count approved '[.[] | select(([.labels[].name] | index("awaiting-answer") | not) and ([.labels[].name] | index("needs-human") | not))] | length')
[ "${N:-0}" -gt 0 ] && REASONS+=("approved:$N")
N=$(count small-fix '[.[] | select(([.labels[].name] | index("needs-human") | not) and ([.labels[].name] | index("awaiting-answer") | not))] | length')
[ "${N:-0}" -gt 0 ] && REASONS+=("small-fix:$N")
N=$(count limit-hit 'length'); [ "${N:-0}" -gt 0 ] && REASONS+=("limit-hit:$N")
N=$(count ship-ok 'length'); [ "${N:-0}" -gt 0 ] && REASONS+=("ship-ok:$N")
# a release PR (release/* or the legacy development head) the owner cleared, inside the quiet window
HM=$(TZ=Asia/Jerusalem date +%H%M)
if [ "$HM" -ge 0200 ] && [ "$HM" -le 0459 ]; then
    N=$(gh pr list --repo "$REPO" --state open --base main --label ship-ok --json headRefName --jq '[.[] | select(.headRefName | startswith("release/") or . == "development")] | length' 2>/dev/null || echo 0)
    [ "${N:-0}" -gt 0 ] && REASONS+=("release-cleared:$N")
fi
# parked question that already has an owner answer comment
for NUM in $(gh issue list --repo "$REPO" --state open --label awaiting-answer --json number --jq '.[].number' 2>/dev/null); do
    LAST=$(gh api "repos/$REPO/issues/$NUM/comments" --jq '[.[] | select(.user.login=="BarcDevs")] | last | .body // ""' 2>/dev/null | head -c 40)
    case "$LAST" in '**Answer for #'*) REASONS+=("answer:#$NUM") ;; esac
done
N=$(gh pr list --repo "$REPO" --state open --author "app/dependabot" --json number --jq 'length' 2>/dev/null || echo 0)
[ "${N:-0}" -gt 0 ] && REASONS+=("dependabot:$N")

if [ ${#REASONS[@]} -eq 0 ]; then log "quiet: nothing for the fixer"; beat false; exit 0; fi
log "work found: ${REASONS[*]}"
if [ "$DRY_RUN" -eq 1 ]; then log "dry run: fixer not started"; exit 0; fi
if [ "$(hours_since "$DIR/last-wake-$PROFILE.txt")" -lt "$MIN_WAKE_GAP_HOURS" ]; then log "skipped: woke less than ${MIN_WAKE_GAP_HOURS}h ago"; beat false; exit 0; fi

# --- Wake the fixer --------------------------------------------------------------------------
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
touch "$DIR/last-wake-$PROFILE.txt" "$DIR/running-$PROFILE.lock"
trap 'rm -f "$DIR/running-$PROFILE.lock"' EXIT
RUN_ID="$(date +%Y%m%dT%H%M%S)-fixer-$PROFILE"
STARTED_AT="$(date +%Y-%m-%dT%H:%M:%S%:z)"
STATUS_FILE="$WATCHERS/status/fixer-$PROFILE.json"
mkdir -p "$WATCHERS/status"
PROMPT="Run the routine in $SERVER_WT/.claude/routines/prod-error-fixer.md. profile: $PROFILE. The gate woke you for: ${REASONS[*]}. Status: runId $RUN_ID, startedAt $STARTED_AT, file $STATUS_FILE."
OAUTH_TOKEN="$(sed -n 's/^CLAUDE_CODE_OAUTH_TOKEN=//p' "$WATCHERS/claude-oauth.env" 2>/dev/null | tr -d '\r"')"
if [ -n "$OAUTH_TOKEN" ]; then export CLAUDE_CODE_OAUTH_TOKEN="$OAUTH_TOKEN"; else log "no CLAUDE_CODE_OAUTH_TOKEN in claude-oauth.env, using the normal login"; fi
unset OAUTH_TOKEN
# `claude -p` leaves the Artifact tool out; the desktop entrypoint brings it back, so the routines can
# read approved plans and publish drafts. Undocumented: recheck after a CLI update with
# `collect-gate.sh --check-artifact`.
export CLAUDE_CODE_ENTRYPOINT=claude-desktop
log "starting fixer $RUN_ID, output in runs/$PROFILE-$STAMP.log"
beat true
( cd "$DIR" && timeout "${RUN_TIMEOUT_MIN}m" claude -p --model sonnet "$PROMPT" ) > "$DIR/runs/$PROFILE-$STAMP.log" 2>&1
RC=$?
log "fixer finished with exit $RC"
# A run that died (timeout 124, crash, usage limit) wrote no status of its own: record it
write_status check-run "fixer-$PROFILE" "$RUN_ID" "$RC" "$STARTED_AT" "$STATUS_FILE"
exit 0
