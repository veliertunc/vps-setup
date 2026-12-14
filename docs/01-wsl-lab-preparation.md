# 01 — Preparing the WSL Lab

Goal: turn your **Ubuntu** WSL distro into a mini "hosting node" that can run
KVM virtual machines and Incus containers.

```
Windows 11 (host)
└── WSL2 VM  (Ubuntu 26.04, systemd)        ← this is your "VPS node"
    ├── libvirt + KVM/QEMU   → full VMs      (guide 02)
    ├── Incus                → containers + VMs (guides 03-07)
    └── Docker (Coolify)     → already there, we must coexist with it
```

## Step 1 — Check WSL from PowerShell

```powershell
wsl -l -v
```

You should see `Ubuntu` with VERSION `2`. Everything in this course uses that distro
(your default distro is `archlinux`, so always pass `-d Ubuntu`):

```powershell
wsl -d Ubuntu
```

## Step 2 — Give WSL enough resources

Edit `C:\Users\<you>\.wslconfig`. A VPS node needs RAM: each VM you start reserves
its memory. 4 GB is the bare minimum; use 8 GB if your PC has 16 GB or more.

```ini
[wsl2]
memory=8GB
processors=4
swap=16GB
networkingMode=mirrored      # services in WSL are reachable on Windows "localhost"
nestedVirtualization=true    # exposes /dev/kvm inside WSL (default on Windows 11)

[experimental]
autoMemoryReclaim=gradual
sparseVhd=true
```

> Your current file has **two** `[wsl2]` sections and `networkingMode` twice —
> that's what produces the "duplicate key" warning each time `wsl` runs. Keep one.

Apply the changes:

```powershell
wsl --shutdown
wsl -d Ubuntu
```

## Step 3 — Verify the node can virtualize

Inside Ubuntu:

```bash
ls -l /dev/kvm                     # must exist  → hardware virtualization OK
egrep -c '(vmx|svm)' /proc/cpuinfo # > 0         → CPU virtualization flags visible
ps -p 1 -o comm=                   # "systemd"    → services can run
```

If `/dev/kvm` is missing: enable virtualization (VT-x / AMD-V) in BIOS and make sure
`nestedVirtualization=true` is set.

## Step 4 — Install the virtualization stack

```bash
sudo apt update
sudo apt install -y --no-install-recommends \
  qemu-system-x86 qemu-utils ovmf qemu-system-modules-spice \
  libvirt-daemon-system libvirt-clients virtinst cloud-image-utils dnsmasq-base \
  incus incus-client lxcfs \
  cockpit cockpit-machines
```

`lxcfs` makes `free`, `top` and `nproc` inside a container show the container's own
limits instead of the host's. systemd detects WSL as a "container" and skips lxcfs,
so remove that check once:

```bash
sudo mkdir -p /etc/systemd/system/lxcfs.service.d
printf '[Unit]\nConditionVirtualization=\n' | sudo tee /etc/systemd/system/lxcfs.service.d/wsl.conf
sudo systemctl daemon-reload && sudo systemctl restart lxcfs
systemctl is-active lxcfs      # active
```

| Package | Role |
|---|---|
| `qemu-system-x86`, `qemu-utils`, `ovmf` | The hypervisor, disk tools, UEFI firmware for VMs |
| `qemu-system-modules-spice` | Console/display module; Incus VMs fail to start without it (`There is no option group 'spice'`) |
| `libvirt-daemon-system`, `libvirt-clients`, `virtinst` | libvirt daemon, `virsh`, `virt-install` |
| `cloud-image-utils` | `cloud-localds` to build cloud-init seed disks |
| `incus`, `incus-client`, `lxcfs` | The VPS platform; per-container `/proc` views |
| `cockpit`, `cockpit-machines` | Web admin panel (guide 05) |

## Step 5 — Let your user manage VMs without sudo

```bash
sudo usermod -aG incus-admin,libvirt,kvm $USER
```

Log out and in again (`exit`, then `wsl -d Ubuntu`) and check with `id`.

> Members of `incus-admin` and `libvirt` are effectively root on the node. On a real
> server only administrators get these groups — customers never do (see guide 04).

## Step 6 — Make Docker and the VPS bridges coexist

Your WSL already runs Docker (Coolify). Docker sets the kernel's `FORWARD` policy to
**DROP**, which silently blocks internet access for VMs/containers on other
bridges (`incusbr0`, `virbr0`). Docker's documented fix is to add ACCEPT rules to
its `DOCKER-USER` chain.

The repo ships a script for this: [`scripts/lab-firewall.sh`](../scripts/lab-firewall.sh).

```bash
cd /mnt/d/Workspace/Projects/vps-setup
sudo ./scripts/lab-firewall.sh install   # adds rules now + a systemd unit for every boot
sudo iptables -S DOCKER-USER             # inspect
```

To undo: `sudo ./scripts/lab-firewall.sh remove`.

## Step 7 — Pick free ports

Coolify already uses ports 80, 443, 6001-6002, 8000 and 8080. In this course:

| Port | Service |
|---|---|
| 8443 | Incus API / Incus UI |
| 9090 | Cockpit |
| 2201-2299 | SSH into customer VPSes |

Check before using a port: `ss -ltnp | grep :8443`.

✅ **Checkpoint:** `/dev/kvm` exists, `incus version` and `virsh --version` work,
and `id` shows the `incus-admin` and `libvirt` groups.

Next: [02 — Build a VPS by hand with KVM + libvirt + cloud-init](02-kvm-libvirt-cloud-init.md)
