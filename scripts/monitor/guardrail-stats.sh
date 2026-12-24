#!/bin/bash
set -euo pipefail

# Prints the chat guardrail counts of the last days from production, as one
# short text report. The counts are anonymous: no user, conversation or text.
#
# Credentials: SUPPORT_READER_SECRET, loaded from
# $WATCHERS_DIR/support-reader.env (untracked, never committed) unless already
# set. It goes to curl through stdin, so it never shows in a process list.
#
# Usage: guardrail-stats.sh [days, 1 to 365, default 7]
# Exit codes: 0 report printed; anything else: the counts could not be read.

DAYS="${1:-7}"
BASE_URL="${PULSE_API_URL:-https://pulserehab.app/api/v2}"
WATCHERS_DIR="${WATCHERS_DIR:-/c/Users/66bar/Claude/work/projects/pulse/.watchers}"

if [ -z "${SUPPORT_READER_SECRET:-}" ]; then
    if [ ! -f "$WATCHERS_DIR/support-reader.env" ]; then
        echo "Missing $WATCHERS_DIR/support-reader.env" >&2
        exit 1
    fi
    SUPPORT_READER_SECRET=$(sed -n 's/^SUPPORT_READER_SECRET=//p' "$WATCHERS_DIR/support-reader.env" | tr -d '\r"')
fi

RESPONSE=$(printf 'Authorization: Bearer %s' "${SUPPORT_READER_SECRET:?not set in support-reader.env}" \
    | curl -sS --fail --max-time 20 -H @- "$BASE_URL/chat/claude/guardrail-stats?days=$DAYS")

printf '%s' "$RESPONSE" | node -e '
const { data } = JSON.parse(require("fs").readFileSync(0, "utf8"))
const line = (label, { passed, failed }) =>
    `${label}: ${failed} failed of ${passed + failed}`
const suspicion = data.passed_reply_suspicion
const total = list => list.reduce((sum, { count }) => sum + count, 0)
const suspicious = total(suspicion.filter(({ score }) => score >= 2))
console.log([
    `Since ${data.since}`,
    line("Model replies", data.reply),
    line("Of them by the fallback model", data.fallback_reply),
    line("User messages", data.user_text),
    `Passed with suspicion 2-3: ${suspicious} of ${total(suspicion)} (watch the trend, not a count of misses)`,
    ...data.rules.map(rule =>
        `Rule ${rule.count}x (${rule.check_type}): ${rule.rule}`)
].join("\n"))
'
