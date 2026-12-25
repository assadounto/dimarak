#!/usr/bin/env bash
# Simulate a protected release without a Docker daemon or any network.
set -euo pipefail
cd "$(dirname "$0")/.."
source server/deploy-replicas.sh
work=$(mktemp -d)
pending=$work
active="$work/active.yml"
project=fixture
host_port=13001
trace="$work/events"
trap 'rm -f "$work/active.yml" "$work/handoff.yml" "$work/events" "$work/handoff" "$work/proxy-touched" "$work/previous.yml" "$work/previous.caddy" "$work/site" "$work/rollback.sh" "$work/compose.restore"; rmdir "$work"' EXIT
cat > "$active" <<'YAML'
services:
  app:
    image: fixture:current
    ports:
      - "127.0.0.1:13001:3000"
YAML
check_vps_port(){ return 0; }
compose(){ shift; echo "compose $*" >> "$trace"; }
route_replicas(){ echo "route ${1:-primary}" >> "$trace"; }
health_on_port(){ echo "check $1" >> "$trace"; [[ $1 != "$fail" ]]; }
sleep(){ :; }
check_cancelled(){ [[ $fail != cancel ]]; }
run_case(){
  local fail=$1
  replica_ports=("$host_port")
  : > "$trace"
  protected_handoff
}
run_case none
grep -q '127.0.0.1:20000:3000' "$work/handoff.yml"
[[ $(cat "$trace") == 'compose config --quiet
compose up -d --no-deps app_2
check 20000
route 0
compose up -d --no-deps app
check 13001
route primary
check 13001
compose up -d --no-recreate --remove-orphans' ]]
for failure in 20000 13001 cancel; do
  set +e
  (set -e; run_case "$failure")
  rc=$?
  set -e
  [[ $rc != 0 ]]
  if [[ $failure == 13001 ]]; then
    grep -q 'route 0' "$trace"
    ! grep -q 'route primary' "$trace" || exit 1
  else
    ! grep -q 'route ' "$trace" || exit 1
  fi
  ! grep -q 'remove-orphans' "$trace" || exit 1
done
echo 'Handoff sequencing, failed candidate, failed primary and cancellation passed'

# Load only the production recovery function. All filesystem paths use the fixture.
sed -n '/^rollback() {$/,/^}$/p' server/deploy-remote.sh > "$work/rollback.sh"
source "$work/rollback.sh"
domain=example.test
site="$work/site"
directory=$work
write_proxy_config(){ echo "proxy $(cat "$site")" >> "$trace"; }
clear_pending(){ echo "cleared" >> "$trace"; }
echo old > "$pending/previous.yml"
echo original > "$pending/previous.caddy"
echo candidate > "$site"
: > "$trace"
fail=13001
if rollback; then exit 1; fi
[[ $(cat "$site") == candidate && $(cat "$trace") == 'compose up -d --no-deps app
check 13001' ]]
: > "$trace"
fail=none
rollback
[[ $(cat "$active") == old && $(cat "$trace") == 'compose up -d --no-deps app
check 13001
proxy original
compose up -d --no-recreate --remove-orphans
cleared' ]]
echo 'Recovery keeps candidate until the original is healthy and proxy restored'
