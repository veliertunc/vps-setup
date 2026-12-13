#!/usr/bin/env bash
# Let traffic from the VPS bridges (incusbr0, virbr0) pass Docker's FORWARD=DROP policy.
# Usage: sudo ./lab-firewall.sh apply|remove|install|uninstall|status
set -euo pipefail

BRIDGES=(incusbr0 virbr0)
UNIT=/etc/systemd/system/vps-lab-firewall.service
TARGET=/usr/local/sbin/vps-lab-firewall

rules() { # $1 = -I (insert) or -D (delete)
  local op=$1 br
  for br in "${BRIDGES[@]}"; do
    for rule in "-i $br -j ACCEPT" "-o $br -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT"; do
      # shellcheck disable=SC2086
      if iptables -C DOCKER-USER $rule 2>/dev/null; then
        [[ $op == -D ]] && iptables -D DOCKER-USER $rule
      else
        [[ $op == -I ]] && iptables -I DOCKER-USER $rule
      fi
    done
  done
}

need_chain() {
  iptables -L DOCKER-USER -n >/dev/null 2>&1 || { echo "No DOCKER-USER chain (Docker not running?) - nothing to do."; exit 0; }
}

case "${1:-status}" in
  apply)   need_chain; rules -I; echo "Rules applied." ;;
  remove)  need_chain; rules -D; echo "Rules removed." ;;
  install)
    install -m 0755 "$(readlink -f "$0")" "$TARGET"
    cat > "$UNIT" <<EOF
[Unit]
Description=Allow VPS lab bridges through Docker's firewall
After=docker.service incus.service libvirtd.service
Wants=docker.service

[Service]
Type=oneshot
ExecStart=$TARGET apply
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable --now vps-lab-firewall.service
    echo "Installed and enabled vps-lab-firewall.service" ;;
  uninstall)
    systemctl disable --now vps-lab-firewall.service 2>/dev/null || true
    rm -f "$UNIT" "$TARGET"; systemctl daemon-reload
    need_chain; rules -D; echo "Uninstalled." ;;
  status)  iptables -S DOCKER-USER ;;
  *) echo "Usage: $0 apply|remove|install|uninstall|status"; exit 1 ;;
esac
