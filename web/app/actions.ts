"use server";

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sizeToBytes } from "@/lib/format";
import { getSettings, getVps, IMAGES } from "@/lib/incus";
import { run, runScript, type RunResult } from "@/lib/run";

export type ActionState = { ok: boolean; message: string; output?: string } | null;

// Same rules as the scripts, checked again here so bad input never reaches a command line.
const CUSTOMER_RE = /^[a-z][a-z0-9-]{1,30}$/;
const VPS_RE = /^[a-z][a-z0-9-]{0,40}$/;
const PROJECT_RE = /^(default|customer-[a-z][a-z0-9-]{1,30})$/;
const SNAPSHOT_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/;
const SIZE_RE = /^\d+(MiB|GiB|TiB)$/;
const SSH_KEY_RE = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)) [A-Za-z0-9+/=]+( [^\r\n]{0,200})?$/;

function str(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

function done(res: RunResult, okMsg: string): ActionState {
  revalidatePath("/", "layout");
  return res.ok
    ? { ok: true, message: okMsg, output: res.output }
    : { ok: false, message: lastLine(res.output) || "Command failed", output: res.output };
}

function lastLine(s: string) {
  return s.split("\n").filter(Boolean).pop() ?? "";
}

/* ---------- customers ---------- */

export async function createCustomer(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = str(form, "name");
  const instances = str(form, "instances");
  const cpu = str(form, "cpu");
  const memory = str(form, "memory");
  const disk = str(form, "disk");
  if (!CUSTOMER_RE.test(name)) return { ok: false, message: "Name: 2-31 chars, lowercase letters, digits, dashes." };
  if (!/^\d{1,3}$/.test(instances) || !/^\d{1,3}$/.test(cpu)) return { ok: false, message: "Instances and CPU must be numbers." };
  if (!SIZE_RE.test(memory) || !SIZE_RE.test(disk)) return { ok: false, message: "Memory/disk like 4GiB or 512MiB." };

  const args = [name, instances, cpu, memory, disk];
  if (form.get("apiToken") === "on") args.push("--api-token");
  return done(await runScript("customer-create.sh", args), `Customer ${name} created.`);
}

export async function deleteCustomer(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = str(form, "name");
  const confirm = str(form, "confirm");
  if (!CUSTOMER_RE.test(name)) return { ok: false, message: "Invalid customer." };
  if (confirm !== name) return { ok: false, message: `Type "${name}" to confirm.` };
  const res = done(await runScript("customer-delete.sh", [name, "--yes"]), `Customer ${name} deleted.`);
  if (res?.ok) redirect("/customers"); // the current page no longer exists
  return res;
}

export async function suspendCustomer(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = str(form, "name");
  if (!CUSTOMER_RE.test(name)) return { ok: false, message: "Invalid customer." };
  return done(await run("incus", ["stop", "--all", "--project", `customer-${name}`]), `All VPSes of ${name} stopped.`);
}

export async function createApiToken(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = str(form, "name");
  if (!CUSTOMER_RE.test(name)) return { ok: false, message: "Invalid customer." };
  const res = await run("incus", ["config", "trust", "add", name, "--projects", `customer-${name}`, "--restricted"]);
  return done(res, "One-time token created. Give it to the customer: incus remote add mycloud <token>");
}

/* ---------- VPS lifecycle ---------- */

export async function createVps(_prev: ActionState, form: FormData): Promise<ActionState> {
  const customer = str(form, "customer");
  const name = str(form, "name");
  const plan = str(form, "plan");
  const image = str(form, "image");
  const sshKey = str(form, "sshKey").split(/\r?\n/)[0]?.trim() ?? "";
  const { plans } = await getSettings();

  if (!CUSTOMER_RE.test(customer)) return { ok: false, message: "Invalid customer." };
  if (!VPS_RE.test(name)) return { ok: false, message: "VPS name: lowercase letters, digits, dashes." };
  if (!plans.some((p) => p.name === plan)) return { ok: false, message: "Unknown plan." };
  if (!IMAGES.some((i) => i.id === image)) return { ok: false, message: "Unknown image." };
  if (!SSH_KEY_RE.test(sshKey)) return { ok: false, message: "Paste one SSH public key (ssh-ed25519 AAAA... comment)." };

  // The script reads the key from a file; use a private temp dir.
  const dir = await mkdtemp(path.join(os.tmpdir(), "vps-key-"));
  const keyFile = path.join(dir, "key.pub");
  try {
    await writeFile(keyFile, sshKey + "\n", { mode: 0o600 });
    const args = [customer, name, plan, keyFile, "--image", image];
    if (form.get("vm") === "on") args.push("--vm");
    return done(await runScript("vps-create.sh", args), `VPS ${name} is ready.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function vpsPower(_prev: ActionState, form: FormData): Promise<ActionState> {
  const project = str(form, "project");
  const name = str(form, "name");
  const op = str(form, "op");
  if (!PROJECT_RE.test(project) || !VPS_RE.test(name)) return { ok: false, message: "Invalid VPS." };
  if (!["start", "stop", "restart", "kill"].includes(op)) return { ok: false, message: "Invalid operation." };
  // "kill" = force stop (pull the plug) for a guest that ignores the shutdown request.
  const args = op === "kill" ? ["stop", name, "--force", "--project", project] : [op, name, "--project", project];
  if (op === "stop" || op === "restart") args.push("--timeout", "30"); // graceful, give up after 30 s
  return done(await run("incus", args), `${name}: ${op} done.`);
}

export async function deleteVps(_prev: ActionState, form: FormData): Promise<ActionState> {
  const project = str(form, "project");
  const name = str(form, "name");
  if (!PROJECT_RE.test(project) || !VPS_RE.test(name)) return { ok: false, message: "Invalid VPS." };
  if (str(form, "confirm") !== name) return { ok: false, message: `Type "${name}" to confirm.` };
  const res = project.startsWith("customer-")
    ? await runScript("vps-delete.sh", [project.slice("customer-".length), name]) // also removes the SSH forward
    : await run("incus", ["delete", name, "--project", project, "--force"]);
  const state = done(res, `${name} deleted.`);
  if (state?.ok) redirect(project.startsWith("customer-") ? `/customers/${project.slice("customer-".length)}` : "/vps");
  return state;
}

export async function changePlan(_prev: ActionState, form: FormData): Promise<ActionState> {
  const project = str(form, "project");
  const name = str(form, "name");
  const from = str(form, "from");
  const to = str(form, "plan");
  const { plans } = await getSettings();
  if (!PROJECT_RE.test(project) || !VPS_RE.test(name)) return { ok: false, message: "Invalid VPS." };
  if (!plans.some((p) => p.name === to)) return { ok: false, message: "Unknown plan." };
  if (from === to) return { ok: false, message: "Already on that plan." };

  // Add the new plan first so the instance never runs without limits (project quotas require them).
  const steps: string[][] = [["profile", "add", name, `plan-${to}`, "--project", project]];
  if (plans.some((p) => p.name === from)) steps.push(["profile", "remove", name, `plan-${from}`, "--project", project]);
  steps.push(["config", "set", name, `user.plan=${to}`, "--project", project]);
  const out: string[] = [];
  for (const s of steps) {
    const r = await run("incus", s);
    out.push(`$ incus ${s.join(" ")}`, r.output);
    if (!r.ok) return done({ ...r, output: out.join("\n") }, "");
  }
  return done({ ok: true, code: 0, output: out.join("\n") }, `${name} moved to plan ${to}.`);
}

/* ---------- snapshots ---------- */

export async function snapshot(_prev: ActionState, form: FormData): Promise<ActionState> {
  const project = str(form, "project");
  const name = str(form, "name");
  const op = str(form, "op");
  const snap = str(form, "snapshot") || `snap-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}`;
  if (!PROJECT_RE.test(project) || !VPS_RE.test(name) || !SNAPSHOT_RE.test(snap))
    return { ok: false, message: "Invalid snapshot request." };
  if (!["create", "restore", "delete"].includes(op)) return { ok: false, message: "Invalid operation." };
  const res = await run("incus", ["snapshot", op, name, snap, "--project", project]);
  if (op === "restore" && res.ok) {
    const vps = await getVps(project, name);
    if (vps?.type === "vm" && vps.diskLimit) return done(await regrowVmDisk(project, name, vps.diskLimit, res.output), `Snapshot ${snap} restored.`);
  }
  return done(res, `Snapshot ${snap}: ${op} done.`);
}

/**
 * Restoring a VM snapshot also restores its disk image at the snapshot's size, while the
 * plan still says the new size. Incus only resizes when the configured value changes, so
 * state the same size once in bytes (a "change"), revert it, and restart so it grows back.
 */
async function regrowVmDisk(project: string, name: string, size: string, prior: string): Promise<RunResult> {
  const sizeBytes = String(sizeToBytes(size));
  const p = ["--project", project];
  const own = await run("incus", ["config", "device", "get", name, "root", "size", ...p]); // fails if root comes from a profile
  const steps: string[][] = own.ok
    ? [["config", "device", "set", name, "root", `size=${sizeBytes}`, ...p], ["config", "device", "set", name, "root", `size=${own.output}`, ...p]]
    : [["config", "device", "override", name, "root", `size=${sizeBytes}`, ...p], ["config", "device", "remove", name, "root", ...p]];
  // Force: the guest has only been running the restored snapshot for seconds (nothing to
  // lose), and right after a restore it often ignores the ACPI shutdown request.
  steps.push(["restart", name, "--force", ...p]);

  const out = [prior];
  for (const s of steps) {
    const r = await run("incus", s);
    out.push(`$ incus ${s.join(" ")}`, r.output);
    if (!r.ok) {
      out.push(`Restart ${name} to grow its disk back to ${size}.`);
      return { ok: false, code: r.code, output: out.filter(Boolean).join("\n") };
    }
  }
  out.push(`Disk re-applied: ${size} (the restored snapshot was smaller).`);
  return { ok: true, code: 0, output: out.filter(Boolean).join("\n") };
}
