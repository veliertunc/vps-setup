"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  changePlan, createApiToken, createCustomer, createVps, deleteCustomer, deleteVps,
  snapshot, suspendCustomer, vpsPower, type ActionState,
} from "@/app/actions";

type Plan = { name: string; cpu: string; memory: string; disk: string };
type Image = { id: string; label: string };

/* ---------- shared bits ---------- */

function Result({ state }: { state: ActionState }) {
  if (!state) return null;
  return (
    <div
      className={`mt-3 rounded-md border px-3 py-2 text-sm ${
        state.ok ? "border-emerald-800 bg-emerald-950/40 text-emerald-200" : "border-red-900 bg-red-950/40 text-red-200"
      }`}
    >
      <div>{state.message}</div>
      {state.output && (
        <details className="mt-2" open={!state.ok || /token|ssh -p/i.test(state.output)}>
          <summary className="cursor-pointer text-xs opacity-70">Command output</summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-black/50 p-2 font-mono text-xs text-zinc-300">
            {state.output}
          </pre>
        </details>
      )}
    </div>
  );
}

function Spinner() {
  return <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />;
}

function Hidden(props: Record<string, string>) {
  return (
    <>
      {Object.entries(props).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );
}

/** Refresh server data every few seconds (dashboard, VPS pages). */
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

/* ---------- customers ---------- */

export function CreateCustomerForm() {
  const [state, action, pending] = useActionState(createCustomer, null);
  return (
    <form action={action} className="card min-w-0">
      <h2 className="mb-4 font-semibold text-white">New customer</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label">Name</label>
          <input name="name" className="input" placeholder="alice" required pattern="[a-z][a-z0-9-]{1,30}" />
        </div>
        <div>
          <label className="label">Max VPSes</label>
          <input name="instances" className="input" defaultValue="3" inputMode="numeric" />
        </div>
        <div>
          <label className="label">Max vCPU</label>
          <input name="cpu" className="input" defaultValue="4" inputMode="numeric" />
        </div>
        <div>
          <label className="label">Max RAM</label>
          <input name="memory" className="input" defaultValue="4GiB" />
        </div>
        <div>
          <label className="label">Max disk</label>
          <input name="disk" className="input" defaultValue="30GiB" />
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
          <input type="checkbox" name="apiToken" className="accent-sky-500" />
          Also create a restricted API token for this customer
        </label>
      </div>
      <button className="btn-primary mt-4" disabled={pending}>
        {pending && <Spinner />} Create customer
      </button>
      <p className="mt-2 text-xs text-zinc-500">Runs scripts/customer-create.sh → restricted Incus project with quotas.</p>
      <Result state={state} />
    </form>
  );
}

export function CustomerActions({ name }: { name: string }) {
  const [suspendState, suspend, suspending] = useActionState(suspendCustomer, null);
  const [tokenState, token, tokening] = useActionState(createApiToken, null);
  const [delState, del, deleting] = useActionState(deleteCustomer, null); // redirects on success

  return (
    <div className="card space-y-5">
      <h2 className="font-semibold text-white">Account actions</h2>
      <div className="flex flex-wrap gap-2">
        <form action={suspend}>
          <Hidden name={name} />
          <button className="btn-ghost" disabled={suspending}>{suspending && <Spinner />} Suspend (stop all)</button>
        </form>
        <form action={token}>
          <Hidden name={name} />
          <button className="btn-ghost" disabled={tokening}>{tokening && <Spinner />} New API token</button>
        </form>
      </div>
      <Result state={suspendState} />
      <Result state={tokenState} />
      <form action={del} className="border-t border-zinc-800 pt-4">
        <Hidden name={name} />
        <label className="label">Terminate customer — type &quot;{name}&quot;</label>
        <div className="flex gap-2">
          <input name="confirm" className="input" placeholder={name} autoComplete="off" />
          <button className="btn-danger shrink-0" disabled={deleting}>{deleting && <Spinner />} Delete</button>
        </div>
        <p className="mt-1 text-xs text-zinc-500">Deletes every VPS, SSH forward, profile, API certificate and the project.</p>
        <Result state={delState} />
      </form>
    </div>
  );
}

/* ---------- VPS ---------- */

export function CreateVpsForm({
  customers, plans, images, defaultCustomer, defaultKey,
}: {
  customers: string[]; plans: Plan[]; images: Image[]; defaultCustomer?: string; defaultKey?: string;
}) {
  const [state, action, pending] = useActionState(createVps, null);
  const [plan, setPlan] = useState(plans[0]?.name ?? "");
  if (customers.length === 0) {
    return <div className="card text-sm text-zinc-400">Create a customer first.</div>;
  }
  return (
    <form action={action} className="card">
      <h2 className="mb-4 font-semibold text-white">New VPS</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Customer</label>
          <select name="customer" className="input" defaultValue={defaultCustomer ?? customers[0]}>
            {customers.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Hostname</label>
          <input name="name" className="input" placeholder="web1" required pattern="[a-z][a-z0-9-]{0,40}" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Plan</label>
          <div className="grid grid-cols-3 gap-2">
            {plans.map((p) => (
              <label
                key={p.name}
                className={`cursor-pointer rounded-lg border p-3 text-sm transition ${
                  plan === p.name ? "border-sky-500 bg-sky-500/10" : "border-zinc-700 hover:border-zinc-500"
                }`}
              >
                <input type="radio" name="plan" value={p.name} checked={plan === p.name} onChange={() => setPlan(p.name)} className="sr-only" />
                <div className="font-medium capitalize text-white">{p.name}</div>
                <div className="mt-1 text-xs text-zinc-400">{p.cpu} vCPU · {p.memory} · {p.disk}</div>
              </label>
            ))}
          </div>
        </div>
        <div>
          <label className="label">Operating system</label>
          <select name="image" className="input">
            {images.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Type</label>
          <label className="flex h-[38px] items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" name="vm" className="accent-violet-500" />
            Full KVM virtual machine (slower, own kernel)
          </label>
        </div>
        <div className="sm:col-span-2">
          <label className="label">SSH public key</label>
          <textarea
            name="sshKey"
            rows={3}
            className="input font-mono text-xs"
            placeholder="ssh-ed25519 AAAA... you@laptop"
            defaultValue={defaultKey}
            required
          />
        </div>
      </div>
      <button className="btn-primary mt-4" disabled={pending}>
        {pending && <Spinner />} {pending ? "Provisioning… (≈30 s, VMs longer)" : "Create VPS"}
      </button>
      <p className="mt-2 text-xs text-zinc-500">Runs scripts/vps-create.sh → fixed IP, plan limits, cloud-init user, SSH port forward.</p>
      <Result state={state} />
    </form>
  );
}

export function PowerButtons({ project, name, status }: { project: string; name: string; status: string }) {
  const [state, action, pending] = useActionState(vpsPower, null);
  const running = status === "Running";
  return (
    <div>
      <form action={action} className="flex gap-1.5">
        <Hidden project={project} name={name} />
        {!running && <button name="op" value="start" className="btn-primary" disabled={pending}>Start</button>}
        {running && <button name="op" value="restart" className="btn-ghost" disabled={pending}>Restart</button>}
        {running && <button name="op" value="stop" className="btn-ghost" disabled={pending}>Stop</button>}
        {running && state && !state.ok && (
          <button name="op" value="kill" className="btn-danger" disabled={pending}
            title="Cut power immediately, like pulling the plug">Force stop</button>
        )}
        {pending && <span className="self-center"><Spinner /></span>}
      </form>
      {state && !state.ok && <Result state={state} />}
    </div>
  );
}

export function ChangePlanForm({ project, name, current, plans }: { project: string; name: string; current: string | null; plans: Plan[] }) {
  const [state, action, pending] = useActionState(changePlan, null);
  return (
    // key: remount when the plan changes so the select's default follows the new plan.
    <form key={current ?? "none"} action={action}>
      <Hidden project={project} name={name} from={current ?? ""} />
      <label className="label">Change plan</label>
      <div className="flex gap-2">
        <select name="plan" className="input" defaultValue={current ?? undefined}>
          {plans.map((p) => (
            <option key={p.name} value={p.name}>{p.name} — {p.cpu} vCPU, {p.memory}, {p.disk}</option>
          ))}
        </select>
        <button className="btn-ghost shrink-0" disabled={pending}>{pending && <Spinner />} Apply</button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function SnapshotPanel({ project, name, snapshots }: { project: string; name: string; snapshots: { name: string; createdAt: string }[] }) {
  const [state, action, pending] = useActionState(snapshot, null);
  return (
    <div className="card">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-white">Snapshots</h2>
        <form action={action} className="flex gap-2">
          <Hidden project={project} name={name} op="create" />
          <input name="snapshot" className="input w-44" placeholder="name (optional)" pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{0,62}" />
          <button className="btn-primary shrink-0" disabled={pending}>{pending && <Spinner />} Take snapshot</button>
        </form>
      </div>
      {snapshots.length === 0 ? (
        <p className="text-sm text-zinc-500">No snapshots yet. Take one before risky changes — restore is instant.</p>
      ) : (
        <table className="table">
          <thead><tr><th>Name</th><th>Created</th><th /></tr></thead>
          <tbody>
            {snapshots.map((s) => (
              <tr key={s.name}>
                <td className="font-mono text-xs">{s.name}</td>
                <td className="text-zinc-400">{new Date(s.createdAt).toLocaleString()}</td>
                <td className="text-right">
                  <form action={action} className="inline-flex gap-1.5">
                    <Hidden project={project} name={name} snapshot={s.name} />
                    <button name="op" value="restore" className="btn-ghost" disabled={pending}
                      onClick={(e) => { if (!confirm(`Roll ${name} back to ${s.name}? Changes since then are lost.`)) e.preventDefault(); }}>
                      Restore
                    </button>
                    <button name="op" value="delete" className="btn-ghost" disabled={pending}>Delete</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Result state={state} />
    </div>
  );
}

export function DeleteVpsForm({ project, name }: { project: string; name: string }) {
  const [state, action, pending] = useActionState(deleteVps, null); // redirects on success
  return (
    <form action={action} className="card border-red-950">
      <Hidden project={project} name={name} />
      <h2 className="mb-3 font-semibold text-red-300">Delete VPS</h2>
      <label className="label">Type &quot;{name}&quot; to confirm</label>
      <div className="flex gap-2">
        <input name="confirm" className="input" placeholder={name} autoComplete="off" />
        <button className="btn-danger shrink-0" disabled={pending}>{pending && <Spinner />} Delete</button>
      </div>
      <p className="mt-1 text-xs text-zinc-500">Runs scripts/vps-delete.sh — removes the SSH forward and all data.</p>
      <Result state={state} />
    </form>
  );
}

export function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="group inline-flex items-center gap-2 rounded-md bg-black/50 px-2 py-1 font-mono text-xs text-zinc-200 hover:bg-black"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}
      title="Copy"
    >
      {text}
      <span className="text-[10px] text-zinc-500 group-hover:text-zinc-300">{copied ? "copied" : "copy"}</span>
    </button>
  );
}
