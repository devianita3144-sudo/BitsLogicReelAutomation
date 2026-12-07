#!/usr/bin/env bash
# Restores data/ (hook bank, content map, lessons, run states, approvals) from the "agent-data" branch.
# data/ is its own tiny git repo, so the code branch stays clean. REMOTE_URL is set by the workflow.
set -euo pipefail
: "${REMOTE_URL:?REMOTE_URL not set}"
BRANCH="${DATA_BRANCH:-agent-data}"
rm -rf data
if git ls-remote --exit-code --heads "$REMOTE_URL" "$BRANCH" >/dev/null 2>&1; then
  git clone --quiet --depth 1 --branch "$BRANCH" --single-branch "$REMOTE_URL" data
else
  mkdir -p data && git -C data init --quiet -b "$BRANCH" && git -C data remote add origin "$REMOTE_URL"
  echo "agent-data branch did not exist: starting with empty state"
fi
# Secrets and bulky/ephemeral files must never be committed (this branch may be public if the repo is).
printf 'youtube-token.json\nmcp-browser.json\nresearch-shots/\n*.mp4\n.env\n' > data/.gitignore
# Comment drafts contain other people's comments: keep them out of a PUBLIC repo's state branch.
[ "${REPO_PRIVATE:-false}" = "true" ] || echo 'reply-drafts.json' >> data/.gitignore
git -C data config user.name "content-agent[bot]"
git -C data config user.email "content-agent@users.noreply.github.com"
