#!/usr/bin/env bash
# Terminate a customer: delete all VPSes, their forwards, profiles, API certificates and
# unused tokens, and the project.
# Usage: customer-delete.sh <customer> [--yes]
source "$(dirname "$(readlink -f "$0")")/vps-lib.sh"

[[ $# -ge 1 ]] || die "Usage: $0 <customer> [--yes]"
CUSTOMER=$1
P=$(project_of "$CUSTOMER")
project_exists "$P" || die "Project $P not found"

mapfile -t VPSES < <(incus list --project "$P" -c n -f csv)
echo "This permanently deletes project $P and VPSes: ${VPSES[*]:-(none)}"
if [[ ${2:-} != --yes ]]; then
  read -rp "Type the customer name to confirm: " ans
  [[ $ans == "$CUSTOMER" ]] || die "Aborted"
fi

for v in "${VPSES[@]}"; do "$(dirname "$(readlink -f "$0")")/vps-delete.sh" "$CUSTOMER" "$v"; done

for prof in $(incus profile list --project "$P" -f csv -c n); do
  [[ $prof == default ]] || incus profile delete "$prof" --project "$P"
done

for fp in $(incus config trust list -f csv -c nf | awk -F, -v n="$CUSTOMER" '$1==n {print $2}'); do
  info "Revoking API certificate $fp"
  incus config trust remove "$fp"
done

# Tokens that were issued but never used don't expire by default - revoke them too.
while incus config trust list-tokens -f csv | cut -d, -f1 | grep -qx "$CUSTOMER"; do
  info "Revoking unused API token for $CUSTOMER"
  incus config trust revoke-token "$CUSTOMER" || break
done

incus project delete "$P"
info "Customer $CUSTOMER removed."
