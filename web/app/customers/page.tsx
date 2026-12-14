import Link from "next/link";
import { listCustomers } from "@/lib/incus";
import { bytes } from "@/lib/format";
import { CreateCustomerForm } from "@/components/forms";
import { Empty, ErrorBox, Meter, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

const n = (x: number) => String(x);

export default async function CustomersPage() {
  let customers;
  try {
    customers = await listCustomers();
  } catch (e) {
    return <><PageHeader title="Customers" /><ErrorBox error={e} /></>;
  }
  return (
    <>
      <PageHeader title="Customers" subtitle="Each customer is a restricted Incus project with its own quotas." />
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="grid content-start gap-4 md:grid-cols-2">
          {customers.length === 0 && <Empty>No customers yet — create one with the form.</Empty>}
          {customers.map((c) => (
            <Link key={c.name} href={`/customers/${c.name}`} className="card block space-y-3 transition hover:border-zinc-600">
              <div className="flex items-center justify-between">
                <span className="text-lg font-semibold text-white">{c.name}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] ${c.restricted ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>
                  {c.restricted ? "restricted" : "UNRESTRICTED"}
                </span>
              </div>
              <Meter label="VPSes" used={c.limits.instances.usage} total={c.limits.instances.limit} format={n} />
              <Meter label="vCPU" used={c.limits.cpu.usage} total={c.limits.cpu.limit} format={n} />
              <Meter label="RAM" used={c.limits.memory.usage} total={c.limits.memory.limit} format={bytes} />
              <Meter label="Disk" used={c.limits.disk.usage} total={c.limits.disk.limit} format={bytes} />
            </Link>
          ))}
        </div>
        <div className="min-w-0"><CreateCustomerForm /></div>
      </div>
    </>
  );
}
