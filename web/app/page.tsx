import Link from "next/link";
import { getHost, getSettings, listCustomers, listVps } from "@/lib/incus";
import { bytes } from "@/lib/format";
import { AutoRefresh } from "@/components/forms";
import { ErrorBox, Meter, PageHeader, Stat } from "@/components/ui";
import { VpsTable } from "@/components/vps-table";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  let data;
  try {
    data = await Promise.all([getHost(), listVps(), listCustomers(), getSettings()]);
  } catch (e) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <ErrorBox error={e} />
      </>
    );
  }
  const [host, vps, customers, settings] = data;
  const running = vps.filter((v) => v.status === "Running").length;
  const vms = vps.filter((v) => v.type === "vm").length;
  const soldCpu = customers.reduce((s, c) => s + Math.max(0, c.limits.cpu.usage), 0);
  const soldMem = customers.reduce((s, c) => s + Math.max(0, c.limits.memory.usage), 0);

  return (
    <>
      <AutoRefresh seconds={5} />
      <PageHeader
        title="Dashboard"
        subtitle={<>Node <b className="text-zinc-200">{host.serverName}</b> · Incus {host.incusVersion} · kernel {host.kernel}</>}
      >
        <Link href="/vps#new" className="btn-primary">+ New VPS</Link>
      </PageHeader>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="VPSes" value={vps.length} hint={`${running} running · ${vms} KVM · ${vps.length - vms} LXC`} />
        <Stat label="Customers" value={customers.length} hint={<Link href="/customers" className="hover:text-sky-400">Manage →</Link>} />
        <Stat label="vCPU sold" value={`${soldCpu} / ${host.cpuCores}`} hint={`${host.cpuModel}`} />
        <Stat label="RAM sold" value={bytes(soldMem)} hint={`of ${bytes(host.memTotal)} physical (overcommit ${(soldMem / host.memTotal).toFixed(2)}×)`} />
      </div>

      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <div className="card space-y-4">
          <h2 className="font-semibold text-white">Node resources</h2>
          <Meter label="Memory in use" used={host.memUsed} total={host.memTotal} format={bytes} />
          {host.storage.map((s) => (
            <Meter key={s.name} label={`Storage pool "${s.name}" (${s.driver})`} used={s.used} total={s.total} format={bytes} />
          ))}
        </div>
        <div className="card text-sm text-zinc-400">
          <h2 className="mb-3 font-semibold text-white">Lab network</h2>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2">
            <dt>VPS bridge</dt><dd className="font-mono text-zinc-200">{settings.network} · 10.10.10.0/24</dd>
            <dt>Public IP</dt><dd className="font-mono text-zinc-200">{settings.publicIp}</dd>
            <dt>SSH ports</dt><dd className="font-mono text-zinc-200">2200–2299 → VPS :22</dd>
            <dt>Default OS</dt><dd className="font-mono text-zinc-200">{settings.defaultImage}</dd>
            <dt>Plans</dt>
            <dd className="text-zinc-200">
              {settings.plans.map((p) => `${p.name} (${p.cpu}c/${p.memory}/${p.disk})`).join(" · ")}
            </dd>
          </dl>
        </div>
      </div>

      <h2 className="mb-3 font-semibold text-white">All VPSes</h2>
      <VpsTable vps={vps} publicIp={settings.publicIp} />
    </>
  );
}
