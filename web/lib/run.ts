import "server-only";
import { execFile } from "node:child_process";
import path from "node:path";

/** Repo paths. The panel lives in <repo>/web and drives <repo>/scripts. */
export const REPO_DIR = process.env.VPS_REPO_DIR ?? path.resolve(process.cwd(), "..");
export const SCRIPTS_DIR = path.join(REPO_DIR, "scripts");
export const DOCS_DIR = path.join(REPO_DIR, "docs");

export type RunResult = { ok: boolean; code: number; output: string };

/**
 * Run a program without a shell (arguments are passed as an array, never interpolated),
 * returning combined stdout+stderr. Never throws.
 */
export function run(file: string, args: string[], timeoutMs = 10 * 60_000): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      { cwd: REPO_DIR, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LANG: "C.UTF-8" } },
      (err, stdout, stderr) => {
        const output = stripAnsi(`${stdout}${stderr}`).trim();
        const code = err ? (typeof err.code === "number" ? err.code : 1) : 0;
        resolve({ ok: !err, code, output: output || (err ? err.message : "") });
      },
    );
    // Commands like `incus project create` read YAML from stdin when it isn't a TTY;
    // close it so they never wait for input.
    child.stdin?.end();
  });
}

/** Run one of the repo's scripts/*.sh. */
export function runScript(name: string, args: string[]) {
  return run(path.join(SCRIPTS_DIR, name), args);
}

function stripAnsi(s: string) {
  // Progress bars from `incus launch` use \r and ANSI codes; keep only final lines.
  return s
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, "")
    .split("\n")
    .map((line) => line.split("\r").filter(Boolean).pop() ?? "")
    .join("\n");
}
