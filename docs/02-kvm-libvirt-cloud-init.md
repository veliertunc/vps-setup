# 02 — Build a VPS by Hand: KVM + libvirt + cloud-init

Before using a platform, build one VPS manually. Every VPS provider (DigitalOcean,
Hetzner, Proxmox, OpenStack) does exactly these five things under the hood:

```
 1. base image      2. copy-on-write disk   3. cloud-init seed     4. boot VM        5. hand out IP + SSH
 debian.qcow2  ──►  vps1.qcow2 (10G)   +    user-data (SSH key) ─► virt-install ──►  ssh admin@192.168.122.x
 (read-only)        backed by base
```

| Concept | Tool |
|---|---|
| Hypervisor | KVM (kernel) + QEMU (process per VM) |
| VM manager | libvirt (`libvirtd`, `virsh`, `virt-install`) |
| Disk images | qcow2 with a backing file (thin clones) |
| First-boot config | cloud-init |
| Network | libvirt `default` network = bridge `virbr0` + NAT + DHCP (192.168.122.0/24) |

## Step 1 — Start the libvirt network

```bash
virsh -c qemu:///system net-list --all
sudo virsh net-autostart default
sudo virsh net-start default      # "already active" is fine
```

> Tip: `export LIBVIRT_DEFAULT_URI=qemu:///system` in `~/.bashrc` so you don't need `-c`.

## Step 2 — Download a cloud image (the "template")

Cloud images are small, pre-installed OS disks with cloud-init inside.

```bash
sudo mkdir -p /var/lib/libvirt/images/base
cd /var/lib/libvirt/images/base
sudo wget -O debian-13.qcow2 \
  https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2
qemu-img info debian-13.qcow2      # ~3 GB virtual size, ~400 MB on disk
```

## Step 3 — Create the VPS disk (thin clone)

```bash
sudo qemu-img create -f qcow2 -F qcow2 \
  -b /var/lib/libvirt/images/base/debian-13.qcow2 \
  /var/lib/libvirt/images/vps1.qcow2 10G
```

`-b` = backing file. vps1's disk only stores *differences* from the template, so
creating a VPS takes milliseconds and almost no space. This is how providers
deliver a VPS in seconds.

## Step 4 — Write the cloud-init user-data

You need an SSH key (create one if you don't have it):

```bash
[ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519
```

```bash
mkdir -p ~/vps-lab && cd ~/vps-lab
cat > vps1-user-data.yaml <<EOF
#cloud-config
hostname: vps1
users:
  - name: admin
    groups: [sudo]
    shell: /bin/bash
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    lock_passwd: false      # Debian locks new users; sshd then refuses even key logins
    hashed_passwd: "*"     # "*" = no password can ever match, keys only
    ssh_authorized_keys:
      - $(cat ~/.ssh/id_ed25519.pub)
ssh_pwauth: false
package_update: true
packages: [curl, htop]
EOF
```

What each part does: create user `admin`, give it sudo, install your public key,
**disable password login** (customers get keys, not passwords), update packages.

## Step 5 — Create and boot the VM

```bash
sudo virt-install \
  --name vps1 \
  --memory 1024 --vcpus 1 \
  --disk path=/var/lib/libvirt/images/vps1.qcow2,format=qcow2,bus=virtio \
  --import \
  --osinfo detect=on,require=off \
  --network network=default,model=virtio \
  --cloud-init user-data=$HOME/vps-lab/vps1-user-data.yaml \
  --graphics none --noautoconsole
```

`--import` = boot from the existing disk (no installer). `--cloud-init` makes
virt-install build the seed ISO for you (the manual way is
`cloud-localds seed.iso user-data meta-data`).

## Step 6 — Find the IP and log in

```bash
sudo virsh domifaddr vps1          # wait ~20 s after boot; repeat until an IP shows
ssh admin@192.168.122.XX           # use the IP shown
```

Inside the VPS:

```bash
hostname; free -h; df -h /; cloud-init status
exit
```

## Step 7 — Day-2 operations (what a provider's panel buttons do)

| Panel button | Command |
|---|---|
| List servers | `sudo virsh list --all` |
| Power off / on | `sudo virsh shutdown vps1` / `sudo virsh start vps1` |
| Force off | `sudo virsh destroy vps1` (does **not** delete it) |
| Reboot | `sudo virsh reboot vps1` |
| Console (rescue) | `sudo virsh console vps1` (exit with `Ctrl+]`) |
| Resize RAM (offline) | `sudo virsh setmaxmem vps1 2G --config; sudo virsh setmem vps1 2G --config` |
| Add vCPU (offline) | `sudo virsh setvcpus vps1 2 --config --maximum; sudo virsh setvcpus vps1 2 --config` |
| Grow disk | `sudo virsh blockresize vps1 vda 20G` (running) then `growpart` inside |
| Snapshot | `sudo virsh snapshot-create-as vps1 before-upgrade` |
| Restore | `sudo virsh snapshot-revert vps1 before-upgrade` |
| Auto-start on boot | `sudo virsh autostart vps1` |
| Show config (XML) | `sudo virsh dumpxml vps1` |

## Step 8 — Delete the VPS

```bash
sudo virsh destroy vps1
sudo virsh undefine vps1 --remove-all-storage   # removes vps1.qcow2 and the seed ISO
```

The base image stays, ready for the next VPS.

## What's missing for a real service?

libvirt runs VMs perfectly, but it has **no** notion of customers, quotas, plans,
API tokens or images catalog — you would have to build all of that yourself.
That's exactly what a VPS platform adds. Next we use one.

✅ **Checkpoint:** you booted a VM from a cloud image, logged in with your SSH key,
and deleted it.

Next: [03 — Incus as a VPS platform](03-incus-vps-platform.md)
