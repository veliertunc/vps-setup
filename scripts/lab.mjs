#!/usr/bin/env node
// Task runner behind the root package.json: `npm run <task> [-- args]`.
// Works the same from Windows (PowerShell/cmd) and from inside Ubuntu WSL:
//  - on Windows, Linux commands go through `wsl.exe -d <distro> --exec ...`, which skips the
//    login shell (zsh would otherwise mangle $vars and quotes) and needs no sudo password
//    for root tasks (-u root);
//  - inside WSL they run directly, with sudo for root tasks.
// No dependencies; needs Node 18+.
import { spawnSync } from "node:child_process";
import { userInfo } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DISTRO = process.env.VPS_WSL_DISTRO || "Ubuntu";
const PORT = 3100;
const DEV_PORT = 3101;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIN = process.platform === "win32";
// Set on process.env itself: a copied env object can end up with both Path and PATH on Windows.
process.env.WSL_UTF8 = "1"; // UTF-8 output from wsl.exe

// ---------- helpers ----------
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.error) throw r.error;
  return r.status ?? 1;
}
function capture(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "";
}
/** Run a command inside Ubuntu. cwd is relative to the repo; root = run as root. */
function linux(cmd, { cwd = ".", root = false } = {}) {
  if (WIN) {
    const user = root ? ["-u", "root"] : [];
    return run("wsl.exe", ["-d", DISTRO, ...user, "--cd", path.join(REPO, cwd), "--exec", ...cmd]);
  }
  const argv = root && process.getuid() !== 0 ? ["sudo", ...cmd] : cmd;
  return run(argv[0], argv.slice(1), { cwd: path.join(REPO, cwd) });
}
let linuxHome;
/** `~/x` isn't expanded when there is no shell (wsl --exec, cmd.exe): do it here. */
function expandHome(args) {
  return args.map((a) => {
    if (a !== "~" && !a.startsWith("~/")) return a;
    linuxHome ??= WIN ? capture("wsl.exe", ["-d", DISTRO, "--exec", "printenv", "HOME"]) : process.env.HOME;
    return linuxHome + a.slice(1);
  });
}
/** The account the panel runs as: your default WSL user (never root). */
function panelUser() {
  const u = WIN ? capture("wsl.exe", ["-d", DISTRO, "--exec", "id", "-un"]) : process.env.SUDO_USER || userInfo().username;
  if (!u || u === "root") fail("Can't tell which non-root user runs the panel; set a default WSL user.");
  return u;
}
function keepalive(action) {
  const ps1 = path.join(REPO, "scripts", "windows", "wsl-keepalive.ps1");
  return run(winExe("System32/WindowsPowerShell/v1.0/powershell.exe"), ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, action, "-Distro", DISTRO]);
}
/** Full path under %SystemRoot%: System32\\WindowsPowerShell isn't always on PATH. */
function winExe(rel) {
  return path.join(process.env.SystemRoot || "C:\\Windows", ...rel.split("/"));
}
function windowsOnly(task) {
  if (!WIN) fail(`"${task}" manages WSL from the Windows side — run it from PowerShell, not inside Ubuntu.`);
}
function fail(msg, code = 1) {
  console.error(`\x1b[31m✗\x1b[0m ${msg}`);
  process.exit(code);
}
const step = (msg) => console.log(`\n\x1b[36m==>\x1b[0m ${msg}`);
const all = (...codes) => codes.find((c) => c !== 0) ?? 0;
const sh = (rel) => `./scripts/${rel}`;

// ---------- tasks ----------
const tasks = {
  // --- whole lab ---
  setup: {
    desc: "First-time setup: web deps + build (in WSL), firewall + panel services, Windows keep-alive",
    run() {
      step(`Installing web/ dependencies inside ${WIN ? DISTRO : "Linux"} (Linux binaries)`);
      if (linux(["rm", "-rf", "node_modules/@next/swc-win32-x64-msvc", "node_modules/lightningcss-win32-x64-msvc"], { cwd: "web" })) return 1;
      if (linux(["npm", "install", "--no-fund", "--no-audit"], { cwd: "web" })) return 1;
      step("Building the panel");
      if (linux(["npm", "run", "build"], { cwd: "web" })) return 1;
      step("Docker firewall rules for the VPS bridges (systemd unit)");
      if (linux([sh("lab-firewall.sh"), "install"], { root: true })) return 1;
      step("Panel service");
      if (linux([sh("panel-service.sh"), "install", panelUser()], { root: true })) return 1;
      // install only enables/starts it; a panel that was already running must load the new build.
      if (linux(["systemctl", "restart", "vps-panel"], { root: true })) return 1;
      if (WIN) {
        step("Windows keep-alive task (keeps Ubuntu running)");
        if (keepalive("install")) return 1;
      }
      step("Health check");
      return tasks.status.run();
    },
  },
  status: {
    desc: "Health check of WSL, Incus, firewall, panel (exit 1 if something needs fixing)",
    run() {
      if (WIN) {
        console.log(`Windows side`);
        keepalive("status");
      }
      // As root from Windows (no password needed); inside WSL as you, so no sudo prompt.
      return linux([sh("lab-status.sh"), panelUser()], { root: WIN });
    },
  },

  // --- WSL (run from Windows) ---
  "wsl:start": {
    desc: "Start Ubuntu (and its keep-alive), wait for the panel, show status",
    run() {
      windowsOnly("wsl:start");
      keepalive("start"); // exit 3 = not installed: fine, Ubuntu still starts below
      if (run("wsl.exe", ["-d", DISTRO, "--exec", "true"])) return 1;
      linux(["curl", "-s", "-o", "/dev/null", "--retry", "30", "--retry-delay", "2", "--retry-connrefused", `http://127.0.0.1:${PORT}/`]);
      return tasks.status.run();
    },
  },
  "wsl:stop": {
    desc: "Stop Ubuntu (VPSes, panel, Docker/Coolify) — keep-alive first, so it stays stopped",
    run() {
      windowsOnly("wsl:stop");
      keepalive("stop");
      return run("wsl.exe", ["--terminate", DISTRO]);
    },
  },
  "wsl:restart": { desc: "wsl:stop then wsl:start", run: () => tasks["wsl:stop"].run() || tasks["wsl:start"].run() },
  "wsl:shell": {
    desc: "Open a shell in Ubuntu at the repo folder",
    run() {
      windowsOnly("wsl:shell");
      return run("wsl.exe", ["-d", DISTRO, "--cd", REPO]);
    },
  },
  "keepalive:install": { desc: "Register the Windows logon task that keeps Ubuntu running", run: () => (windowsOnly("keepalive"), keepalive("install")) },
  "keepalive:uninstall": { desc: "Remove that task", run: () => (windowsOnly("keepalive"), keepalive("uninstall")) },
  "keepalive:status": { desc: "Show the task and its process", run: () => (windowsOnly("keepalive"), keepalive("status")) },

  // --- panel ---
  "panel:dev": {
    desc: `Dev server with hot reload on http://127.0.0.1:${DEV_PORT} (next to the service on ${PORT})`,
    run() {
      // Closing the window (instead of Ctrl+C) can leave a dev server running inside Ubuntu.
      linux(["sh", "-c", `for p in $(ss -ltnpH 'sport = :${DEV_PORT}' | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u); do echo "Stopping old dev server (pid $p)"; kill $p; done; sleep 0.5`]);
      return linux(["npm", "run", "dev"], { cwd: "web" });
    },
  },
  "panel:build": { desc: "Production build of web/", run: () => linux(["npm", "run", "build"], { cwd: "web" }) },
  "panel:typecheck": { desc: "TypeScript check of web/", run: () => linux(["npm", "run", "typecheck"], { cwd: "web" }) },
  "panel:deploy": {
    desc: "Build, then restart the panel service so it serves the new build",
    run() {
      if (linux(["npm", "run", "build"], { cwd: "web" })) return 1;
      return linux(["systemctl", "restart", "vps-panel"], { root: true });
    },
  },
  "panel:start": { desc: "Start the panel service", run: () => linux(["systemctl", "start", "vps-panel"], { root: true }) },
  "panel:stop": { desc: "Stop the panel service (it starts again with Ubuntu)", run: () => linux(["systemctl", "stop", "vps-panel"], { root: true }) },
  "panel:restart": { desc: "Restart the panel service", run: () => linux(["systemctl", "restart", "vps-panel"], { root: true }) },
  "panel:status": { desc: "systemctl status of the panel", run: () => linux([sh("panel-service.sh"), "status"]) },
  "panel:logs": {
    desc: "Panel logs (add -- -f to follow)",
    run: (args) => linux(["journalctl", "-u", "vps-panel", "-n", "50", "--no-pager", ...args], { root: true }),
  },
  "panel:install": {
    desc: "Install + enable the panel systemd service (builds first if needed)",
    run: () => linux([sh("panel-service.sh"), "install", panelUser()], { root: true }),
  },
  "panel:uninstall": { desc: "Remove the panel service", run: () => linux([sh("panel-service.sh"), "uninstall"], { root: true }) },
  "panel:open": {
    desc: `Open http://127.0.0.1:${PORT} in your browser`,
    run() {
      const url = `http://127.0.0.1:${PORT}`;
      if (WIN) return run(winExe("explorer.exe"), [url]), 0; // explorer exits 1 even on success
      return run("sh", ["-c", `command -v wslview >/dev/null && wslview ${url} || echo ${url}`]);
    },
  },

  // --- tools (scripts/*.sh) ---
  "customer:create": {
    desc: "Create a customer: <name> [max_instances] [max_cpu] [max_memory] [max_disk] [--api-token]",
    run: (args) => linux([sh("customer-create.sh"), ...args]),
  },
  "customer:delete": { desc: "Delete a customer and all its VPSes: <name> [--yes]", run: (args) => linux([sh("customer-delete.sh"), ...args]) },
  "vps:create": {
    desc: "Create a VPS: <customer> <name> <plan> <ssh-pubkey-file> [--vm] [--image IMAGE]",
    run: (args) => linux([sh("vps-create.sh"), ...expandHome(args)]),
  },
  "vps:delete": { desc: "Delete a VPS: <customer> <name>", run: (args) => linux([sh("vps-delete.sh"), ...args]) },
  "vps:list": { desc: "List VPSes: [customer]", run: (args) => linux([sh("vps-list.sh"), ...args]) },
  "firewall:apply": { desc: "Add the Docker firewall rules now", run: () => linux([sh("lab-firewall.sh"), "apply"], { root: true }) },
  "firewall:status": { desc: "Show the DOCKER-USER rules", run: () => linux([sh("lab-firewall.sh"), "status"], { root: true }) },
  "firewall:install": { desc: "Apply the rules at every boot (systemd unit)", run: () => linux([sh("lab-firewall.sh"), "install"], { root: true }) },
  incus: { desc: "Run any incus command: -- list --all-projects", run: (args) => linux(["incus", ...(args.length ? args : ["list", "--all-projects"])]) },
};

// ---------- main ----------
const [name, ...args] = process.argv.slice(2);
if (!name || name === "help" || !tasks[name]) {
  if (name && name !== "help") console.error(`Unknown task "${name}".\n`);
  console.log(`Usage: npm run <task> [-- args]   (${WIN ? `Windows → WSL distro "${DISTRO}"` : "inside Linux"})\n`);
  const w = Math.max(...Object.keys(tasks).map((k) => k.length));
  for (const [k, t] of Object.entries(tasks)) console.log(`  ${k.padEnd(w)}  ${t.desc}`);
  process.exit(name && name !== "help" ? 1 : 0);
}
try {
  process.exit(tasks[name].run(args) ?? 0);
} catch (e) {
  fail(e.code === "ENOENT" ? `${e.path} not found on PATH` : String(e.message ?? e));
}
