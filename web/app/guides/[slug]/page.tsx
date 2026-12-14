import Link from "next/link";
import { notFound } from "next/navigation";
import { listGuides, renderGuide } from "@/lib/guides";

export const dynamic = "force-dynamic";

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [html, guides] = await Promise.all([renderGuide(slug), listGuides()]);
  if (!html) notFound();
  const i = guides.findIndex((g) => g.slug === slug);
  const prev = guides[i - 1];
  const next = guides[i + 1];
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/guides" className="text-sm text-zinc-500 hover:text-sky-400">← All guides</Link>
      {/* Content is the repo's own markdown (trusted), rendered server-side. */}
      <article className="prose-guide mt-4" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="mt-12 flex justify-between border-t border-zinc-800 pt-4 text-sm">
        {prev ? <Link href={`/guides/${prev.slug}`} className="text-sky-400">← {prev.title}</Link> : <span />}
        {next ? <Link href={`/guides/${next.slug}`} className="text-sky-400">{next.title} →</Link> : <span />}
      </div>
    </div>
  );
}
