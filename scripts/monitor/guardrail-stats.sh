#!/bin/bash
set -euo pipefail

# Prints the chat guardrail counts of the last days from production, as one
# short text report. The counts are anonymous: no user, conversation or text.
# A line that starts with "Unusual:" means a clear change from the same number
# of days before; the thresholds are at the top of the node part.
#
# Credentials: SUPPORT_READER_SECRET, loaded from
# $WATCHERS_DIR/support-reader.env (untracked, never committed) unless already
# set. It goes to curl through stdin, so it never shows in a process list.
#
# Usage: guardrail-stats.sh [days, 1 to 182, default 7]
# Exit codes: 0 report printed; anything else: the counts could not be read.

DAYS="${1:-7}"
BASE_URL="${PULSE_API_URL:-https://pulserehab.app/api/v2}"
WATCHERS_DIR="${WATCHERS_DIR:-/c/Users/66bar/Claude/second-brain/Projects/pulse/code/.watchers}"

if [ -z "${SUPPORT_READER_SECRET:-}" ]; then
    if [ ! -f "$WATCHERS_DIR/support-reader.env" ]; then
        echo "Missing $WATCHERS_DIR/support-reader.env" >&2
        exit 1
    fi
    SUPPORT_READER_SECRET=$(sed -n 's/^SUPPORT_READER_SECRET=//p' "$WATCHERS_DIR/support-reader.env" | tr -d '\r"')
fi

fetch() { # days -> the JSON answer
    printf 'Authorization: Bearer %s' "${SUPPORT_READER_SECRET:?not set in support-reader.env}" \
        | curl -sS --fail --max-time 20 -H @- "$BASE_URL/chat/claude/guardrail-stats?days=$1"
}
CURRENT=$(fetch "$DAYS")
BOTH=$(fetch "$((DAYS * 2))")

printf '%s\n%s\n' "$(tr -d '\n' <<< "$CURRENT")" "$(tr -d '\n' <<< "$BOTH")" | node -e '
// What counts as unusual, against the same number of days before
const MIN_BLOCKED = 3            // blocked model replies, and
const BLOCKED_RATE_FACTOR = 2    // at least this many times the earlier rate
const MIN_SUSPICIOUS = 5         // passed replies with suspicion 2-3, and
const SUSPICIOUS_RISE = 0.2      // their share rose by at least 20 points
const MIN_BASELINE = 20          // fewer earlier replies than this: nothing to compare the share with

const [now, both] = require("fs").readFileSync(0, "utf8").trim().split("\n")
    .map(text => JSON.parse(text).data)
const line = (label, { passed, failed }) =>
    `${label}: ${failed} failed of ${passed + failed}`
const total = list => list.reduce((sum, { count }) => sum + count, 0)
const count = data => ({
    replies: data.reply.passed + data.reply.failed,
    blocked: data.reply.failed,
    scored: total(data.passed_reply_suspicion),
    suspicious: total(data.passed_reply_suspicion.filter(({ score }) => score >= 2))
})
const share = (part, whole) => whole ? part / whole : 0
const percent = value => `${Math.round(value * 100)}%`

const week = count(now)
const sum = count(both)
const before = Object.fromEntries(Object.keys(week).map(key => [key, sum[key] - week[key]]))

const unusual = []
if (week.blocked >= MIN_BLOCKED
    && share(week.blocked, week.replies) >= BLOCKED_RATE_FACTOR * share(before.blocked, before.replies))
    unusual.push(`Unusual: ${week.blocked} of ${week.replies} model replies blocked, before ${before.blocked} of ${before.replies}`)
if (before.scored >= MIN_BASELINE && week.suspicious >= MIN_SUSPICIOUS
    && share(week.suspicious, week.scored) - share(before.suspicious, before.scored) >= SUSPICIOUS_RISE)
    unusual.push(`Unusual: suspicion 2-3 rose to ${percent(share(week.suspicious, week.scored))} from ${percent(share(before.suspicious, before.scored))}`)
if (week.replies === 0 && before.replies >= MIN_BASELINE)
    unusual.push(`Unusual: no reply was checked, before ${before.replies}`)

console.log([
    `Since ${now.since}`,
    line("Model replies", now.reply),
    line("Of them by the fallback model", now.fallback_reply),
    line("User messages", now.user_text),
    `Passed with suspicion 2-3: ${week.suspicious} of ${week.scored} (watch the trend, not a count of misses)`,
    ...unusual,
    ...now.rules.map(rule =>
        `Rule ${rule.count}x (${rule.check_type}): ${rule.rule}`)
].join("\n"))
'
