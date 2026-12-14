#!/usr/bin/env bash
# One-screen health check of the WSL lab: everything the panel and the VPS scripts need.
# Usage: ./lab-status.sh [user]   (user = who runs the panel; default: you / who ran sudo)
# Runs without root; with sudo it also checks the Docker firewall rules.
# Exit status 1 if anything needs fixing; each failed line says which command fixes it.
REPO_DIR=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
RUN_AS=${1:-${SUDO_USER:-$(id -un)}}
PORT=${PORT:-3100}
FAIL=0

if [[ -t 1 ]]; then G=$'\e[32m' R=$'\e[31m' Y=$'\e[33m' D=$'\e[2m' N=$'\e[0m'; else G= R= Y= D= N=; fi
ok()   { printf '  %s✓%s %-30s %s%s%s\n' "$G" "$N" "$1" "$D" "$2" "$N"; }
bad()  { printf '  %s✗%s %-30s %s\n' "$R" "$N" "$1" "$2"; FAIL=1; }
warn() { printf '  %s!%s %-30s %s\n' "$Y" "$N" "$1" "$2"; }
unit_state() { systemctl is-active "$1" 2>/dev/null; }
as_user() { if [[ $(id -un) == "$RUN_AS" ]]; then "$@"; else sudo -u "$RUN_AS" "$@"; fi; }
# Root-only checks: as root, or via sudo if that needs no password; otherwise skipped.
as_root() { if [[ $EUID -eq 0 ]]; then "$@"; elif sudo -n true 2>/dev/null; then sudo "$@"; else return 99; fi; }

echo "Ubuntu WSL lab — $(hostname), kernel $(uname -r)"
echo "System"
[[ $(ps -p 1 -o comm=) == systemd ]] && ok "systemd" "PID 1" \
  || bad "systemd" "not running as PID 1 — set [boot] systemd=true in /etc/wsl.conf (guide 01)"
[[ -e /dev/kvm ]] && ok "/dev/kvm" "KVM VMs available" \
  || warn "/dev/kvm" "missing — containers work, VMs need nestedVirtualization=true (guide 01)"
id -nG "$RUN_AS" 2>/dev/null | grep -qw incus-admin && ok "$RUN_AS in incus-admin" \
  || bad "$RUN_AS in incus-admin" "sudo usermod -aG incus-admin $RUN_AS, then wsl --terminate Ubuntu"

echo "Services"
for u in incus lxcfs vps-lab-firewall vps-panel docker; do
  s=$(unit_state "$u")
  if [[ $s == active ]]; then ok "$u" "active"; continue; fi
  case $u in
    docker)           [[ -z $(systemctl list-unit-files docker.service --no-legend 2>/dev/null) ]] \
                        && { ok "$u" "not installed (optional)"; continue; } ;;
  esac
  case $u in
    incus)            bad "$u" "${s:-missing} — sudo systemctl start incus" ;;
    lxcfs)            bad "$u" "${s:-missing} — see guide 01 (lxcfs WSL drop-in)" ;;
    vps-lab-firewall) bad "$u" "${s:-missing} — npm run firewall:install" ;;
    vps-panel)        bad "$u" "${s:-missing} — npm run panel:start (or panel:install)" ;;
    docker)           warn "$u" "$s" ;;
  esac
done

echo "Incus"
if out=$(as_user incus query /1.0 </dev/null 2>&1); then
  ver=$(grep -o '"server_version": *"[^"]*"' <<<"$out" | cut -d'"' -f4)
  n=$(as_user incus list --all-projects -f csv -c n </dev/null 2>/dev/null | grep -c .)
  ok "API as $RUN_AS" "Incus $ver, $n instance(s)"
else
  bad "API as $RUN_AS" "$(tail -1 <<<"$out")"
fi
if [[ $(unit_state docker) == active ]]; then
  as_root iptables -C DOCKER-USER -i incusbr0 -j ACCEPT 2>/dev/null; rc=$?
  case $rc in
    0)  ok "Docker firewall rules" "incusbr0 allowed" ;;
    99) warn "Docker firewall rules" "not checked (needs root): npm run firewall:status" ;;
    *)  bad "Docker firewall rules" "VPSes have no internet — npm run firewall:apply" ;;
  esac
fi

echo "Panel (web/)"
WEB=$REPO_DIR/web
if [[ -d $WEB/node_modules/@next ]]; then
  if ls -d "$WEB"/node_modules/@next/swc-win32-* >/dev/null 2>&1 && ! ls -d "$WEB"/node_modules/@next/swc-linux-* >/dev/null 2>&1; then
    bad "dependencies" "installed from Windows — npm run setup (reinstalls inside WSL)"
  else ok "dependencies" "installed for Linux"; fi
else bad "dependencies" "missing — npm run setup"; fi
[[ -f $WEB/.next/BUILD_ID ]] && ok "production build" "built $(date -r "$WEB/.next/BUILD_ID" '+%F %H:%M')" \
  || bad "production build" "missing — npm run panel:build"
# If the service is running, give a freshly (re)started Next.js up to ~30 s to answer.
retry=(); [[ $(unit_state vps-panel) == active ]] && retry=(--retry 15 --retry-delay 2 --retry-connrefused)
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 40 "${retry[@]}" "http://127.0.0.1:$PORT/" || true)
if [[ $code == 200 ]]; then ok "http://127.0.0.1:$PORT" "HTTP 200"
elif [[ $(unit_state vps-panel) != active ]]; then bad "http://127.0.0.1:$PORT" "no answer — the panel service is stopped"
else bad "http://127.0.0.1:$PORT" "HTTP ${code:-none} — npm run panel:logs"; fi

exit $FAIL
