#!/bin/bash
# Helpers shared by collect-gate.sh and fixer-gate.sh (sourced, never run).

# The gates run hourly from a scheduled task, so a run lands a little before or after the
# hour. Gaps are measured in minutes with this slack, so a 3 hour gap is never read as 2.
GAP_SLACK_MIN=5
# A quiet heartbeat goes out once per hourly check
BEAT_GAP_MIN=55

minutes_since() { # file -> minutes since it was modified, a large number when missing
    [ -f "$1" ] || { echo 999999; return; }
    echo $(( ( $(date +%s) - $(date -r "$1" +%s) ) / 60 ))
}

gap_passed() { # file hours -> success when at least that many hours (less the slack) have passed
    [ "$(minutes_since "$1")" -ge $(( $2 * 60 - GAP_SLACK_MIN )) ]
}

beat_due() { # file -> success when the last quiet heartbeat is from an earlier hourly check
    [ "$(minutes_since "$1")" -ge "$BEAT_GAP_MIN" ]
}

# The newest completed run on a branch, as "<id> <conclusion>". A failed "Held release check"
# only means a release PR waits for the owner's ship-ok, so it is not CI and is skipped.
LATEST_CI_JQ='[.[] | select(.name != "Held release check")][0] | "\(.databaseId) \(.conclusion)"'
latest_ci_run() { # repo branch
    gh run list --repo "$1" --branch "$2" --status completed --limit 20 \
        --json databaseId,conclusion,name --jq "$LATEST_CI_JQ"
}
