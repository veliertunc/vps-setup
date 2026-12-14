# Build Your Own VPS Service — Hands-On in WSL

A step-by-step course that builds a small VPS hosting platform from open-source
tools inside **WSL2 (Ubuntu)** on Windows, using nested KVM.

## Guides

| # | Guide | You will |
|---|---|---|
| 00 | [Open-source VPS tools](docs/00-open-source-vps-tools.md) | Learn the layers and the tools for each |
| 01 | [WSL lab preparation](docs/01-wsl-lab-preparation.md) | Turn Ubuntu WSL into a virtualization node |
| 02 | [KVM + libvirt + cloud-init](docs/02-kvm-libvirt-cloud-init.md) | Build a VPS by hand |
| 03 | [Incus VPS platform](docs/03-incus-vps-platform.md) | Containers, VMs, plans |
| 04 | [Customers & quotas](docs/04-multi-tenant-customers.md) | Projects, limits, SSH forwards, API tokens |
| 05 | [Web panels](docs/05-web-panels.md) | Cockpit and Incus UI |
| 06 | [Automation](docs/06-automation-provisioning.md) | One-command provisioning scripts |
| 07 | [Backups & monitoring](docs/07-backups-snapshots-monitoring.md) | Snapshots, export/import, metrics |
| 08 | [Going to production](docs/08-going-to-production.md) | Hardware, public IPs, security, billing |
| 09 | [Next.js control panel](docs/09-nextjs-control-panel.md) | A web UI on top of the scripts (`web/`) |

## Scripts

All in [`scripts/`](scripts), run from Ubuntu WSL:

```bash
cd /mnt/d/Workspace/Projects/vps-setup/scripts
./customer-create.sh bob                          # customer = restricted project + quotas
./vps-create.sh bob web1 small ~/.ssh/id_ed25519.pub   # VPS + cloud-init + SSH port
./vps-list.sh
./vps-delete.sh bob web1
./customer-delete.sh bob
```

`lab-firewall.sh` lets the VPS bridges work alongside Docker; `panel-service.sh` runs
the web panel as a systemd service; `windows/wsl-keepalive.ps1` keeps Ubuntu WSL
running so it stays up; `incus-preseed.yaml`
initializes Incus non-interactively.

## Lab layout

| Item | Value |
|---|---|
| Distro | `Ubuntu` (WSL2, systemd, mirrored networking) |
| libvirt network | `virbr0` 192.168.122.0/24 |
| Incus network | `incusbr0` 10.10.10.0/24, VPS IPs .100–.199 |
| SSH to VPS | host IP, port 2100 + last octet (2200–2299) |
| Incus API/UI | https://localhost:8443 |
| Cockpit | https://localhost:9090 |
| Next.js panel | http://127.0.0.1:3100 |

## Web panel

```bash
cd /mnt/d/Workspace/Projects/vps-setup/web
npm install && npm run build && npm start     # then open http://127.0.0.1:3100
```

See [guide 09](docs/09-nextjs-control-panel.md).
