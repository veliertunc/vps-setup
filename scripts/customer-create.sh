#!/usr/bin/env bash
# Create a customer = an isolated, restricted Incus project with quotas.
# Usage: customer-create.sh <customer> [max_instances] [max_cpu] [max_memory] [max_disk] [--api-token]
# Example: customer-create.sh bob 3 4 4GiB 30GiB --api-token
source "$(dirname "$(readlink -f "$0")")/vps-lib.sh"

[[ $# -ge 1 ]] || die "Usage: $0 <customer> [instances] [cpu] [memory] [disk] [--api-token]"
CUSTOMER=$1; shift
[[ $CUSTOMER =~ ^[a-z][a-z0-9-]{1,30}$ ]] || die "Customer name: lowercase letters, digits, dashes"
API_TOKEN=false; ARGS=()
for a in "$@"; do [[ $a == --api-token ]] && API_TOKEN=true || ARGS+=("$a"); done
MAX_INST=${ARGS[0]:-3}; MAX_CPU=${ARGS[1]:-4}; MAX_MEM=${ARGS[2]:-4GiB}; MAX_DISK=${ARGS[3]:-30GiB}
P=$(project_of "$CUSTOMER")

project_exists "$P" && die "Project $P already exists"

info "Creating project $P"
incus project create "$P" \
  -c features.images=false -c features.profiles=true -c features.storage.volumes=true

info "Quotas: $MAX_INST instances, $MAX_CPU CPU, $MAX_MEM RAM, $MAX_DISK disk"
incus project set "$P" limits.instances="$MAX_INST" limits.cpu="$MAX_CPU" \
  limits.memory="$MAX_MEM" limits.disk="$MAX_DISK" limits.processes=5000

info "Restricting project (no privileged containers, no host devices)"
incus project set "$P" restricted=true restricted.networks.access="$NETWORK" \
  restricted.snapshots=allow   # restricted projects block snapshots unless allowed

info "Creating default profile and plan profiles"
incus profile device add default root disk path=/ pool=default size=5GiB --project "$P" >/dev/null
incus profile device add default eth0 nic network="$NETWORK" name=eth0 --project "$P" >/dev/null
incus profile set default limits.cpu=1 limits.memory=512MiB limits.processes=1000 --project "$P"
for plan in "${!PLANS[@]}"; do
  read -r cpu mem disk <<<"${PLANS[$plan]}"
  incus profile create "plan-$plan" --project "$P" >/dev/null
  incus profile set "plan-$plan" limits.cpu="$cpu" limits.memory="$mem" limits.processes=1000 --project "$P"
  incus profile device add "plan-$plan" root disk path=/ pool=default size="$disk" --project "$P" >/dev/null
done

if $API_TOKEN; then
  info "Restricted API token for $CUSTOMER (give this to the customer):"
  incus config trust add "$CUSTOMER" --projects "$P" --restricted
fi

info "Done. Next: $(dirname "$0")/vps-create.sh $CUSTOMER <vps-name> small ~/.ssh/id_ed25519.pub"
