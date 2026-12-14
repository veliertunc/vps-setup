import Link from "next/link";
import { listGuides } from "@/lib/guides";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function GuidesPage() {
  const guides = await listGuides();
  return (
    <>
      <PageHeader title="Guides" subtitle="The step-by-step course this panel is built on (docs/*.md)." />
      <div className="grid max-w-4xl gap-3">
        {guides.map((g) => (
          <Link key={g.slug} href={`/guides/${g.slug}`} className="card flex items-center gap-4 py-4 transition hover:border-zinc-600">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-zinc-800 font-mono text-sm text-sky-300">{g.number}</span>
            <span className="font-medium text-zinc-100">{g.title}</span>
          </Link>
        ))}
        <Link href="/guides/scripts" className="card flex items-center gap-4 py-4 transition hover:border-zinc-600">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-zinc-800 font-mono text-sm text-amber-300">sh</span>
          <span className="font-medium text-zinc-100">Scripts the panel runs</span>
        </Link>
      </div>
    </>
  );
}
