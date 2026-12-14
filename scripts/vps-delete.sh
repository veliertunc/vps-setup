#!/usr/bin/env bash
# Delete a customer's VPS and its SSH port forward.
# Usage: vps-delete.sh <customer> <vps-name>
source "$(dirname "$(readlink -f "$0")")/vps-lib.sh"

[[ $# -eq 2 ]] || die "Usage: $0 <customer> <vps-name>"
CUSTOMER=$1 NAME=$2
P=$(project_of "$CUSTOMER")

PORT=$(incus config get "$NAME" user.ssh-port --project "$P") || die "VPS $NAME not found in $P"
if [[ -n $PORT ]]; then
  info "Removing SSH forward $PUBLIC_IP:$PORT"
  incus network forward port remove "$NETWORK" "$PUBLIC_IP" tcp "$PORT" 2>/dev/null || true
fi
info "Deleting $NAME"
incus delete "$NAME" --project "$P" --force
info "Done."
