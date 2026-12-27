#!/bin/bash
set -uo pipefail

# No-LLM gate for the Pulse collector. Windows Task Scheduler runs it every hour; it starts
# `claude -p` (the collector routine) only when a cheap check finds new work, so a quiet hour
# costs no quota. It reads only: CloudWatch (server errors), Sentry (client errors), the support
# ticket reader (feedback), Dizzy (security findings), GitHub CI runs (all 3 repos) and the
# needs-plan issues. It never moves
# a collector checkpoint. Its only GitHub writes go to the orphan branch monitor/status through
# writeStatus.ts: a heartbeat on every hourly check, and a status for a run it started that ended
# without a valid status of its own (`died`, `no-status` or `invalid-status`).
#
# Task Scheduler does not get the env from .watchers/.claude/settings.local.json, so this script
# sets GH_CONFIG_DIR itself (otherwise gh runs as the owner) and loads aws-log-reader.env.
#
# Usage: collect-gate.sh [--dry-run | --force | --check-artifact <url>]
#   --force    wake the collector now even when the checks find nothing and inside the wake gap
#              (a manual test run; still respects locks, the bot check and the night hours)
#   --dry-run  run the checks, print the reasons, start nothing and send no push. With
#              GATE_GH_CONFIG_DIR set, gh reads from that config dir instead of the bot's.
# Exit codes: 0 finished (woken or quiet); 1 stopped early (not the bot, locked, no claude).

WATCHERS="${WATCHERS_DIR:-/c/Users/66bar/Claude/second-brain/Projects/pulse/code/.watchers}"
PULSE="$(cd "$WATCHERS/.." && pwd)"
SERVER_MAIN="$PULSE/pulse--server"
SERVER_WT="$PULSE/pulse--server.wt/monitor-records"
CLIENT_MAIN="$PULSE/pulse--client"
GATE_DIR="$WATCHERS/gate"
LOG="$GATE_DIR/gate.log"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Values that change behaviour (also listed in the plan page).
MIN_WAKE_GAP_HOURS=3     # never wake the collector twice inside this gap, even if a check stays true
DRAFT_WAKE_GAP_HOURS=6   # an issue still waiting for a draft wakes the collector at most this often
RUN_TIMEOUT_MIN=90       # a collector run is killed after this long
QUIET_START_HOUR=0      # no collector wake from this local hour (Bar is asleep and cannot answer) ...
QUIET_END_HOUR=7         # ... until this local hour; work found at night waits for the morning
GUARDRAIL_REPORT_HOURS=168 # the chat guardrail counts of the last 7 days are pushed once a week
LOCK_STALE_MIN=120       # a lock file younger than this means another run is working
SENTRY_ORG="barcdevs"
SENTRY_PROJECT="pulse-client"
SERVER_REPO="BarcDevs/Pulse--server"
CLIENT_REPO="BarcDevs/Pulse--client"
CHAT_REPO="BarcDevs/Pulse--chat"

DRY_RUN=0; FORCE=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1
[ "${1:-}" = "--force" ] && FORCE=1

mkdir -p "$GATE_DIR/runs"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG"; [ "$DRY_RUN" -eq 1 ] && printf '%s\n' "$*"; return 0; }

export GH_CONFIG_DIR="${GATE_GH_CONFIG_DIR:-$WATCHERS/gh-bot}"
export GIT_TERMINAL_PROMPT=0

# shellcheck source=gate-lib.sh
source "$SCRIPT_DIR/gate-lib.sh"
fresh_lock() { [ -f "$1" ] && [ -n "$(find "$1" -mmin -"$LOCK_STALE_MIN" 2>/dev/null)" ]; }

# Run status on GitHub (branch monitor/status, see writeStatus.ts). A failure is logged, never fatal.
write_status() {
    [ "$DRY_RUN" -eq 1 ] && return 0
    ( cd "$SCRIPT_DIR/../.." && npx tsx scripts/monitor/writeStatus.ts "$@" ) >> "$LOG" 2>&1 \
        || log "status write failed: $1"
}
beat() { # woke: true|false. A quiet heartbeat goes out once per hourly check.
    if [ "$1" = "true" ] || beat_due "$GATE_DIR/last-beat.txt"; then
        write_status heartbeat collector "$1" && touch "$GATE_DIR/last-beat.txt"
    fi
}

claude_env() {
    # Unattended login: a long-lived token from `claude setup-token`, kept in an env file outside git.
    # Loaded only for the claude process; if the file or value is missing, claude uses the normal login.
    OAUTH_TOKEN="$(sed -n 's/^CLAUDE_CODE_OAUTH_TOKEN=//p' "$WATCHERS/claude-oauth.env" 2>/dev/null | tr -d '\r"')"
    if [ -n "$OAUTH_TOKEN" ]; then
        export CLAUDE_CODE_OAUTH_TOKEN="$OAUTH_TOKEN"
    else
        log "no CLAUDE_CODE_OAUTH_TOKEN in claude-oauth.env, using the normal login"
    fi
    unset OAUTH_TOKEN
    # `claude -p` leaves the Artifact tool out; the desktop entrypoint brings it back, so the routines can
    # read approved plans and publish drafts. Undocumented: recheck after a CLI update with
    # `collect-gate.sh --check-artifact`.
    export CLAUDE_CODE_ENTRYPOINT=claude-desktop
}

# Health check: same login and env as a real run; reads one artifact and publishes a private test
# page. Touches no gate state.
if [ "${1:-}" = "--check-artifact" ]; then
    [ -n "${2:-}" ] || { echo "usage: collect-gate.sh --check-artifact <artifact-url>"; exit 1; }
    claude_env
    cd "$WATCHERS" && exec timeout 10m claude -p --model sonnet "Health check, two steps, no other actions. 1) Read the artifact $2 with the Artifact tool and report its first heading and any version line. 2) Publish a private artifact from a new HTML file in your scratchpad containing only the text: gate artifact check. Report each step as OK or FAILED with the exact error, and the new URL."
fi

# --- Night: the collector does not wake between QUIET_START_HOUR and QUIET_END_HOUR (local time) ---
HOUR_NOW=$((10#$(date +%H)))
if [ "$HOUR_NOW" -ge "$QUIET_START_HOUR" ] && [ "$HOUR_NOW" -lt "$QUIET_END_HOUR" ]; then
    log "night: no wake between ${QUIET_START_HOUR}:00 and ${QUIET_END_HOUR}:00"; exit 0
fi

# --- Stop early: another run is working, or gh is not the bot --------------------------------
for LOCK in "$WATCHERS/records.lock" "$WATCHERS/client.lock" "$GATE_DIR/running.lock"; do
    if fresh_lock "$LOCK"; then log "stopped: $(basename "$LOCK") is fresh"; exit 1; fi
done
if [ "$DRY_RUN" -eq 0 ]; then
    bash "$SCRIPT_DIR/require-bot.sh" "collect gate" || exit 1
    command -v claude > /dev/null || { log "stopped: claude not on PATH"; exit 1; }
fi

node_json() { node -e "$1" 2> /dev/null; } # prints nothing on any parse failure

REASONS=()

# --- 1. Server: new error lines in CloudWatch since the collector's checkpoint ---------------
check_server_logs() {
    local state cp since_ms hit
    state="$(git -C "$SERVER_WT" rev-parse --absolute-git-dir 2> /dev/null)/monitor-checkpoint"
    if [ -f "$state" ]; then cp="$(tr -d '[:space:]' < "$state")"
    else cp="$(grep -oE '<!-- checkpoint: [^ ]+ -->' "$SERVER_WT/docs/prod-errors/index.md" 2> /dev/null | head -1 | sed -E 's/<!-- checkpoint: (.+) -->/\1/')"; fi
    [ -n "$cp" ] || { log "server logs: no checkpoint found, skipped"; return; }
    since_ms=$(node -e 'process.stdout.write(String(Date.parse(process.argv[1])))' "$cp")
    [ "$since_ms" != "NaN" ] || { log "server logs: unparseable checkpoint, skipped"; return; }
    if [ -z "${AWS_ACCESS_KEY_ID:-}" ] && [ -f "$WATCHERS/aws-log-reader.env" ]; then
        set -a; . "$WATCHERS/aws-log-reader.env"; set +a
    fi
    hit=$(MSYS_NO_PATHCONV=1 aws logs filter-log-events --region eu-central-1 --log-group-name /pulse/server-errors \
        --start-time "$since_ms" --limit 1 --query 'events[0].message' --output text 2> /dev/null) || { log "server logs: aws call failed"; return; }
    if [ -n "$hit" ] && [ "$hit" != "None" ]; then REASONS+=("server errors since $cp"); fi
}

# --- 2. Client: a production Sentry issue seen after the collector's checkpoint --------------
check_sentry() {
    local token_file="$WATCHERS/sentry-reader.env" cp_file cp body newer
    [ -r "$token_file" ] || { log "sentry: no $token_file, skipped"; return; }
    SENTRY_TOKEN="$(sed -n 's/^SENTRY_TOKEN=//p' "$token_file" | head -1 | tr -d '\r"')"
    [ -n "$SENTRY_TOKEN" ] || { log "sentry: SENTRY_TOKEN missing in $token_file, skipped"; return; }
    cp_file="$(git -C "$CLIENT_MAIN" rev-parse --absolute-git-dir 2> /dev/null)/monitor-sentry-checkpoint"
    [ -f "$cp_file" ] && cp="$(tr -d '[:space:]' < "$cp_file")" || cp="1970-01-01T00:00:00Z"
    body=$(curl -sS --max-time 30 -H "Authorization: Bearer $SENTRY_TOKEN" \
        "https://sentry.io/api/0/projects/$SENTRY_ORG/$SENTRY_PROJECT/issues/?query=is%3Aunresolved%20environment%3Aproduction&sort=date&limit=10") || { log "sentry: call failed"; return; }
    newer=$(printf '%s' "$body" | node_json 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const a=JSON.parse(s);const t=Date.parse(process.argv[1]);process.stdout.write(String(a.filter(i=>Date.parse(i.lastSeen)>t).length))})' "$cp")
    [ -n "$newer" ] || { log "sentry: unexpected response, skipped"; return; }
    [ "$newer" -gt 0 ] && REASONS+=("sentry: $newer production issue(s) seen after $cp")
}

# --- 3. Client: a feedback ticket not handled yet --------------------------------------------
check_feedback() {
    local secret_file="$WATCHERS/support-reader.env" body fresh secret
    [ -r "$secret_file" ] || { log "feedback: no secret file, skipped"; return; }
    secret="$(sed -n 's/^SUPPORT_READER_SECRET=//p' "$secret_file" | head -1 | tr -d '\r"')"
    [ -n "$secret" ] || { log "feedback: SUPPORT_READER_SECRET missing, skipped"; return; }
    # --fail: an error answer (401, 500) is a failed call, not an empty list of tickets
    body=$(curl -sS --fail --max-time 30 -H "Authorization: Bearer $secret" \
        "https://pulserehab.app/api/v2/support/claude/tickets?status=NEW&limit=50") || { log "feedback: call failed"; return; }
    fresh=$(printf '%s' "$body" | node_json 'const fs=require("fs");let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);const list=Array.isArray(r)?r:(r.data&&r.data.items||r.items||[]);const rd=f=>{try{return fs.readFileSync(f,"utf8").trim()}catch(e){return""}};const cp=Date.parse(rd(process.argv[1]))||0;const seen=new Set(rd(process.argv[2]).split(/\r?\n/).filter(Boolean));process.stdout.write(String(list.filter(t=>t.topic==="feedback"&&Date.parse(t.createdAt)>cp&&!seen.has(String(t.id))).length))})' "$WATCHERS/feedback-checkpoint.txt" "$WATCHERS/feedback-seen.txt")
    [ -n "$fresh" ] || { log "feedback: unexpected response, skipped"; return; }
    [ "$fresh" -gt 0 ] && REASONS+=("feedback: $fresh new ticket(s)")
}

# --- Security: an open Dizzy finding the collector has not filed yet ------------------------
# The collector marks a finding as seen after its issue exists; the gate only counts.
check_dizzy() {
    local fresh
    [ -f "$WATCHERS/dizzy-reader.env" ] || { log "dizzy: no dizzy-reader.env, skipped"; return; }
    fresh=$(WATCHERS_DIR="$WATCHERS" bash "$SCRIPT_DIR/dizzy-get.sh" --new 2>> "$LOG") || { log "dizzy: read failed"; return; }
    [ "$fresh" -gt 0 ] && REASONS+=("dizzy: $fresh new finding(s)")
}

# --- 4. CI: the latest completed run is red and this gate has not seen its id ----------------
check_ci() { # repo branch label
    local out id conclusion seen="$GATE_DIR/ci-seen.txt"
    out=$(latest_ci_run "$1" "$2" 2> /dev/null) || { log "ci $3: gh call failed"; return; }
    id="${out%% *}"; conclusion="${out#* }"
    [ "$conclusion" = "failure" ] || return
    touch "$seen"
    grep -qx "$3-$id" "$seen" && return
    REASONS+=("ci $3: run $id failed on $2")
    [ "$DRY_RUN" -eq 1 ] || echo "$3-$id" >> "$seen"
}

# --- 5. Issues labelled needs-plan that still wait for a draft (at most every N hours) -------
check_drafts() {
    local repo waiting=0 n stamp="$GATE_DIR/draft-wake.txt"
    gap_passed "$stamp" "$DRAFT_WAKE_GAP_HOURS" || return
    for repo in "$SERVER_REPO" "$CLIENT_REPO" "$CHAT_REPO"; do
        n=$(gh issue list --repo "$repo" --label needs-plan --state open --json number,comments \
            --jq '[.[] | select(([.comments[].body | startswith("**Draft plan for #")] | any) | not)] | length' 2> /dev/null) || { log "drafts $repo: gh call failed"; continue; }
        waiting=$(( waiting + n ))
    done
    [ "$waiting" -gt 0 ] && REASONS+=("drafts: $waiting issue(s) wait for a draft plan")
}

# Weekly push with the chat guardrail counts. It costs no quota; only an "Unusual:" line wakes the
# collector (Part C). The marker file keeps that wake pending through the wake gap.
# The matched rules stay in gate/guardrail-report.txt: the push carries counts only.
report_guardrails() {
    local report="$GATE_DIR/guardrail-report.txt" marker="$GATE_DIR/guardrail-unusual.txt" fresh
    [ -f "$marker" ] && REASONS+=("guardrails: unusual week")
    gap_passed "$report" "$GUARDRAIL_REPORT_HOURS" || return
    fresh=$(bash "$SCRIPT_DIR/guardrail-stats.sh" 7 2> /dev/null) || { log "guardrails: counts not read"; return; }
    if [ "$DRY_RUN" -eq 1 ]; then log "guardrails: report is due"; return; fi
    bash "$SCRIPT_DIR/ntfy.sh" "Pulse chat guardrails, 7 days" "$(grep -v '^Rule ' <<< "$fresh")" > /dev/null 2>&1 \
        || { log "guardrails: push failed"; return; }
    printf '%s\n' "$fresh" > "$report"
    log "guardrails: weekly report sent"
    if grep -q '^Unusual:' <<< "$fresh" && [ ! -f "$marker" ]; then
        touch "$marker"
        REASONS+=("guardrails: unusual week")
    fi
}

report_guardrails
check_server_logs
check_sentry
check_feedback
check_dizzy
check_ci "$SERVER_REPO" development server
check_ci "$CLIENT_REPO" development client
check_ci "$CHAT_REPO" main chat
check_drafts

[ "$FORCE" -eq 1 ] && REASONS+=("forced manual run")
if [ "${#REASONS[@]}" -eq 0 ]; then log "quiet: nothing new"; beat false; exit 0; fi
log "work found: ${REASONS[*]}"

if [ "$DRY_RUN" -eq 1 ]; then log "dry run: collector not started"; exit 0; fi
if [ "$FORCE" -eq 0 ] && ! gap_passed "$GATE_DIR/last-wake.txt" "$MIN_WAKE_GAP_HOURS"; then
    log "held: last wake under $MIN_WAKE_GAP_HOURS h ago"; beat false; exit 0
fi

# --- Wake the collector ----------------------------------------------------------------------
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
touch "$GATE_DIR/last-wake.txt" "$GATE_DIR/running.lock"
case " ${REASONS[*]} " in *drafts:*) touch "$GATE_DIR/draft-wake.txt" ;; esac
case " ${REASONS[*]} " in *guardrails:*) rm -f "$GATE_DIR/guardrail-unusual.txt" ;; esac
trap 'rm -f "$GATE_DIR/running.lock"' EXIT
RUN_ID="$(date +%Y%m%dT%H%M%S)-collector"
STARTED_AT="$(date +%Y-%m-%dT%H:%M:%S%:z)"
STATUS_FILE="$WATCHERS/status/collector.json"
mkdir -p "$WATCHERS/status"
PROMPT="Run the routine in $SERVER_WT/.claude/routines/pulse-collector.md. The gate woke you for: ${REASONS[*]}. Cover all three repos anyway. Status: runId $RUN_ID, startedAt $STARTED_AT, file $STATUS_FILE."
log "starting collector $RUN_ID, output in runs/$STAMP.log"
beat true
claude_env
( cd "$WATCHERS" && timeout "${RUN_TIMEOUT_MIN}m" claude -p --model sonnet "$PROMPT" ) > "$GATE_DIR/runs/$STAMP.log" 2>&1
RC=$?
log "collector finished with exit $RC"
# A run that died (timeout 124, crash, usage limit) wrote no status of its own: record it
write_status check-run collector "$RUN_ID" "$RC" "$STARTED_AT" "$STATUS_FILE"
exit 0
