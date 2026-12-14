import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { marked } from "marked";
import { DOCS_DIR } from "./run";

export type Guide = { slug: string; number: string; title: string };

export async function listGuides(): Promise<Guide[]> {
  const files = (await readdir(DOCS_DIR)).filter((f) => /^\d\d-.*\.md$/.test(f)).sort();
  return Promise.all(
    files.map(async (f) => {
      const md = await readFile(path.join(DOCS_DIR, f), "utf8");
      const h1 = md.match(/^# (.+)$/m)?.[1] ?? f;
      return { slug: f.replace(/\.md$/, ""), number: f.slice(0, 2), title: h1.replace(/^\d\d\s*[—-]\s*/, "") };
    }),
  );
}

export async function renderGuide(slug: string): Promise<string | null> {
  if (!/^\d\d-[a-z0-9-]+$/.test(slug)) return null; // no path traversal
  let md: string;
  try {
    md = await readFile(path.join(DOCS_DIR, `${slug}.md`), "utf8");
  } catch {
    return null;
  }
  // Docs are our own repo files. Rewrite links between guides / to scripts for the panel.
  const html = await marked.parse(md, { gfm: true });
  return html
    .replace(/href="(\d\d-[a-z0-9-]+)\.md(#[^"]*)?"/g, 'href="/guides/$1$2"')
    .replace(/href="\.\.\/scripts\/?([^"]*)"/g, 'href="/guides/scripts#$1"');
}
