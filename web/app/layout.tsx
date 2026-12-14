import type { Metadata } from "next";
import Link from "next/link";
import { NavLink } from "@/components/nav-link";
import "./globals.css";

export const metadata: Metadata = {
  title: "VPS Panel — WSL Lab",
  description: "Admin panel for the Incus VPS lab",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="flex min-h-screen">
          <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 px-3 py-5">
            <Link href="/" className="mb-8 flex items-center gap-2 px-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-sky-600 text-sm font-bold text-white">V</span>
              <span>
                <span className="block text-sm font-semibold text-white">VPS Panel</span>
                <span className="block text-[11px] text-zinc-500">Incus · WSL lab</span>
              </span>
            </Link>
            <nav className="flex flex-col gap-1 text-sm">
              <NavLink href="/">Dashboard</NavLink>
              <NavLink href="/customers">Customers</NavLink>
              <NavLink href="/vps">All VPSes</NavLink>
              <NavLink href="/guides">Guides</NavLink>
            </nav>
            <div className="mt-auto px-2 text-[11px] leading-5 text-zinc-600">
              Runs scripts/*.sh and the incus CLI on this node. Admin only — bound to 127.0.0.1.
            </div>
          </aside>
          <main className="min-w-0 flex-1 px-8 py-7">{children}</main>
        </div>
      </body>
    </html>
  );
}
