import { notFound } from "next/navigation";
import { getCustomer, getDefaultSshKey, getSettings, IMAGES, listVps } from "@/lib/incus";
import { bytes } from "@/lib/format";
import { AutoRefresh, CreateVpsForm, CustomerActions } from "@/components/forms";
import { ErrorBox, Meter, PageHeader } from "@/components/ui";
import { VpsTable } from "@/components/vps-table";

export const dynamic = "force-dynamic";

const n = (x: number) => String(x);

export default async function CustomerPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  let data;
  try {
    data = await Promise.all([getCustomer(name), getSettings(), getDefaultSshKey()]);
  } catch (e) {
    return <><PageHeader title={name} /><ErrorBox error={e} /></>;
  }
  const [c, settings, key] = data;
  if (!c) notFound();
  const vps = await listVps(c.project);

  return (
    <>
      <AutoRefresh seconds={8} />
      <PageHeader title={c.name} subtitle={<>Project <code className="text-zinc-300">{c.project}</code></>} />
      <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="card space-y-3">
          <h2 className="font-semibold text-white">Quota usage</h2>
          <Meter label="VPSes" used={c.limits.instances.usage} total={c.limits.instances.limit} format={n} />
          <Meter label="vCPU" used={c.limits.cpu.usage} total={c.limits.cpu.limit} format={n} />
          <Meter label="RAM" used={c.limits.memory.usage} total={c.limits.memory.limit} format={bytes} />
          <Meter label="Disk" used={c.limits.disk.usage} total={c.limits.disk.limit} format={bytes} />
          <Meter label="Processes" used={c.limits.processes.usage} total={c.limits.processes.limit} format={n} />
        </div>
        <CustomerActions name={c.name} />
      </div>
      <h2 className="mb-3 font-semibold text-white">VPSes</h2>
      <div className="mb-8"><VpsTable vps={vps} publicIp={settings.publicIp} showCustomer={false} /></div>
      <div className="max-w-3xl">
        <CreateVpsForm customers={[c.name]} defaultCustomer={c.name} plans={settings.plans} images={IMAGES} defaultKey={key} />
      </div>
    </>
  );
}
