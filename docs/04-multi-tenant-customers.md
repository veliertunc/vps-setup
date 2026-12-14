# 04 — Customers: Projects, Quotas, SSH Access and API Access

So far you're the only user. A VPS *service* needs:

1. **Isolation** — customer A can't see or touch customer B's servers.
2. **Quotas** — a customer can't use more than they pay for.
3. **Safety** — a customer can't escape to the host (no privileged containers).
4. **Access** — customers reach their VPS over SSH, and optionally the API.

Incus maps this directly:

| Business concept | Incus feature |
|---|---|
| Customer account | **Project** (`customer-alice`) |
| What they paid for | Project **limits** (`limits.instances`, `limits.cpu`, `limits.memory`, `limits.disk`) |
| Safe defaults | Project **restrictions** (`restricted=true`) |
| Plans | **Profiles** copied into the project |
| Public SSH port | **Network forward** host-IP:22xx → VPS:22 |
| Customer API key | **Restricted client certificate** (trust token) |

## Step 1 — Create the customer project

```bash
incus project create customer-alice \
  -c features.images=false \
  -c features.profiles=true \
  -c features.storage.volumes=true
```

- `features.images=false` → shares the admin's image cache (no re-download per customer).
- `features.profiles=true` → the customer has their own profiles (they can't edit yours).

## Step 2 — Set quotas (what the customer bought)

```bash
incus project set customer-alice \
  limits.instances=3 \
  limits.cpu=4 \
  limits.memory=4GiB \
  limits.disk=30GiB \
  limits.processes=5000
```

## Step 3 — Lock it down

```bash
incus project set customer-alice restricted=true
incus project set customer-alice restricted.networks.access=incusbr0
incus project set customer-alice restricted.snapshots=allow   # blocked by default in restricted projects
```

`restricted=true` blocks privileged containers, container nesting, raw
QEMU/LXC config, host-path disks, GPU/USB passthrough and host-listening proxy
devices — everything that could give a customer root on your node.

## Step 4 — Give the project its default profile and plans

A new project's `default` profile is empty, and when limits are set **every**
instance must declare each limited resource itself (CPU, memory, processes and
root disk size) — otherwise Incus refuses with
`Instance ... has no "limits.processes" config`. So:

```bash
P=customer-alice
incus profile device add default root disk path=/ pool=default size=5GiB --project $P
incus profile device add default eth0 nic network=incusbr0 name=eth0 --project $P
incus profile set default limits.cpu=1 limits.memory=512MiB limits.processes=1000 --project $P

# Copy your plans from guide 03 into the customer's project
incus profile copy plan-small  plan-small  --target-project $P
incus profile copy plan-medium plan-medium --target-project $P
incus profile list --project $P
```

## Step 5 — Create the customer's VPS (with cloud-init + fixed IP)

```bash
cat > /tmp/alice-user-data.yaml <<EOF
#cloud-config
users:
  - name: alice
    groups: [sudo]
    shell: /bin/bash
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    lock_passwd: false      # Debian locks new users; sshd then refuses even key logins
    hashed_passwd: "*"     # "*" = no password can ever match, keys only
    ssh_authorized_keys:
      - $(cat ~/.ssh/id_ed25519.pub)
ssh_pwauth: false
packages: [openssh-server]
EOF

incus launch images:debian/13/cloud alice-vps1 --project customer-alice \
  --profile default --profile plan-small \
  -d eth0,ipv4.address=10.10.10.101 \
  -c cloud-init.user-data="$(cat /tmp/alice-user-data.yaml)"

incus list --project customer-alice
incus exec alice-vps1 --project customer-alice -- cloud-init status --wait
```

(In real life the SSH key is the one the customer pasted in your order form.)

> Instance names are also DNS names on the shared `incusbr0` bridge, so they must be
> unique **across all projects**: if Bob already has `web1`, Alice's `web1` fails with
> `Instance DNS name "web1" already used on network`. Real providers use generated
> IDs (`vps-10234`) or prefix names with the customer.

Try to exceed the quota — this is your billing protection working:

```bash
incus launch images:debian/13 too-big --project customer-alice -c limits.memory=8GiB
# Error: ... limits.memory ... exceeds project limit
```

## Step 6 — Publish SSH: host port → VPS port 22

VPSes live on the private 10.10.10.0/24 network. A **network forward** DNATs a port of
the host's IP to the VPS. On a real server this is your public IP (or you route a
whole public IP to each VPS — see guide 08).

```bash
HOST_IP=$(ip -4 -o addr show eth0 | awk '{print $4}' | cut -d/ -f1)   # e.g. 192.168.1.4
incus network forward create incusbr0 $HOST_IP
incus network forward port add incusbr0 $HOST_IP tcp 2201 10.10.10.101 22
incus network forward show incusbr0 $HOST_IP
```

Port convention: SSH port = 2100 + last octet of the VPS IP (10.10.10.101 → 2201). Test it from WSL, from
Windows PowerShell, or from another PC on your LAN:

```bash
ssh -p 2201 alice@$HOST_IP
```

The forward lives in the admin's `default` project — customers can't create
forwards themselves, so they can't steal ports.

## Step 7 — Give the customer API access (optional, "power users")

Create a trust token that is **restricted to their project only**:

```bash
incus config trust add alice --projects customer-alice --restricted
# prints a one-time token — send it to the customer
```

The customer, on their own machine (Linux, macOS or Windows — `winget install LinuxContainers.Incus`):

```bash
incus remote add mycloud <TOKEN>
incus project switch mycloud:customer-alice   # or: incus remote switch mycloud
incus list mycloud:
```

Simulate the customer in WSL with a separate client config directory:

```bash
export INCUS_CONF=$HOME/.alice-client      # pretend to be Alice's laptop
incus remote add mycloud <TOKEN> --accept-certificate
incus list mycloud: --project customer-alice   # sees only her VPS
incus list mycloud: --project default          # Error: not authorized
unset INCUS_CONF                                # back to admin
```

Revoke access any time: `incus config trust list` → `incus config trust remove <fingerprint>`.

## Step 8 — Suspend / terminate a customer (non-payment)

```bash
# Suspend: stop everything, keep data
incus stop --all --project customer-alice
incus project set customer-alice limits.instances=0     # can't start new ones

# Terminate: delete everything
incus delete alice-vps1 --project customer-alice --force
incus network forward port remove incusbr0 $HOST_IP tcp 2201
incus project delete customer-alice      # fails until all instances/profiles are gone
```

✅ **Checkpoint:** Alice has an isolated project with quotas, a VPS reachable via
`ssh -p 2201`, and (optionally) her own restricted API access.

Next: [05 — Web control panels](05-web-panels.md)
