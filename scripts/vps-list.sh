#!/usr/bin/env bash
# List every customer VPS with plan, IP and SSH port.
# Usage: vps-list.sh [customer]
source "$(dirname "$(readlink -f "$0")")/vps-lib.sh"

if [[ $# -eq 1 ]]; then
  SCOPE=(--project "$(project_of "$1")")
else
  SCOPE=(--all-projects)
fi
incus list "${SCOPE[@]}" -c en4tsl \
  -c user.plan:PLAN -c user.ssh-port:SSH_PORT 2>/dev/null \
  || incus list "${SCOPE[@]}"
echo "SSH host: $PUBLIC_IP"
