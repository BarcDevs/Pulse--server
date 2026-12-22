#!/usr/bin/env bash
# Gate for merging a dependabot PR that touches .github/workflows (Duet review, 2026-12-20).
# usage: dependabot-workflow-check.sh <owner/repo> <pr>
# exit 0 = safe to merge on GitHub; exit 1 = leave to the owner (reason on stdout).
# All three must hold: real dependabot author, only `uses:` lines changed, owner is actions/, github/ or aws-actions/.
set -uo pipefail
repo="$1"; pr="$2"
no() { echo "not auto-mergeable: $1"; exit 1; }

meta=$(gh api "repos/$repo/pulls/$pr" --jq '[.user.login,.user.type,.head.ref]|@tsv') || no "cannot read PR"
IFS=$'\t' read -r login utype head <<<"$meta"
[ "$login" = "dependabot[bot]" ] && [ "$utype" = "Bot" ] || no "author is $login ($utype), not dependabot[bot]"
case "$head" in dependabot/github_actions/*) ;; *) no "head branch $head is not a dependabot github_actions branch";; esac

files=$(gh api "repos/$repo/pulls/$pr/files" --paginate --jq '.[].filename') || no "cannot read files"
[ -n "$files" ] || no "no files"
while IFS= read -r f; do
  case "$f" in .github/workflows/*) ;; *) no "touches $f";; esac
done <<<"$files"

diff=$(gh api "repos/$repo/pulls/$pr" -H "Accept: application/vnd.github.diff") || no "cannot read diff"
changed=$(printf '%s\n' "$diff" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)')
[ -n "$changed" ] || no "empty diff"
while IFS= read -r line; do
  printf '%s\n' "$line" | grep -qE '^[+-][[:space:]]*(-[[:space:]]+)?uses:[[:space:]]+[^[:space:]]+@' || no "changes a line that is not a uses: line"
  owner=$(printf '%s\n' "$line" | sed -E 's/^[+-][[:space:]]*(-[[:space:]]+)?uses:[[:space:]]+([^\/@[:space:]]+)\/.*/\2/')
  case "$owner" in actions|github|aws-actions) ;; *) no "action owner $owner is not actions/, github/ or aws-actions/";; esac
done <<<"$changed"
echo "ok"
exit 0
