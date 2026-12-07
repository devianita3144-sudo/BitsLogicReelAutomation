#!/usr/bin/env bash
# Commits data/ back to the "agent-data" branch (retries once if another run pushed first).
set -euo pipefail
BRANCH="${DATA_BRANCH:-agent-data}"
cd data
git add -A
if git diff --cached --quiet; then echo "no state changes to save"; exit 0; fi
git commit --quiet -m "agent state $(date -u +%Y-%m-%dT%H:%MZ)"
for i in 1 2 3; do
  git push --quiet origin "HEAD:$BRANCH" && { echo "state saved"; exit 0; }
  git pull --quiet --rebase origin "$BRANCH" || true
done
echo "could not push state" >&2; exit 1
