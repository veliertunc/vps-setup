# 08 — From WSL Lab to a Real VPS Business

The lab taught you every moving part. Here is what changes on real hardware.

## 1. Hardware & where to host it

| Option | Notes |
|---|---|
| Dedicated server (Hetzner, OVH, Leaseweb...) | Cheapest start. Rent 1 server + an extra IPv4 subnet (/29 or /28). |
| Colocation | Your own hardware in a datacenter. Later stage. |
| Home lab | Fine for learning; not for paying customers (residential IP, no SLA). |

Minimum sensible node: 8+ cores, 64 GB RAM, 2× NVMe in mirror, ECC RAM.

## 2. Choose the platform

| If you want... | Use |
|---|---|
| What you learned here, CLI/API-driven, containers + VMs | **Incus** on Debian/Ubuntu bare metal (install from Zabbly packages for the newest LTS) |
| The most popular point-and-click platform, big community | **Proxmox VE** (install from its ISO) + **Convoy** customer panel |
| Many hosts, self-service, multi-datacenter | **OpenNebula** or **Apache CloudStack** |

Both Incus and Proxmox cluster 3+ nodes for live migration (with Ceph storage).

## 3. Storage: replace `dir`

```bash
# Incus on a dedicated disk/partition with ZFS (real quotas, fast snapshots/backups)
sudo apt install zfsutils-linux
incus storage create fast zfs source=/dev/nvme1n1
incus profile device set default root pool=fast
```

Disk `size=` limits are now enforced, snapshots are instant, and
`incus export --optimized-storage` uses `zfs send`.

## 4. Networking: real public IPs

The lab used NAT + port forwards. Customers usually expect **their own public IPv4
and an IPv6 /64**. Options with Incus:

- **Routed NIC**: `incus config device add vps1 eth0 nic nictype=routed ipv4.address=203.0.113.20 parent=eth0`
  — the cleanest way to give a VPS a public IP from your extra subnet.
- **Network forwards** on extra IPs (what you did, but with `PUBLIC_IP` = a real IP).
- **OVN** networks for private customer networks and floating IPs at scale.

Also required: reverse DNS (PTR) for every IP (mail delivery), and anti-spoofing
(Incus sets `security.mac_filtering`/`ipv4_filtering` for you with `nictype=routed`;
for bridged NICs enable them explicitly).

## 5. Security checklist

- [ ] Host SSH: keys only, no root login, non-standard port or VPN-only (WireGuard).
- [ ] Host firewall: only 22/8443/your panel open; 8443 restricted to your panel's IP.
- [ ] Every customer project has `restricted=true` and limits set.
- [ ] Customers never get `incus-admin`, `libvirt`, `sudo` on the **host**.
- [ ] Unattended security updates on the host (`unattended-upgrades`).
- [ ] CrowdSec or fail2ban on the host.
- [ ] Abuse handling: outbound port 25 blocked by default, rate limits, a process for
      abuse reports (your upstream provider will forward them to you).
- [ ] Off-site, encrypted, **tested** backups.

## 6. Billing and the customer portal

You need: product catalog, checkout, invoices, recurring payments, suspend on
non-payment, support tickets, and a "create VPS" hook. Open-source choices:

| Tool | Integration |
|---|---|
| **Paymenter** (MIT) | Extensions for Proxmox/Convoy; write a small extension that calls your Incus API (the logic of `vps-create.sh`). |
| **FOSSBilling** (Apache-2.0) | Write a server-manager module calling the Incus or Proxmox API. |

Hook mapping (this is all your scripts already do):

| Billing event | Action |
|---|---|
| Order paid | `customer-create.sh` (first order) + `vps-create.sh` |
| Upgrade | swap plan profile (`incus profile remove/add`) |
| Invoice overdue | `incus stop --all --project customer-x` |
| Cancelled | `customer-delete.sh` |
| "Reinstall OS" button | `incus rebuild` |

## 7. Legal / business

Terms of Service + Acceptable Use Policy, privacy policy (GDPR/KVKK if you have EU
or Turkish customers), invoicing/tax registration, an SLA you can actually meet.

## Suggested path

1. Rent one dedicated server; install Debian + Incus + ZFS (repeat guides 03-07).
2. Get a /29 of extra IPs; switch to routed NICs.
3. Put Paymenter in front; connect it to your provisioning logic.
4. Add monitoring + off-site backups before taking the first paying customer.
5. Grow to a 3-node cluster when one server is ~60% full.

Next: [09 — Your own control panel (Next.js)](09-nextjs-control-panel.md)
