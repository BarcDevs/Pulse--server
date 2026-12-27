#!/bin/bash
set -uo pipefail

# Read-only GET of the open Dizzy security findings of the three Pulse repos, for the collector and
# its gate. The token stays in the env file; the routine never sees it or reads the file itself.
# The same token can also start Dizzy attack runs, so the URL is fixed here and takes no argument.
#
# Usage: dizzy-get.sh            the findings as a JSON array (collector)
#        dizzy-get.sh --new      how many of them are not in dizzy-seen.txt (gate)
# Exit 0 on success; 1 on bad usage or a missing token; 2 on any other HTTP status, a network error
# or an answer of an unexpected shape (status line to stderr, never the body). A failure is never
# reported as "no findings".

WATCHERS="${WATCHERS_DIR:-/c/Users/66bar/Claude/second-brain/Projects/pulse/code/.watchers}"
URL="https://api.dizzysecurity.com/api/v1/data/issues"

MODE="${1:-}"
[ "$#" -le 1 ] && { [ -z "$MODE" ] || [ "$MODE" = "--new" ]; } || { echo "dizzy-get: bad usage" >&2; exit 1; }

TOKEN="$(sed -n 's/^DIZZY_TOKEN=//p' "$WATCHERS/dizzy-reader.env" 2>/dev/null | head -1 | tr -d '\r"')"
[ -n "$TOKEN" ] || { echo "dizzy-get: no DIZZY_TOKEN in dizzy-reader.env" >&2; exit 1; }

OUT="$(mktemp)"; trap 'rm -f "$OUT"' EXIT
CODE="$(curl -sS --max-time 30 -o "$OUT" -w '%{http_code}' -H "Authorization: Bearer $TOKEN" "$URL" 2>/dev/null || echo 000)"
case "$CODE" in
    2??) ;;
    *) echo "dizzy-get: HTTP $CODE" >&2; exit 2 ;;
esac

SEEN=""
[ -f "$WATCHERS/dizzy-seen.txt" ] && SEEN="$(tr -d '\r' < "$WATCHERS/dizzy-seen.txt")"

# The body goes in on stdin, so no path has to be converted for node on Windows
MODE="$MODE" SEEN="$SEEN" node -e '
const repos = ["server", "client", "chat"]
const allowed = new Map(repos.map(name => [`https://github.com/barcdevs/pulse--${name}`, name]))
let input = ""
process.stdin.on("data", chunk => input += chunk).on("end", () => {
    let body
    try { body = JSON.parse(input) } catch { fail("not JSON") }
    const list = Array.isArray(body) ? body : body?.data?.issues ?? body?.issues ?? body?.data
    if (!Array.isArray(list)) fail("no issue list")
    const findings = []
    let foreign = 0
    for (const item of list) {
        const valid = /^[0-9a-f-]{8,64}$/i.test(item?.issue_id ?? "")
            && typeof item.status === "string" && typeof item.repo_url === "string"
        if (!valid) fail("unexpected issue fields")
        if (item.status.toLowerCase() !== "open") continue
        const url = item.repo_url.toLowerCase().replace(/\/+$/, "").replace(/\.git$/, "")
        const repo = allowed.get(url)
        // raw_data and the ready-made fix prompt are outside text the collector has no use for
        const { raw_data, remediation_prompt, company_id, ...details } = item
        if (repo) findings.push({ ...details, repo })
        else foreign++
    }
    if (foreign) process.stderr.write(`dizzy-get: ${foreign} open finding(s) of other repos left out\n`)
    if (process.env.MODE !== "--new") return console.log(JSON.stringify(findings))
    const seen = new Set(process.env.SEEN.split("\n").map(line => line.trim()))
    console.log(findings.filter(finding => !seen.has(finding.issue_id)).length)
})
function fail(reason) {
    process.stderr.write(`dizzy-get: unexpected answer (${reason})\n`)
    process.exit(2)
}
' < "$OUT"
