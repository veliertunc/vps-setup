import Link from "next/link";
import type { Vps } from "@/lib/incus";
import { bytes } from "@/lib/format";
import { CopyText, PowerButtons } from "./forms";
import { Empty, StateBadge, TypeBadge } from "./ui";

export function VpsTable({ vps, publicIp, showCustomer = true }: { vps: Vps[]; publicIp: string; showCustomer?: boolean }) {
  if (vps.length === 0) return <Empty>No VPSes yet.</Empty>;
  return (
    <div className="card overflow-x-auto p-0">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            {showCustomer && <th>Customer</th>}
            <th>State</th>
            <th>Plan</th>
            <th>Private IP</th>
            <th>RAM</th>
            <th>SSH</th>
            <th className="text-right">Power</th>
          </tr>
        </thead>
        <tbody>
          {vps.map((v) => (
            <tr key={`${v.project}/${v.name}`} className="hover:bg-zinc-900/60">
              <td>
                <Link href={`/vps/${v.project}/${v.name}`} className="font-medium text-white hover:text-sky-400">
                  {v.name}
                </Link>{" "}
                <TypeBadge type={v.type} />
                <div className="text-xs text-zinc-500">{v.image}</div>
              </td>
              {showCustomer && (
                <td>
                  {v.customer ? (
                    <Link href={`/customers/${v.customer}`} className="text-zinc-300 hover:text-sky-400">{v.customer}</Link>
                  ) : (
                    <span className="text-zinc-500">{v.project}</span>
                  )}
                </td>
              )}
              <td><StateBadge status={v.status} /></td>
              <td className="capitalize text-zinc-300">{v.plan ?? "—"}</td>
              <td className="font-mono text-xs text-zinc-300">{v.ip ?? "—"}</td>
              <td className="tabular-nums text-xs text-zinc-400">
                {v.status === "Running" ? `${bytes(v.memUsage)} / ${v.memLimit ?? "∞"}` : "—"}
              </td>
              <td>
                {v.sshPort && v.customer ? <CopyText text={`ssh -p ${v.sshPort} ${v.customer}@${publicIp}`} /> : <span className="text-zinc-600">—</span>}
              </td>
              <td className="text-right">
                <div className="inline-block"><PowerButtons project={v.project} name={v.name} status={v.status} /></div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
