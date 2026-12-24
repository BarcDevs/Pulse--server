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
