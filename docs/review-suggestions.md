# Review Suggestions Log

Non-blocking findings from review agents that were not fixed in the change they were found in. Nothing
here blocked a merge; the log exists so a later focused pass can fix them in one go. Rule: `CLAUDE.md`
§ "Review Suggestions Log".

- Newest row at the bottom. One row per finding, short summary only (no exploit paths, secrets or log data).
- Severity as the review agent reported it: `LOW`, `MEDIUM`, `INFO`. HIGH/CRITICAL never land here.
- Status: `open` until fixed, then `done (<commit hash>)`. Keep done rows; they show what was handled.

| Date | Severity | File | Suggestion | Found in | Status |
|---|---|---|---|---|---|
