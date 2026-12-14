import Link from "next/link";
import { notFound } from "next/navigation";
import { getSettings, getVps } from "@/lib/incus";
import { ago, bytes } from "@/lib/format";
import { AutoRefresh, ChangePlanForm, CopyText, DeleteVpsForm, PowerButtons, SnapshotPanel } from "@/components/forms";
import { ErrorBox, Meter, PageHeader, StateBadge, TypeBadge } from "@/components/ui";

export const dynamic = "force-dynamic";

function sizeToBytes(s: string | null) {
  const m = s?.match(/^(\d+(?:\.\d+)?)(KiB|MiB|GiB|TiB|KB|MB|GB|TB)?$/);
  if (!m) return -1;
  const pow = { KiB: 1, MiB: 2, GiB: 3, TiB: 4, KB: 1, MB: 2, GB: 3, TB: 4 }[m[2] ?? ""] ?? 0;
  return Number(m[1]) * (m[2]?.includes("i") ? 1024 : 1000) ** pow;
}

export default async function VpsDetail({ params }: { params: Promise<{ project: string; name: string }> }) {
  const { project, name } = await params;
  let data;
  try {
    data = await Promise.all([getVps(project, name), getSettings()]);
  } catch (e) {
    return <><PageHeader title={name} /><ErrorBox error={e} /></>;
  }
  const [v, settings] = data;
  if (!v) notFound();
  const ssh = v.sshPort && v.customer ? `ssh -p ${v.sshPort} ${v.customer}@${settings.publicIp}` : null;

  return (
    <>
      <AutoRefresh seconds={5} />
      <div className="mb-2 text-sm text-zinc-500">
        {v.customer ? <Link href={`/customers/${v.customer}`} className="hover:text-sky-400">{v.customer}</Link> : v.project} / VPS
      </div>
      <PageHeader
        title={v.name}
        subtitle={<span className="flex items-center gap-2"><StateBadge status={v.status} /> <TypeBadge type={v.type} /> {v.image} · created {ago(v.createdAt)}</span>}
      >
        <PowerButtons project={v.project} name={v.name} status={v.status} />
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-4 lg:col-span-2">
          <h2 className="font-semibold text-white">Access</h2>
          <dl className="grid grid-cols-[8rem_1fr] items-center gap-y-3 text-sm">
            <dt className="text-zinc-400">SSH</dt>
            <dd>{ssh ? <CopyText text={ssh} /> : <span className="text-zinc-500">no forward (not created by vps-create.sh)</span>}</dd>
            <dt className="text-zinc-400">Private IP</dt>
            <dd className="font-mono text-zinc-200">{v.ip ?? "—"}</dd>
            <dt className="text-zinc-400">Admin shell</dt>
            <dd><CopyText text={`incus exec ${v.name} --project ${v.project} -- bash`} /></dd>
            <dt className="text-zinc-400">Console</dt>
            <dd><CopyText text={`incus console ${v.name} --project ${v.project}`} /></dd>
          </dl>
        </div>

        <div className="card space-y-4">
          <h2 className="font-semibold text-white">Usage</h2>
          <div className="text-sm text-zinc-400">
            Plan <b className="capitalize text-zinc-200">{v.plan ?? "custom"}</b> · {v.cpuLimit ?? "∞"} vCPU
          </div>
          <Meter label="Memory" used={v.memUsage} total={sizeToBytes(v.memLimit)} format={bytes} />
          <Meter label="Disk" used={v.diskUsage} total={sizeToBytes(v.diskLimit)} format={bytes} />
          <div className="flex justify-between text-xs text-zinc-400">
            <span>CPU time</span><span className="tabular-nums text-zinc-300">{v.cpuSeconds.toFixed(1)} s</span>
          </div>
          <div className="flex justify-between text-xs text-zinc-400">
            <span>Processes</span><span className="tabular-nums text-zinc-300">{v.processes}</span>
          </div>
          {v.diskUsage === 0 && (
            <p className="text-[11px] text-zinc-600">The lab&apos;s &quot;dir&quot; storage pool doesn&apos;t report per-VPS disk usage; zfs/btrfs do.</p>
          )}
        </div>

        <div className="lg:col-span-3">
          <SnapshotPanel project={v.project} name={v.name} snapshots={v.snapshots} />
        </div>

        <div className="card lg:col-span-2">
          <ChangePlanForm project={v.project} name={v.name} current={v.plan} plans={settings.plans} />
          <p className="mt-2 text-xs text-zinc-500">Swaps the plan profile. Containers resize live; VMs pick up CPU/RAM on next restart.</p>
        </div>
        <DeleteVpsForm project={v.project} name={v.name} />
      </div>
    </>
  );
}
