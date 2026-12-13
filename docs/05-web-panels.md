# 05 — Web Control Panels

Two open-source web panels, both reachable from your Windows browser because WSL
runs in **mirrored** networking mode (WSL ports appear on Windows `localhost`).

| Panel | Manages | URL |
|---|---|---|
| **Cockpit** + cockpit-machines | The host + libvirt VMs (guide 02) | https://localhost:9090 |
| **Incus UI** | Incus containers/VMs/projects (guides 03-04) | https://localhost:8443 |

## Part A — Cockpit

Cockpit is socket-activated: it starts when you connect.

```bash
sudo systemctl enable --now cockpit.socket
ss -ltn | grep 9090
```

1. Open **https://localhost:9090** in Windows (accept the self-signed certificate).
2. Log in with your **Ubuntu username and password**.
3. Click **Turn on administrative access** (sudo).
4. Explore:
   - **Overview** — CPU/RAM/disk graphs of the node.
   - **Virtual machines** — create/start/stop libvirt VMs, open the VNC/serial
     console, add disks and NICs. Re-create `vps1` from guide 02 and manage it here.
   - **Networking**, **Storage**, **Services**, **Logs**, **Terminal**.

Cockpit is an **admin** panel (one Linux user = full control). It's not meant for
customers.

## Part B — Incus UI

The web UI is served by Incus itself on `core.https_address` (`:8443`, set in
guide 03). Ubuntu doesn't package it, but the Zabbly repository (maintained by the
Incus lead developer) does, as `incus-ui-canonical`.

> Optional — this adds a third-party APT repository. Skip it if you'd rather only use
> Ubuntu packages; everything in the course also works from the CLI.

```bash
sudo mkdir -p /etc/apt/keyrings
sudo curl -fsSL https://pkgs.zabbly.com/key.asc -o /etc/apt/keyrings/zabbly.asc
cat <<EOF | sudo tee /etc/apt/sources.list.d/zabbly-incus-lts-6.0.sources
Enabled: yes
Types: deb
URIs: https://pkgs.zabbly.com/incus/lts-6.0
Suites: $(. /etc/os-release && echo ${VERSION_CODENAME})
Components: main
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/zabbly.asc
EOF
sudo apt update
sudo apt install -y incus-ui-canonical   # also upgrades incus to Zabbly's build
sudo systemctl restart incus
```

If Zabbly has no build for your Ubuntu release yet, `apt update` will say so — use
the CLI (or Cockpit) instead.

Log in with a client certificate:

1. Open **https://localhost:8443** in your browser.
2. Follow the on-screen steps: the UI generates a certificate (`incus-ui.crt`/`.pfx`).
3. Trust it on the server: `incus config trust add-certificate ~/incus-ui.crt`
   (copy the file from Windows Downloads: `/mnt/c/Users/<you>/Downloads/incus-ui.crt`).
4. Import the `.pfx` into the browser / Windows certificate store and reload.

You'll see instances, projects (switch to `customer-alice`), profiles (your plans),
networks, storage, and can open a terminal or console for any VPS.

Customers could use the same UI with a **restricted** certificate (guide 04, step 7),
but most providers put a billing panel in front instead (guide 08).

✅ **Checkpoint:** you managed a libvirt VM from Cockpit and (optionally) an Incus
VPS from the Incus UI.

Next: [06 — One-command VPS provisioning](06-automation-provisioning.md)
