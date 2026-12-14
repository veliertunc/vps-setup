import "server-only";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { run, SCRIPTS_DIR } from "./run";

/* ---------- raw REST API access through `incus query` (uses the admin's unix socket) ---------- */

async function query<T>(apiPath: string): Promise<T> {
  const res = await run("incus", ["query", apiPath], 30_000);
  if (!res.ok) throw new Error(`incus query ${apiPath} failed: ${res.output}`);
  return JSON.parse(res.output) as T;
}

/* ---------- settings shared with scripts/vps-lib.sh (single source of truth) ---------- */

export type Plan = { name: string; cpu: string; memory: string; disk: string };

export type LabSettings = {
  plans: Plan[];
  network: string;
  defaultImage: string;
  publicIp: string;
};

export async function getSettings(): Promise<LabSettings> {
  const lib = await readFile(path.join(SCRIPTS_DIR, "vps-lib.sh"), "utf8");
  const plans = [...lib.matchAll(/^\s*\[(\w+)\]="(\S+) (\S+) (\S+)"/gm)].map((m) => ({
    name: m[1], cpu: m[2], memory: m[3], disk: m[4],
  }));
  const def = (key: string, fallback: string) =>
    process.env[key] ?? lib.match(new RegExp(`^${key}=\\$\\{${key}:-([^}]+)\\}`, "m"))?.[1] ?? fallback;
  return {
    plans,
    network: def("NETWORK", "incusbr0"),
    defaultImage: def("DEFAULT_IMAGE", "images:debian/13/cloud"),
    publicIp: process.env.PUBLIC_IP ?? eth0Ip(),
  };
}

/** Lab convenience: pre-fill the "new VPS" form with the panel user's own public key. */
export async function getDefaultSshKey(): Promise<string> {
  for (const f of ["id_ed25519.pub", "id_ecdsa.pub", "id_rsa.pub"]) {
    try {
      return (await readFile(path.join(os.homedir(), ".ssh", f), "utf8")).trim();
    } catch {}
  }
  return "";
}

function eth0Ip() {
  return os.networkInterfaces().eth0?.find((a) => a.family === "IPv4")?.address ?? "127.0.0.1";
}

/* ---------- host ---------- */

export type HostInfo = {
  serverName: string;
  incusVersion: string;
  kernel: string;
  cpuCores: number;
  cpuModel: string;
  memTotal: number;
  memUsed: number;
  storage: { name: string; driver: string; used: number; total: number }[];
};

export async function getHost(): Promise<HostInfo> {
  type Server = { environment: { server_name: string; server_version: string; kernel_version: string } };
  type Resources = {
    cpu: { total: number; sockets: { name: string }[] };
    memory: { total: number; used: number };
  };
  type Pool = { name: string; driver: string };
  type PoolRes = { space: { used: number; total: number } };

  const [server, res, pools] = await Promise.all([
    query<Server>("/1.0"),
    query<Resources>("/1.0/resources"),
    query<Pool[]>("/1.0/storage-pools?recursion=1"),
  ]);
  const storage = await Promise.all(
    pools.map(async (p) => {
      const r = await query<PoolRes>(`/1.0/storage-pools/${encodeURIComponent(p.name)}/resources`);
      return { name: p.name, driver: p.driver, used: r.space.used, total: r.space.total };
    }),
  );
  return {
    serverName: server.environment.server_name,
    incusVersion: server.environment.server_version,
    kernel: server.environment.kernel_version,
    cpuCores: res.cpu.total,
    cpuModel: res.cpu.sockets[0]?.name ?? "",
    memTotal: res.memory.total,
    memUsed: res.memory.used,
    storage,
  };
}

/* ---------- instances (VPSes) ---------- */

type RawInstance = {
  name: string;
  project: string;
  status: string;
  type: "container" | "virtual-machine";
  created_at: string;
  config: Record<string, string>;
  expanded_config: Record<string, string>;
  expanded_devices: Record<string, Record<string, string>>;
  profiles: string[];
  state: {
    status: string;
    memory: { usage: number; total?: number };
    cpu: { usage: number };
    disk?: Record<string, { usage: number }>;
    network?: Record<string, { addresses: { family: string; address: string; scope: string }[] }>;
    processes: number;
  } | null;
  snapshots: { name: string; created_at: string; stateful: boolean }[] | null;
};

export type Vps = {
  name: string;
  project: string;
  customer: string | null;
  status: string;
  type: "container" | "vm";
  createdAt: string;
  plan: string | null;
  sshPort: string | null;
  ip: string | null;
  cpuLimit: string | null;
  memLimit: string | null;
  diskLimit: string | null;
  memUsage: number;
  cpuSeconds: number;
  diskUsage: number;
  processes: number;
  image: string;
  snapshots: { name: string; createdAt: string }[];
};

function toVps(i: RawInstance): Vps {
  const ipv4 = Object.entries(i.state?.network ?? {})
    .filter(([dev]) => dev !== "lo")
    .flatMap(([, n]) => n.addresses)
    .find((a) => a.family === "inet" && a.scope === "global")?.address;
  return {
    name: i.name,
    project: i.project,
    customer: i.project.startsWith("customer-") ? i.project.slice("customer-".length) : null,
    status: i.status,
    type: i.type === "virtual-machine" ? "vm" : "container",
    createdAt: i.created_at,
    // The applied plan profile is the truth (it sets the limits). The user.plan label can
    // drift, e.g. a snapshot restore brings back the old label but keeps current profiles.
    plan: i.profiles.find((p) => p.startsWith("plan-"))?.slice("plan-".length) ?? i.config["user.plan"] ?? null,
    sshPort: i.config["user.ssh-port"] ?? null,
    ip: ipv4 ?? i.expanded_devices.eth0?.["ipv4.address"] ?? null,
    cpuLimit: i.expanded_config["limits.cpu"] ?? null,
    memLimit: i.expanded_config["limits.memory"] ?? null,
    diskLimit: i.expanded_devices.root?.size ?? null,
    memUsage: i.state?.memory.usage ?? 0,
    cpuSeconds: (i.state?.cpu.usage ?? 0) / 1e9,
    diskUsage: i.state?.disk?.root?.usage ?? 0,
    processes: i.state?.processes ?? 0,
    image:
      [i.config["image.os"], i.config["image.release"], i.config["image.variant"]].filter(Boolean).join(" ") || "—",
    snapshots: (i.snapshots ?? []).map((s) => ({ name: s.name, createdAt: s.created_at })),
  };
}

export async function listVps(project?: string): Promise<Vps[]> {
  const scope = project ? `project=${encodeURIComponent(project)}` : "all-projects=true";
  const raw = await query<RawInstance[]>(`/1.0/instances?recursion=2&${scope}`);
  return raw.map(toVps).sort((a, b) => a.project.localeCompare(b.project) || a.name.localeCompare(b.name));
}

export async function getVps(project: string, name: string): Promise<Vps | null> {
  const all = await listVps(project);
  return all.find((v) => v.name === name) ?? null;
}

/* ---------- customers (= projects named customer-*) ---------- */

type Usage = { limit: number; usage: number };

export type Customer = {
  name: string;
  project: string;
  restricted: boolean;
  limits: { instances: Usage; cpu: Usage; memory: Usage; disk: Usage; processes: Usage };
};

export async function listCustomers(): Promise<Customer[]> {
  type Project = { name: string; config: Record<string, string> };
  type ProjectState = { resources: Record<string, { Limit: number; Usage: number }> };
  const projects = (await query<Project[]>("/1.0/projects?recursion=1")).filter((p) =>
    p.name.startsWith("customer-"),
  );
  return Promise.all(
    projects.map(async (p) => {
      const st = await query<ProjectState>(`/1.0/projects/${encodeURIComponent(p.name)}/state`);
      const u = (key: string): Usage => {
        const v = st.resources[key];
        return v ? { limit: v.Limit, usage: v.Usage } : { limit: -1, usage: 0 };
      };
      return {
        name: p.name.slice("customer-".length),
        project: p.name,
        restricted: p.config.restricted === "true",
        limits: {
          instances: u("instances"),
          cpu: u("cpu"),
          memory: u("memory"),
          disk: u("disk"),
          processes: u("processes"),
        },
      };
    }),
  );
}

export async function getCustomer(name: string) {
  return (await listCustomers()).find((c) => c.name === name) ?? null;
}

/** OS templates offered in the "new VPS" form (cloud variants carry cloud-init). */
export const IMAGES = [
  { id: "images:debian/13/cloud", label: "Debian 13 (trixie)" },
  { id: "images:debian/12/cloud", label: "Debian 12 (bookworm)" },
  { id: "images:ubuntu/24.04/cloud", label: "Ubuntu 24.04 LTS" },
  { id: "images:rockylinux/9/cloud", label: "Rocky Linux 9" },
  { id: "images:alpine/3.22/cloud", label: "Alpine 3.22" },
];
