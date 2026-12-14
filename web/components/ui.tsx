import { pct } from "@/lib/format";

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  );
}

export function StateBadge({ status }: { status: string }) {
  const color =
    status === "Running" ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
    : status === "Stopped" ? "bg-zinc-500/15 text-zinc-300 ring-zinc-500/30"
    : "bg-amber-500/15 text-amber-300 ring-amber-500/30";
  const dot = status === "Running" ? "bg-emerald-400" : status === "Stopped" ? "bg-zinc-500" : "bg-amber-400";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs ring-1 ${color}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
}

export function TypeBadge({ type }: { type: "container" | "vm" }) {
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide ${
        type === "vm" ? "bg-violet-500/15 text-violet-300" : "bg-sky-500/15 text-sky-300"
      }`}
    >
      {type === "vm" ? "KVM" : "LXC"}
    </span>
  );
}

export function Meter({ label, used, total, format }: { label: string; used: number; total: number; format: (n: number) => string }) {
  const unlimited = total < 0;
  const p = unlimited ? 0 : pct(used, total);
  const bar = p > 85 ? "bg-red-500" : p > 65 ? "bg-amber-500" : "bg-sky-500";
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-zinc-400">{label}</span>
        <span className="tabular-nums text-zinc-300">
          {format(used)} / {unlimited ? "∞" : format(total)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="card">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-white">{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500">{children}</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="card border-red-900 bg-red-950/30 text-sm text-red-200">
      <div className="mb-2 font-semibold">Can&apos;t reach Incus</div>
      <pre className="whitespace-pre-wrap font-mono text-xs text-red-300">{String(error instanceof Error ? error.message : error)}</pre>
      <p className="mt-3 text-red-300/80">
        Run the panel inside Ubuntu WSL as a user in the <code>incus-admin</code> group (guide 01, step 5).
      </p>
    </div>
  );
}
