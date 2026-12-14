#!/usr/bin/env bash
# Provision a VPS for a customer: fixed private IP, plan limits, cloud-init user + SSH key,
# public SSH port forward. This is what a billing panel calls after an order is paid.
#
# Usage: vps-create.sh <customer> <vps-name> <plan> <ssh-pubkey-file> [--vm] [--image IMAGE]
# Example: vps-create.sh bob web1 small ~/.ssh/id_ed25519.pub
source "$(dirname "$(readlink -f "$0")")/vps-lib.sh"

[[ $# -ge 4 ]] || die "Usage: $0 <customer> <vps-name> <plan: ${!PLANS[*]}> <ssh-pubkey-file> [--vm] [--image IMAGE]"
CUSTOMER=$1 NAME=$2 PLAN=$3 KEYFILE=$4; shift 4
TYPE_FLAG=() IMAGE=$DEFAULT_IMAGE
while [[ $# -gt 0 ]]; do
  case $1 in
    --vm) TYPE_FLAG=(--vm) ;;
    --image) IMAGE=$2; shift ;;
    *) die "Unknown option $1" ;;
  esac
  shift
done

P=$(project_of "$CUSTOMER")
project_exists "$P" || die "Customer project $P not found (run customer-create.sh first)"
[[ -n ${PLANS[$PLAN]:-} ]] || die "Unknown plan '$PLAN' (choose: ${!PLANS[*]})"
[[ -r $KEYFILE ]] || die "Cannot read SSH public key $KEYFILE"
grep -qE '^(ssh-(ed25519|rsa)|ecdsa-sha2-)' "$KEYFILE" || die "$KEYFILE is not an SSH public key"
[[ $NAME =~ ^[a-z][a-z0-9-]{0,40}$ ]] || die "VPS name: lowercase letters, digits, dashes"

IP=$(next_free_ip)
PORT=$(ssh_port_for_ip "$IP")
USERDATA=$(cat <<EOF
#cloud-config
hostname: $NAME
users:
  - name: $CUSTOMER
    groups: [sudo]
    shell: /bin/bash
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    lock_passwd: false      # Debian locks new users; sshd then refuses even key logins
    hashed_passwd: "*"     # "*" = no password can ever match, keys only
    ssh_authorized_keys:
      - $(head -1 "$KEYFILE")
ssh_pwauth: false
package_update: true
packages: [openssh-server]
EOF
)

incus info "$NAME" --project "$P" >/dev/null 2>&1 && die "VPS $NAME already exists in $P"
# Instance names double as DNS names on the shared bridge, so they must be unique node-wide.
incus list --all-projects -f csv -c n | grep -qx "$NAME" \
  && die "The name '$NAME' is already used by another customer's VPS on this node - pick another"

info "Launching $NAME ($PLAN, ${TYPE_FLAG[*]:-container}) for $CUSTOMER at $IP"
if ! incus launch "$IMAGE" "$NAME" "${TYPE_FLAG[@]}" --project "$P" \
  --profile default --profile "plan-$PLAN" \
  -d "eth0,ipv4.address=$IP" \
  -c cloud-init.user-data="$USERDATA" \
  -c user.customer="$CUSTOMER" -c user.plan="$PLAN" -c user.ssh-port="$PORT"; then
  # `launch` = create + start; if the start failed, don't leave a half-made VPS behind.
  incus delete "$NAME" --project "$P" --force 2>/dev/null || true
  die "Launch failed - nothing was created"
fi

info "Publishing SSH: $PUBLIC_IP:$PORT -> $IP:22"
ensure_forward
incus network forward port add "$NETWORK" "$PUBLIC_IP" tcp "$PORT" "$IP" 22 \
  --description "$P/$NAME ssh"

info "Waiting for cloud-init (first boot)..."
for _ in $(seq 1 60); do
  incus exec "$NAME" --project "$P" -- cloud-init status --wait >/dev/null 2>&1 && break
  sleep 3     # VMs need a few seconds before the agent answers
done

cat <<EOF

VPS ready
  Customer : $CUSTOMER   (project $P)
  Name     : $NAME
  Plan     : $PLAN  (${PLANS[$PLAN]// / / })
  Private  : $IP
  SSH      : ssh -p $PORT $CUSTOMER@$PUBLIC_IP
EOF
