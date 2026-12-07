set -e
cd "$(dirname "$0")/../.."
T=$(mktemp -d); mkdir -p "$T/clean" "$T/dirty"
echo '{"title":"hello","views":123}' > "$T/clean/a.json"
bash scripts/scan-secrets.sh "$T/clean" >/dev/null || { echo "false positive on clean data"; exit 1; }
for secret in 'AIza'$(printf 'a%.0s' $(seq 35)) 'sk-ant-api03-'$(printf 'b%.0s' $(seq 30)) '123456789:'$(printf 'c%.0s' $(seq 35)) 'ghp_'$(printf 'd%.0s' $(seq 36)) '"refresh_'"token"'":"1//0'$(printf 'e%.0s' $(seq 20))'"'; do
  echo "x $secret y" > "$T/dirty/f.txt"
  if bash scripts/scan-secrets.sh "$T/dirty" >/dev/null 2>&1; then echo "MISSED: ${secret:0:12}..."; exit 1; fi
done
echo "plain" > "$T/dirty/f.txt"; export YT_API_KEY=SuperSecretValue12345; echo "key=$YT_API_KEY" > "$T/dirty/f.txt"
if bash scripts/scan-secrets.sh "$T/dirty" >/dev/null 2>&1; then echo "MISSED exact secret value"; exit 1; fi
echo ok
