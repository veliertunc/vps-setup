# 03 — Incus: Running a Real VPS Platform

[Incus](https://linuxcontainers.org/incus/) (Apache-2.0) is a full VPS platform in one
daemon: it manages **system containers** (LXC) and **virtual machines** (QEMU/KVM)
through one CLI and one REST API, with images, profiles, quotas, projects (tenants),
snapshots, backups and clustering.

```
              incus CLI / web UI / your billing panel
                          │  REST API (unix socket or https :8443)
                    ┌─────▼──────┐
                    │   incusd   │
                    └─┬────────┬─┘
          containers  │        │  virtual machines
            (LXC)     ▼        ▼  (QEMU + KVM)
   storage pool "default"   network "incusbr0" 10.10.10.0/24 (NAT)
```

## Container VPS vs VM VPS

| | System container (`incus launch img`) | Virtual machine (`incus launch img --vm`) |
|---|---|---|
| Kernel | Shares host kernel | Own kernel |
| Boot time | ~1 s | ~10 s |
| Overhead | Almost none — 10x density | Reserved RAM per VM |
| Customer can | Run any Linux distro, systemd, Docker (with nesting) | Run anything incl. custom kernels, Windows |
| Typical plan | Cheap "LXC VPS" | "KVM VPS" (premium) |

## Step 1 — Initialize Incus

Interactive (good to see all the questions once): `sudo incus admin init`.
Or the reproducible way, with the preseed file from this repo:

```bash
cd /mnt/d/Workspace/Projects/vps-setup
cat scripts/incus-preseed.yaml           # read it first
sudo incus admin init --preseed < scripts/incus-preseed.yaml
```

Check what was created:

```bash
incus network list          # incusbr0  10.10.10.1/24
incus storage list          # default (dir)
incus profile show default  # root disk + eth0 nic
```

> Docker conflict: if containers get no internet, run `sudo ./scripts/lab-firewall.sh install` (guide 01, step 6).

## Step 2 — Images: the VPS "OS templates"

```bash
incus remote list                         # "images" = https://images.linuxcontainers.org
incus image list images: debian/13        # browse
incus image list images: ubuntu/24.04 type=virtual-machine
```

Image variants you will use:

| Alias | Use |
|---|---|
| `images:debian/13` | Plain image |
| `images:debian/13/cloud` | Includes **cloud-init** → SSH keys, users, packages on first boot |

## Step 3 — Launch your first container VPS

```bash
incus launch images:debian/13 web1
incus list
incus exec web1 -- bash          # root shell inside the VPS (admin backdoor, not SSH)
  apt update && apt install -y nginx
  curl -s localhost | head -3
  exit
```

## Step 4 — Define plans with profiles

A **profile** is a reusable bundle of config. We'll use one profile per plan:

```bash
# Small: 1 vCPU, 512 MB RAM, 5 GB disk
incus profile create plan-small
incus profile set plan-small limits.cpu=1 limits.memory=512MiB limits.processes=1000
incus profile device add plan-small root disk path=/ pool=default size=5GiB

# Medium: 2 vCPU, 1 GB RAM, 10 GB disk
incus profile copy plan-small plan-medium
incus profile set plan-medium limits.cpu=2 limits.memory=1GiB
incus profile device set plan-medium root size=10GiB

incus profile list
```

Launch a VPS on a plan (profiles stack left → right, later ones override):

```bash
incus launch images:debian/13 vps-a --profile default --profile plan-small
incus exec vps-a -- nproc     # 1
incus exec vps-a -- free -m   # total ≈ 512
```

Change a customer's plan (upgrade) — applies live for containers:

```bash
incus profile remove vps-a plan-small
incus profile add vps-a plan-medium
incus exec vps-a -- nproc     # 2
```

> Disk `size=` is only *enforced* by storage drivers with quotas (zfs, btrfs, lvm).
> The `dir` driver in this lab records it but may not enforce it — see guide 08.

## Step 5 — Launch a VM VPS (real KVM)

```bash
incus launch images:debian/13 vm-a --vm --profile default --profile plan-medium
incus list            # wait until it shows an IPv4 address
incus exec vm-a -- uname -r      # its own kernel (works through the incus-agent)
incus console vm-a               # serial console; detach with Ctrl+a q
```

Keep RAM in mind: in a 4 GB WSL you can run about two 1 GB VMs.

## Step 6 — Everyday operations

| Action | Command |
|---|---|
| Stop / start / restart | `incus stop vps-a` / `incus start vps-a` / `incus restart vps-a` |
| Live resource usage | `incus info vps-a` |
| Change one limit | `incus config set vps-a limits.memory=768MiB` |
| See effective config | `incus config show vps-a --expanded` |
| Copy files in/out | `incus file push ./app.conf vps-a/etc/app.conf` |
| Rebuild (reinstall OS) | `incus rebuild images:debian/13 vps-a --force` |
| Rename | `incus stop vps-a && incus rename vps-a vps-b` |
| Delete | `incus delete vps-a --force` |

## Step 7 — Clean up

```bash
incus delete web1 vps-a vm-a --force
```

✅ **Checkpoint:** you initialized Incus, created plans as profiles, launched a
container VPS and a VM VPS, and upgraded a plan live.

Next: [04 — Customers, quotas and SSH access](04-multi-tenant-customers.md)
