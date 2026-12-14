# Shared settings and helpers for the vps-*.sh / customer-*.sh scripts. Source, don't run.
set -euo pipefail

NETWORK=${NETWORK:-incusbr0}
SUBNET_PREFIX=${SUBNET_PREFIX:-10.10.10}       # VPS IPs: $SUBNET_PREFIX.100 - .199
IP_FIRST=${IP_FIRST:-100}
IP_LAST=${IP_LAST:-199}
SSH_PORT_BASE=${SSH_PORT_BASE:-2100}           # SSH port = base + last octet (10.10.10.101 -> 2201)
DEFAULT_IMAGE=${DEFAULT_IMAGE:-images:debian/13/cloud}
# Public address the forwards listen on: real public IP in production, eth0 IP in the lab.
PUBLIC_IP=${PUBLIC_IP:-$(ip -4 -o addr show eth0 | awk '{print $4}' | cut -d/ -f1 | head -1)}

# Plans: name -> "cpu memory disk"
declare -A PLANS=(
  [small]="1 512MiB 5GiB"
  [medium]="2 1GiB 10GiB"
  [large]="4 2GiB 20GiB"
)

# Several incus commands (project create, profile create, launch, forward create) read YAML
# from stdin when it is not a terminal; from cron or a web panel that would hang forever.
incus() { command incus "$@" </dev/null; }

die()  { echo "ERROR: $*" >&2; exit 1; }
info() { echo "==> $*"; }

project_of() { echo "customer-$1"; }

project_exists() { incus project show "$1" >/dev/null 2>&1; }

# Ensure the network forward for PUBLIC_IP exists.
ensure_forward() {
  incus network forward show "$NETWORK" "$PUBLIC_IP" >/dev/null 2>&1 \
    || incus network forward create "$NETWORK" "$PUBLIC_IP" >/dev/null
}

# Print the first unused IP in the VPS range.
# `incus network list-leases` only shows one project, so read the static addresses of
# every instance in every project, plus the dynamic leases and the SSH ports in use.
next_free_ip() {
  local used n
  used=$(
    incus query "/1.0/instances?recursion=1&all-projects=true" \
      | grep -oE '"ipv4\.address": *"[0-9.]+"' | grep -oE '[0-9.]+"$' | tr -d '"'
    incus network list-leases "$NETWORK" -f csv | cut -d, -f3
    incus network forward show "$NETWORK" "$PUBLIC_IP" 2>/dev/null \
      | grep -oE 'target_address: *[0-9.]+' | grep -oE '[0-9.]+$'
  )
  for ((n = IP_FIRST; n <= IP_LAST; n++)); do
    grep -qx "$SUBNET_PREFIX.$n" <<<"$used" || { echo "$SUBNET_PREFIX.$n"; return; }
  done
  die "No free IP left in $SUBNET_PREFIX.$IP_FIRST-$IP_LAST"
}

ssh_port_for_ip() { echo $((SSH_PORT_BASE + ${1##*.})); }
