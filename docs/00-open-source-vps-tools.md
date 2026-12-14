# 00 — Open-Source Tools for Building a VPS Service

A "VPS service" is several layers stacked on top of each other. You don't need one
giant product: you pick one open-source tool per layer.

```
┌──────────────────────────────────────────────────────────────┐
│ 7. Billing / customer portal   Paymenter, FOSSBilling          │
│ 6. Control panel / web UI      Proxmox UI, Incus UI, Cockpit,  │
│                                Convoy, Xen Orchestra           │
│ 5. Automation / API            Incus API, libvirt API,         │
│                                OpenTofu, Ansible, cloud-init   │
│ 4. Networking & security       Linux bridge, OVN, Open vSwitch,│
│                                nftables, WireGuard, CrowdSec   │
│ 3. Storage                     ZFS, Btrfs, LVM-thin, Ceph      │
│ 2. Orchestration               Incus, libvirt, Proxmox VE,     │
│                                OpenNebula, CloudStack, OpenStack│
│ 1. Hypervisor                  KVM/QEMU, Xen, LXC (containers) │
└──────────────────────────────────────────────────────────────┘
```

## 1. Hypervisors (the thing that actually runs the VPS)

| Tool | License | What it is | Use it when |
|---|---|---|---|
| **KVM + QEMU** | GPLv2 | Linux kernel hypervisor + device emulator. Powers almost every modern cloud. | Always — it is the default engine under everything below. |
| **Xen** | GPLv2 | Type-1 hypervisor (used by early AWS). | You run XCP-ng. |
| **LXC** | LGPL | System containers: a full Linux userland sharing the host kernel. Very dense, very cheap. | Cheap "Linux-only" VPS plans. |

## 2. Orchestration / VPS platforms

| Tool | License | Strengths | Weaknesses | Size |
|---|---|---|---|---|
| **Incus** (community fork of LXD) | Apache-2.0 | Containers **and** VMs with one CLI/REST API, projects (= tenants), per-tenant quotas, restricted client certificates, clustering, snapshots, images server. | Smaller ecosystem than Proxmox. | 1 → ~50 hosts |
| **libvirt** (+ `virsh`, `virt-install`) | LGPL | The standard low-level VM manager on Linux. Everything speaks it. | No multi-tenancy or quotas; you build them yourself. | 1 host |
| **Proxmox VE** | AGPLv3 | Most popular self-hosted virtualization platform. Web UI, KVM + LXC, ZFS/Ceph, clustering, backups. | Wants to be the whole OS (bare metal). Cannot run in WSL. | 1 → ~30 hosts |
| **OpenNebula** | Apache-2.0 | Lightweight private cloud, multi-tenant, self-service portal (Sunstone/FireEdge). | Smaller community. | 2 → hundreds |
| **Apache CloudStack** | Apache-2.0 | Full IaaS cloud used by real hosting providers; accounts, domains, billing hooks. | Heavier to run. | 10 → thousands |
| **OpenStack** | Apache-2.0 | The "build your own AWS" toolkit (Nova, Neutron, Cinder...). | Very complex; a team to operate. | 50+ hosts |
| **Harvester** | Apache-2.0 | HCI on Kubernetes + KubeVirt. | Heavy (needs 3 beefy nodes). | 3+ hosts |
| **XCP-ng + Xen Orchestra** | GPLv2 / AGPLv3 | Xen-based alternative to VMware. | Xen instead of KVM. | 1 → many |

## 3. Storage

| Tool | License | Why |
|---|---|---|
| **ZFS** | CDDL | Snapshots, compression, quotas, send/receive replication. Best choice for single-host VPS nodes. |
| **Btrfs** | GPL | Built into Linux, snapshots and quotas. |
| **LVM-thin** | GPL | Thin-provisioned block devices; simple and fast. |
| **Ceph** | LGPL | Distributed storage so VPSes can live-migrate between hosts. |

## 4. Networking & security

| Tool | Purpose |
|---|---|
| **Linux bridge / nftables** | Default NAT/bridged networking for VPSes, firewall rules. |
| **OVN / Open vSwitch** | Virtual private networks per customer (SDN). Incus and OpenStack use OVN. |
| **WireGuard** | Secure admin access and private links between hosts. |
| **dnsmasq / PowerDNS** | DHCP + DNS for VPS (reverse DNS, hostnames). |
| **CrowdSec / fail2ban** | Block brute-force attacks against the host and VPSes. |
| **Caddy / Nginx / HAProxy** | Reverse proxy with automatic TLS for panels and APIs. |

## 5. Provisioning & automation

| Tool | License | Purpose |
|---|---|---|
| **cloud-init** | Apache-2.0/GPLv3 | Configures a fresh VPS on first boot: hostname, users, SSH keys, packages. Industry standard. |
| **OpenTofu** | MPL-2.0 | Open-source Terraform fork. Providers exist for Incus, libvirt, Proxmox. |
| **Ansible** | GPLv3 | Configure hosts and guests. |
| **distrobuilder** | Apache-2.0 | Build your own Incus/LXC images ("templates"). |

## 6. Control panels / web UIs

| Tool | License | Notes |
|---|---|---|
| **Proxmox web UI** | AGPLv3 | Built into Proxmox VE. |
| **Incus UI** | GPLv3 | Web UI served by Incus itself (package `incus-ui-canonical` from the Zabbly repo). |
| **Cockpit + cockpit-machines** | LGPL | Lightweight server admin web UI, manages libvirt VMs. |
| **Convoy** | MIT | Customer-facing VPS panel on top of Proxmox. |
| **Xen Orchestra** | AGPLv3 | Web UI for XCP-ng. |
| **OpenNebula FireEdge / CloudStack UI** | Apache-2.0 | Built-in self-service portals. |

## 7. Billing & customer portals

| Tool | License | Notes |
|---|---|---|
| **Paymenter** | MIT | Modern hosting billing panel; has Proxmox/Convoy extensions. |
| **FOSSBilling** | Apache-2.0 | Community fork of BoxBilling; invoices, orders, support tickets. |

> Not open source (you'll see them on hosting forums): Virtualizor, SolusVM, VirtFusion,
> WHMCS, HostBill. Avoid if you want a fully open stack.

## 8. Backup & monitoring

| Tool | Purpose |
|---|---|
| **Proxmox Backup Server** (AGPLv3) | Deduplicated, incremental VM backups. |
| **restic / BorgBackup** | Encrypted, deduplicated file backups. |
| **Prometheus + Grafana** | Metrics (Incus exposes a Prometheus endpoint natively). |
| **Uptime Kuma** | Simple uptime checks and status page. |
| **Zabbix** | Classic all-in-one monitoring. |

---

## What we will build in this course (inside WSL)

WSL2 is a VM itself, but your kernel exposes `/dev/kvm` (nested virtualization),
so we can run **real** KVM virtual machines and Incus containers inside it.

| Guide | Stack | What you learn |
|---|---|---|
| [01](01-wsl-lab-preparation.md) | WSL2 + systemd | Prepare Ubuntu WSL, nested KVM, avoid Docker firewall conflicts |
| [02](02-kvm-libvirt-cloud-init.md) | KVM, QEMU, libvirt, cloud-init | Build a VPS "by hand" — the foundation of every platform |
| [03](03-incus-vps-platform.md) | Incus | Run a real VPS platform: containers, VMs, plans, images |
| [04](04-multi-tenant-customers.md) | Incus projects, proxy devices, trust tokens | Customers, quotas, SSH access, customer API access |
| [05](05-web-panels.md) | Cockpit, Incus UI | Web control panels |
| [06](06-automation-provisioning.md) | Bash + Incus API, cloud-init | One-command VPS provisioning |
| [07](07-backups-snapshots-monitoring.md) | Incus snapshots/export, metrics | Backups, restore, monitoring |
| [08](08-going-to-production.md) | Proxmox / Incus on bare metal, Paymenter | Moving from the lab to a real hosting business |
| [09](09-nextjs-control-panel.md) | Next.js + Incus REST API | Your own web control panel for the scripts |

**Why Incus for the main lab?** It is the only full VPS platform (multi-tenant,
quotas, API, containers + VMs) that runs happily inside WSL. Proxmox VE needs to be
installed as the operating system of a bare-metal machine, so it is covered in
guide 08 instead.
