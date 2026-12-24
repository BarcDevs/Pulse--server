#!/bin/bash
# Helpers shared by collect-gate.sh and fixer-gate.sh (sourced, never run).

# A quiet heartbeat goes out once per hourly check
BEAT_GAP_MIN=55

minutes_since() { # file -> minutes since it was modified, a large number when missing
    [ -f "$1" ] || { echo 999999; return; }
    echo $(( ( $(date +%s) - $(date -r "$1" +%s) ) / 60 ))
}

beat_due() { # file -> success when the last quiet heartbeat is from an earlier hourly check
    [ "$(minutes_since "$1")" -ge "$BEAT_GAP_MIN" ]
}
