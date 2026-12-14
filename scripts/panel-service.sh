#!/usr/bin/env bash
# Run the Next.js panel (web/) as a systemd service that starts with Ubuntu WSL.
# Usage: sudo ./panel-service.sh install [user] | uninstall | status | logs
#   user = account the panel runs as; must be in the incus-admin group
#          (default: the user who ran sudo).
set -euo pipefail

UNIT=vps-panel.service
UNIT_FILE=/etc/systemd/system/$UNIT
REPO_DIR=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
WEB_DIR=$REPO_DIR/web
PORT=${PORT:-3100}

need_root() { [[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }; }

case "${1:-status}" in
  install)
    need_root
    RUN_AS=${2:-${SUDO_USER:-}}
    [[ -n $RUN_AS && $RUN_AS != root ]] || { echo "Give the (non-root) user to run as: $0 install <user>" >&2; exit 1; }
    id -nG "$RUN_AS" | grep -qw incus-admin || { echo "$RUN_AS is not in incus-admin (guide 01, step 5)." >&2; exit 1; }
    command -v node >/dev/null || { echo "Node.js missing: sudo apt install -y nodejs npm" >&2; exit 1; }

    if [[ ! -f $WEB_DIR/.next/BUILD_ID ]]; then
      echo "==> No production build yet - building as $RUN_AS (takes a few minutes on /mnt/d)"
      sudo -u "$RUN_AS" -H bash -c "cd '$WEB_DIR' && npm install --no-fund --no-audit && npm run build"
    fi

    cat > "$UNIT_FILE" <<EOF
[Unit]
Description=VPS lab control panel (Next.js on 127.0.0.1:$PORT)
Documentation=file://$REPO_DIR/docs/09-nextjs-control-panel.md
After=network-online.target incus.service
Wants=network-online.target incus.service
# The repo lives on a Windows drive; wait until WSL has mounted it.
RequiresMountsFor=$WEB_DIR

[Service]
Type=simple
User=$RUN_AS
WorkingDirectory=$WEB_DIR
Environment=NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
ExecStart=$(command -v node) $WEB_DIR/node_modules/next/dist/bin/next start -H 127.0.0.1 -p $PORT
Restart=on-failure
RestartSec=5
# Stopping: Next.js exits at once on SIGTERM (status 143) - unless a request was in flight,
# then it never finishes shutting down. So: SIGTERM, wait up to 5 s, then SIGKILL, and
# count both endings as a clean stop instead of "failed"/"timeout".
ExecStop=/bin/sh -c 'kill -TERM \$MAINPID; for i in 1 2 3 4 5 6 7 8 9 10; do kill -0 \$MAINPID 2>/dev/null || exit 0; sleep 0.5; done; kill -KILL \$MAINPID'
SuccessExitStatus=143 SIGKILL
TimeoutStopSec=15
# Basic hardening; the panel only needs the repo, the incus socket and /tmp.
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=full

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable --now "$UNIT"
    echo "==> Enabled $UNIT (runs as $RUN_AS). Open http://127.0.0.1:$PORT"
    echo "    After changing web/ code: npm run build && sudo systemctl restart $UNIT" ;;
  uninstall)
    need_root
    systemctl disable --now "$UNIT" 2>/dev/null || true
    rm -f "$UNIT_FILE"; systemctl daemon-reload
    echo "==> Removed $UNIT" ;;
  status) systemctl status "$UNIT" --no-pager ;;
  logs)   journalctl -u "$UNIT" -n 50 --no-pager ;;
  *) echo "Usage: $0 install [user] | uninstall | status | logs"; exit 1 ;;
esac
