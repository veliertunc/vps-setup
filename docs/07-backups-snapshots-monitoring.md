# 07 — Backups, Snapshots and Monitoring

Customers forgive slow support; they don't forgive lost data. Two layers:

| Layer | Protects against | Tool |
|---|---|---|
| **Snapshot** | "I broke my server" — instant rollback | `incus snapshot` |
| **Backup (export)** | Disk/host failure — copy **off** the node | `incus export` + restic/Borg |

Setup for this guide:

```bash
cd /mnt/d/Workspace/Projects/vps-setup/scripts
./customer-create.sh carol
./vps-create.sh carol app1 small ~/.ssh/id_ed25519.pub
P=customer-carol
```

## Part A — Snapshots

```bash
incus snapshot create app1 before-upgrade --project $P
incus snapshot list app1 --project $P

# simulate a disaster
incus exec app1 --project $P -- rm -rf /etc/ssh
incus exec app1 --project $P -- ls /etc/ssh          # gone

# roll back
incus snapshot restore app1 before-upgrade --project $P
incus exec app1 --project $P -- ls /etc/ssh          # back
```

Automatic snapshots — nightly, keep 7 days:

```bash
incus config set app1 snapshots.schedule="@daily" snapshots.expiry=7d --project $P
# or for every VPS of a plan:
incus profile set plan-small snapshots.schedule="@daily" snapshots.expiry=7d --project $P
```

Snapshots live on the **same disk** — they're not backups.

## Part B — Backups (export / import)

```bash
sudo mkdir -p /srv/backups && sudo chown $USER /srv/backups
incus export app1 /srv/backups/carol-app1-$(date +%F).tar.gz --project $P --optimized-storage
ls -lh /srv/backups
```

`--optimized-storage` uses the storage driver's native format (fast with zfs/btrfs;
remove it if you want to restore onto a different driver).

Restore (e.g. on a new node, or under a new name):

```bash
incus import /srv/backups/carol-app1-*.tar.gz app1-restored --project $P
incus start app1-restored --project $P
```

> The restored copy has the same static IP — in a real restore, delete the broken
> original first, or change it: `incus config device set app1-restored eth0 ipv4.address=10.10.10.150 --project $P`.

Nightly backup script (cron or systemd timer) — every VPS of every customer:

```bash
#!/usr/bin/env bash
set -euo pipefail
DEST=/srv/backups/$(date +%F); mkdir -p "$DEST"
incus list --all-projects -f csv -c Pn | while IFS=, read -r project name; do
  incus export "$name" "$DEST/$project--$name.tar.gz" --project "$project" --instance-only
done
find /srv/backups -mindepth 1 -maxdepth 1 -type d -mtime +7 -exec rm -rf {} +   # keep 7 days
```

Then ship `/srv/backups` **off the server**: `restic` or `borg` to another machine or
object storage (S3-compatible: MinIO, Backblaze B2...). A backup on the same disk
is not a backup.

## Part C — Monitoring

Per-VPS live usage:

```bash
incus info app1 --project $P             # CPU time, memory, disk, network counters
incus list --all-projects -c nsP4mMuD    # m=memory, M=memory%, u=CPU, D=disk usage
```

Prometheus metrics — Incus exports them natively:

```bash
incus query /1.0/metrics | grep -E '^incus_(memory_MemAvailable|cpu_seconds_total)' | head
```

For a real setup:

1. `incus config set core.metrics_address=:8444`
2. Create a metrics certificate for Prometheus:
   `incus config trust add-certificate prometheus.crt --type=metrics`
3. Point Prometheus at `https://<host>:8444/1.0/metrics` with that certificate.
4. Import the official Incus dashboard into Grafana (grafana.com dashboard id **19727**).

Also watch: host disk space (`df -h`), host RAM, and failed services
(`systemctl --failed`). **Uptime Kuma** is the easiest way to get alerts when a
customer VPS or your panel stops answering.

## Clean up

```bash
./customer-delete.sh carol --yes
```

✅ **Checkpoint:** you rolled a VPS back from a snapshot, exported and re-imported
it, and read its metrics.

Next: [08 — Going to production](08-going-to-production.md)
