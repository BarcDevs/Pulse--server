# monitor/status

Run status of the local Pulse routines (collector, server fixer, client fixer) and a heartbeat of
their hourly gates. Written only by `scripts/monitor/writeStatus.ts` on `monitor/routines`, as the
watcher bot, through the GitHub contents API.

- `status/collector.json`, `status/fixer-server.json`, `status/fixer-client.json`: the last run of each.
- `status/gates.json`: each gate's last check, at most every 6 hours or when it woke a run.

Each file holds ids, states and counts only (the repo is public): no titles, log lines or secrets.
The branch history keeps earlier runs.

This branch is never merged into `development` or `main`. Like `monitor/routines`, it is an
exception to "only main and development on the remote".
