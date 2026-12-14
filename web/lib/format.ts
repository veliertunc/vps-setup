export function bytes(n: number): string {
  if (!n || n < 0) return "0 B";
  const u = ["B", "KiB", "MiB", "GiB", "TiB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i >= 3 ? 1 : 0)} ${u[i]}`;
}

/** Parse an Incus size like "10GiB", "512MiB", "5GB" or "1073741824" into bytes (-1 if unknown). */
export function sizeToBytes(s: string | null | undefined): number {
  const m = s?.match(/^(\d+(?:\.\d+)?)(B|KiB|MiB|GiB|TiB|kB|KB|MB|GB|TB)?$/);
  if (!m) return -1;
  const unit = m[2] ?? "B";
  const pow = { B: 0, KiB: 1, MiB: 2, GiB: 3, TiB: 4, kB: 1, KB: 1, MB: 2, GB: 3, TB: 4 }[unit] ?? 0;
  return Math.round(Number(m[1]) * (unit.includes("i") ? 1024 : 1000) ** pow);
}

export function pct(used: number, total: number) {
  return total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
}

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
