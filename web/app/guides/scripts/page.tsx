import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { SCRIPTS_DIR } from "@/lib/run";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ScriptsPage() {
  const files = (await readdir(SCRIPTS_DIR)).filter((f) => /\.(sh|ya?ml)$/.test(f)).sort();
  const scripts = await Promise.all(files.map(async (f) => ({ f, src: await readFile(path.join(SCRIPTS_DIR, f), "utf8") })));
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/guides" className="text-sm text-zinc-500 hover:text-sky-400">← All guides</Link>
      <PageHeader title="Scripts" subtitle="Every button in this panel ends up running one of these (or a single incus command)." />
      <div className="space-y-6">
        {scripts.map(({ f, src }) => (
          <section key={f} id={f} className="card p-0">
            <h2 className="border-b border-zinc-800 px-4 py-2 font-mono text-sm text-amber-200">scripts/{f}</h2>
            <pre className="overflow-x-auto p-4 font-mono text-xs leading-5 text-zinc-300">{src}</pre>
          </section>
        ))}
      </div>
    </div>
  );
}
