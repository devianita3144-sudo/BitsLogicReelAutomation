#!/usr/bin/env bash
# Fails (exit 1) if anything that looks like a secret is inside the folders that get published (artifacts) or committed (agent-data branch).
# Usage: bash scripts/scan-secrets.sh <dir> [<dir>...]   (also checks the exact values of any secret environment variables that are set)
set -u
PATTERNS='sk-ant-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|ya29\.[0-9A-Za-z_-]{20,}|1//[0-9A-Za-z_-]{30,}|[0-9]{8,10}:[A-Za-z0-9_-]{35}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|"refresh_token" *: *"[^"]{10,}"'
bad=0
for d in "$@"; do
  [ -d "$d" ] || continue
  if grep -rIlE --exclude-dir=.git --exclude-dir=node_modules -e "$PATTERNS" "$d" 2>/dev/null | sed 's/^/SECRET-LIKE TEXT in: /'; then :; fi
  if [ -n "$(grep -rIlE --exclude-dir=.git --exclude-dir=node_modules -e "$PATTERNS" "$d" 2>/dev/null)" ]; then bad=1; fi
  for v in ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN YT_API_KEY YT_CLIENT_SECRET YT_REFRESH_TOKEN TELEGRAM_BOT_TOKEN TELEGRAM_CHAT_ID; do
    val="${!v:-}"
    if [ "${#val}" -ge 8 ] && grep -rIlF --exclude-dir=.git --exclude-dir=node_modules -e "$val" "$d" >/dev/null 2>&1; then echo "VALUE OF $v found in $d"; bad=1; fi
  done
done
[ "$bad" = 0 ] && echo "secret scan: clean ($*)" || { echo "secret scan: FAILED, nothing will be uploaded or saved"; exit 1; }
