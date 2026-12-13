# 06 — One-Command VPS Provisioning

Guides 03-04 were manual. A VPS business needs this to happen **automatically** when
an order is paid. This guide uses the scripts in [`scripts/`](../scripts) — read
them; they are short and every line maps to a command you already ran by hand.

| Script | Does |
|---|---|
| `vps-lib.sh` | Settings (network, IP range, plans, public IP) + helpers |
| `customer-create.sh` | Project + quotas + restrictions + plan profiles (+ API token) |
| `vps-create.sh` | Pick free IP → launch with plan + cloud-init → open SSH port → wait for boot |
| `vps-list.sh` | All VPSes with plan, IP and SSH port |
| `vps-delete.sh` | Remove SSH forward + delete VPS |
| `customer-delete.sh` | Terminate a customer completely |

```
order paid ──► customer-create.sh bob ──► vps-create.sh bob web1 small key.pub ──► email "ssh -p 2202 bob@host"
```

## Step 1 — Configure

Defaults live at the top of [`scripts/vps-lib.sh`](../scripts/vps-lib.sh). Override
with environment variables, e.g. on a real server:

```bash
export PUBLIC_IP=203.0.113.10     # your server's public IP
```

Plans:

| Plan | vCPU | RAM | Disk |
|---|---|---|---|
| small | 1 | 512 MiB | 5 GiB |
| medium | 2 | 1 GiB | 10 GiB |
| large | 4 | 2 GiB | 20 GiB |

## Step 2 — Onboard a customer

```bash
cd /mnt/d/Workspace/Projects/vps-setup/scripts
./customer-create.sh bob 2 4 4GiB 30GiB     # max 2 VPS, 4 vCPU, 4 GiB RAM, 30 GiB disk
incus project show customer-bob
```

## Step 3 — Provision a VPS

```bash
./vps-create.sh bob web1 small ~/.ssh/id_ed25519.pub
```

Output ends with something like:

```
VPS ready
  Customer : bob   (project customer-bob)
  Name     : web1
  Plan     : small  (1 / 512MiB / 5GiB)
  Private  : 10.10.10.100
  SSH      : ssh -p 2200 bob@192.168.1.4
```

Log in with the printed command. A VM instead of a container:

```bash
./vps-create.sh bob db1 medium ~/.ssh/id_ed25519.pub --vm
```

Other OS: `--image images:ubuntu/24.04/cloud`, `--image images:rockylinux/9/cloud`.

## Step 4 — Watch the quota protect you

Bob bought 2 instances. A third one fails, and nothing is left half-created:

```bash
./vps-create.sh bob web3 small ~/.ssh/id_ed25519.pub   # Error: ... limits.instances
./vps-list.sh bob
```

## Step 5 — Terminate

```bash
./vps-delete.sh bob web1
./customer-delete.sh bob            # asks you to type "bob" to confirm
```

## Step 6 — Going further: the REST API

The CLI is just a client for the Incus REST API. A billing panel calls the same API:

```bash
incus query /1.0/instances?recursion=1\&project=customer-bob | head -40
incus query -X POST /1.0/instances?project=customer-bob --data '{
  "name": "api-vps", "source": {"type": "image", "alias": "debian/13",
  "server": "https://images.linuxcontainers.org", "protocol": "simplestreams"},
  "profiles": ["default", "plan-small"]}'
```

Remote clients use `https://<host>:8443` with a trusted client certificate.
Infrastructure-as-code alternative: the OpenTofu/Terraform provider
[`lxc/incus`](https://registry.terraform.io/providers/lxc/incus/latest).

✅ **Checkpoint:** one command creates a ready-to-use VPS with SSH access.

Next: [07 — Backups, snapshots and monitoring](07-backups-snapshots-monitoring.md)
