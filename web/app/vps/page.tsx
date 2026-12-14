import { getDefaultSshKey, getSettings, IMAGES, listCustomers, listVps } from "@/lib/incus";
import { AutoRefresh, CreateVpsForm } from "@/components/forms";
import { ErrorBox, PageHeader } from "@/components/ui";
import { VpsTable } from "@/components/vps-table";

export const dynamic = "force-dynamic";

export default async function VpsPage() {
  let data;
  try {
    data = await Promise.all([listVps(), listCustomers(), getSettings(), getDefaultSshKey()]);
  } catch (e) {
    return <><PageHeader title="All VPSes" /><ErrorBox error={e} /></>;
  }
  const [vps, customers, settings, key] = data;
  return (
    <>
      <AutoRefresh seconds={8} />
      <PageHeader title="All VPSes" subtitle="Every instance on this node, across all customer projects." />
      <div className="mb-8"><VpsTable vps={vps} publicIp={settings.publicIp} /></div>
      <div id="new" className="max-w-3xl">
        <CreateVpsForm customers={customers.map((c) => c.name)} plans={settings.plans} images={IMAGES} defaultKey={key} />
      </div>
    </>
  );
}
