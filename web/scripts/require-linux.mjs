// Guard for web/'s npm scripts: the panel runs inside Ubuntu WSL (it calls `incus` and
// scripts/*.sh), and `npm install` from Windows would fetch Windows-only Next.js binaries
// that then break the Linux build. Run from the repo root instead, which goes through WSL.
if (process.platform === "win32") {
  const task = process.env.npm_lifecycle_event?.replace(/^pre/, "") || "this";
  const root = { install: "setup", dev: "dev", build: "build", start: "panel:start" }[task] ?? "help";
  console.error(
    `\n✗ Don't run "npm ${task === "install" ? "install" : `run ${task}`}" in web/ from Windows.\n` +
      `  From the repo root run:  npm run ${root}   (it runs inside Ubuntu WSL)\n`,
  );
  process.exit(1);
}
