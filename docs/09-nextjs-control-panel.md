# 09 — Your Own Control Panel (Next.js)

Guides 03-07 drove everything from the terminal. Customers and support staff want
buttons. This guide runs the **Next.js panel** in [`web/`](../web), which puts a web UI
on the exact same scripts and `incus` commands you already know.

```
 Browser (Windows)                 Ubuntu WSL (the VPS node)
 http://127.0.0.1:3100  ──────►  Next.js server (web/)
                                   │  Server Actions = button handlers (app/actions.ts)
                                   │
                                   ├─► scripts/customer-create.sh, vps-create.sh, ...   (writes)
                                   ├─► incus start/stop/snapshot ...                   (writes)
                                   └─► incus query /1.0/...  (REST API, JSON)            (reads)
                                                │
                                              incusd  ──► containers / VMs
```

Nothing in the panel talks to Incus in a way you haven't done by hand: reads use the
REST API through `incus query`, writes run the scripts from guide 06.

| Page | What it shows / does | Under the hood |
|---|---|---|
| **Dashboard** | Node CPU/RAM/storage, vCPU & RAM sold, all VPSes (auto-refresh) | `incus query /1.0`, `/1.0/resources`, `/1.0/instances?recursion=2&all-projects=true` |
| **Customers** | Quota bars per customer, create customer (+ API token) | `/1.0/projects/<p>/state`, `customer-create.sh` |
| **Customer page** | Their VPSes, new VPS form, suspend, new token, terminate | `vps-create.sh`, `incus stop --all`, `incus config trust add`, `customer-delete.sh` |
| **VPS page** | SSH command, live usage, power, snapshots, change plan, delete | `incus start/stop/restart`, `incus snapshot …`, `incus profile add/remove`, `vps-delete.sh` |
| **Guides** | This course, rendered from `docs/*.md`, plus the scripts' source | reads files |

## Step 1 — Install Node.js (in Ubuntu WSL)

```bash
sudo apt install -y nodejs npm
node -v        # v22 or newer
```

## Step 2 — Install and build

```bash
cd /mnt/d/Workspace/Projects/vps-setup/web
npm install
npm run build
```

> Installing on `/mnt/d` (a Windows drive) is slow — expect a couple of minutes. For
> faster rebuilds you can copy the repo into the Linux filesystem (`~/vps-setup`).

## Step 3 — Run it

```bash
npm start            # = next start -H 127.0.0.1 -p 3100
```

Open **http://127.0.0.1:3100** in Windows. (WSL's mirrored networking makes WSL ports
show up on Windows' loopback. Use `127.0.0.1`, not `localhost` — some browsers try
IPv6 `::1` first and get no answer.)

The panel must run as a user in the `incus-admin` group (guide 01, step 5); otherwise
the dashboard shows a "Can't reach Incus" box.

### Run it as a service (starts with Ubuntu WSL)

Instead of keeping a terminal open, install it as a systemd service with
[`scripts/panel-service.sh`](../scripts/panel-service.sh):

```bash
cd /mnt/d/Workspace/Projects/vps-setup
sudo ./scripts/panel-service.sh install       # runs as you; builds first if needed
./scripts/panel-service.sh status
./scripts/panel-service.sh logs               # = journalctl -u vps-panel
```

The unit (`/etc/systemd/system/vps-panel.service`):

- runs `next start -H 127.0.0.1 -p 3100` as your user (not root) — it only needs the
  `incus-admin` group;
- starts after `incus.service` and waits until WSL has mounted `/mnt/d`
  (`RequiresMountsFor=`);
- restarts itself if it crashes, and logs to the journal;
- has basic hardening: `NoNewPrivileges`, a private `/tmp`, read-only `/usr` and `/etc`.

After changing code in `web/`: `npm run deploy` from the repo root (= build, then
`sudo systemctl restart vps-panel`).
Remove it with `sudo ./scripts/panel-service.sh uninstall`.

### Keep Ubuntu running (Windows side)

The service starts *whenever Ubuntu WSL starts*, but WSL also **stops** a distro about a
minute after the last Windows-side process using it exits — systemd services don't keep
it alive. The panel then shows "Incus is starting or stopping" and goes away.

Fix it from **Windows PowerShell** with [`scripts/windows/wsl-keepalive.ps1`](../scripts/windows/wsl-keepalive.ps1):

```powershell
D:\Workspace\Projects\vps-setup\scripts\windows\wsl-keepalive.ps1 install
D:\Workspace\Projects\vps-setup\scripts\windows\wsl-keepalive.ps1 status
```

It registers a per-user Task Scheduler task, **WSL Ubuntu keep-alive**, that runs at logon
(no admin rights needed) and starts `wsl.exe -d Ubuntu --exec sleep infinity` with no
window (`conhost --headless`). That one idle process keeps Ubuntu — and Incus, Docker and
the panel — running while you're logged on. It has no time limit, keeps running on
battery, and restarts if it dies. Remove it with `… wsl-keepalive.ps1 uninstall`.

Check it worked: `wsl -d Ubuntu -- cat /proc/sys/kernel/random/boot_id` gives the same
value before and after a few idle minutes.

### Or: one command set from Windows (`npm run …`)

The repo root's `package.json` wraps all of the above, and the tools, so you can drive
the lab from PowerShell without opening Ubuntu:

```powershell
cd D:\Workspace\Projects\vps-setup
npm run setup     # deps + build in WSL, firewall + panel services, keep-alive task
npm run status    # health check of systemd, KVM, Incus, firewall, panel
npm run dev       # hot-reload dev server on :3101, next to the service on :3100
npm run deploy    # build + restart the service
npm run help      # everything else (wsl:*, panel:*, customer:*, vps:*, firewall:*)
```

How it avoids the usual WSL traps ([`scripts/lab.mjs`](../scripts/lab.mjs)):

- Linux commands run through `wsl.exe -d Ubuntu --exec …`: no login shell, so zsh/bash
  can't mangle `$vars` or quotes, and root steps use `-u root` (no sudo password).
- `web/` is only ever installed and built **inside** Ubuntu. From Windows,
  `npm install`/`build`/`dev`/`start` in `web/` refuse (`web/scripts/require-linux.mjs`),
  because Windows npm would fetch Windows-only binaries (`@next/swc-win32-*`).
- `~/…` arguments (e.g. an SSH key) are expanded to your Ubuntu home.
- `wsl:stop` stops the keep-alive task first, otherwise it would restart Ubuntu.
- `dev` stops a dev server left behind by a closed window before starting a new one.
- PowerShell is called by its full path (it isn't always on `PATH`).

The same commands work inside Ubuntu (`npm run status`, `npm run vps:list`, …); only
`wsl:*` and `keepalive:*` are Windows-only.

## Step 4 — Walk through a customer's lifecycle

1. **Customers → New customer**: `alice`, tick *API token*. The output box shows the
   script's log and the one-time token.
2. Open **alice → New VPS**: hostname `alice-web`, plan *Small*, Debian 13. The SSH key
   field is pre-filled with your own key (lab convenience). Wait ~30 s.
3. Copy the `ssh -p 22xx alice@…` command from the table and log in.
4. On the VPS page: **Take snapshot**, then **Change plan → medium** and watch the
   usage card switch to 2 vCPU / 1 GiB live.
5. Break something inside the VPS, then **Restore** the snapshot.
6. **Suspend (stop all)**, then **Terminate customer** (type the name to confirm).

## How it's built (read the code in this order)

| File | Role |
|---|---|
| `web/lib/run.ts` | Runs programs with `execFile` (argument array, **no shell**), closes stdin, strips progress bars |
| `web/lib/incus.ts` | Typed reads from the Incus REST API; reads plans from `scripts/vps-lib.sh` so there's one source of truth |
| `web/app/actions.ts` | Server Actions: validate every input with the same rules as the scripts, then run the script/command |
| `web/components/forms.tsx` | Client components: forms with `useActionState`, pending spinners, command output |
| `web/app/**/page.tsx` | Server-rendered pages |

## Security model (important)

This is an **admin** panel: whoever can use it controls the whole node.

- It binds to `127.0.0.1` only — unreachable from your LAN.
- Every value from a form is validated (regex, allow-lists for plans/images) and
  passed as a separate argument — never through a shell, so no command injection.
- Next.js Server Actions reject cross-site requests (Origin check).
- SSH keys are written to a private temp file (mode 600) and deleted afterwards.

Before putting anything like this on the internet you would add: real authentication
(SSO/OIDC, 2FA), HTTPS via a reverse proxy (Caddy), an audit log of who clicked what,
and a separate, *customer-facing* portal that only ever sees one customer's project
(or use a billing panel — guide 08).

## Lessons the panel taught us (bugs found while building it)

Building a UI on top of the scripts exposed real problems — all now fixed in the
scripts and guides. They're typical of what you'll meet running a VPS service:

| Symptom | Cause | Fix |
|---|---|---|
| "Create customer" spinner never stopped | `incus project create` reads YAML from **stdin** when it isn't a terminal (web server, cron) | `vps-lib.sh` wraps `incus` with `</dev/null`; the panel closes stdin |
| Second customer's VPS got the **same IP** | `incus network list-leases` is per-project | `next_free_ip` reads static IPs of all projects |
| `web1` for a second customer failed | Instance names are DNS names on the shared bridge → unique node-wide | Script checks up front with a clear message |
| `Instance … has no "limits.processes"` | Project limits require each instance to declare every limited key | Profiles set `limits.processes` |
| Snapshots refused in customer projects | `restricted=true` blocks snapshots by default | `restricted.snapshots=allow` |
| SSH key rejected | Debian's cloud-init locks new users; sshd refuses locked accounts even with keys | `lock_passwd: false` + `hashed_passwd: "*"` |
| `free` inside a VPS showed host RAM | `lxcfs` not running (systemd thinks WSL is a container) | Install lxcfs + drop-in (guide 01) |
| KVM VPS: `There is no option group 'spice'` | `--no-install-recommends` skipped QEMU's SPICE module, which Incus VMs need | Install `qemu-system-modules-spice` (guide 01) |
| `vps-lab-firewall` failed after restarting Ubuntu (VPSes lose internet) | Rules survived in the still-running WSL VM; a trailing `[[ … ]] && …` returned false under `set -e` | `lab-firewall.sh` uses plain `if` and is idempotent |
| After a snapshot restore the panel said "small" but limits were "medium" | Restore brings back the old `user.plan` label but keeps the current profiles | Panel and `vps-list.sh` read the plan from the applied `plan-*` profile |

KVM plan changes behave differently from containers: RAM changes live, while extra vCPUs
and a bigger disk appear after the next restart (cloud-init then grows the root
filesystem by itself). Restoring a snapshot rolls back the VPS's **data**, not the plan
the customer pays for.

✅ **Checkpoint:** you created a customer and a VPS, logged in over SSH, snapshotted,
resized and terminated it — all from your own web panel.
