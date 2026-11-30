import { existsSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const demoDir = import.meta.dir;
const repoRoot = path.resolve(demoDir, "..");
const mode = (process.argv[2] ?? "render") as "preview" | "draft" | "render";

async function runChecked(cmd: string[], cwd: string, label: string): Promise<void> {
  const proc = Bun.spawn(cmd, {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
    stdin: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`${label} failed with exit code ${code}`);
  }
}

async function waitForServer(url: string, timeoutMs = 20_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function findLatestMp4(rendersDir: string): string {
  if (!existsSync(rendersDir)) {
    throw new Error(`Missing renders directory: ${rendersDir}`);
  }
  const files = readdirSync(rendersDir)
    .filter((f) => f.endsWith(".mp4") && !f.endsWith(".tmp.mp4"))
    .map((f) => {
      const fullPath = path.join(rendersDir, f);
      return { fullPath, mtimeMs: statSync(fullPath).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (files.length === 0) {
    throw new Error(`No rendered .mp4 found in ${rendersDir}`);
  }
  return files[0]!.fullPath;
}

async function masterTruePeak(rendersDir: string): Promise<void> {
  const latestMp4 = findLatestMp4(rendersDir);
  const tmpMp4 = latestMp4.replace(/\.mp4$/, ".tmp.mp4");
  console.log(`Mastering broadcast true-peak headroom (<= -1.6 dBFS) on ${path.basename(latestMp4)} ...`);
  await runChecked(
    [
      "ffmpeg",
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      latestMp4,
      "-c:v",
      "copy",
      "-af",
      "alimiter=limit=-1.6dB:attack=2:release=40:level=false",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      tmpMp4,
    ],
    demoDir,
    "ffmpeg true-peak mastering",
  );
  rmSync(latestMp4, { force: true });
  renameSync(tmpMp4, latestMp4);
}

if (!existsSync(path.join(repoRoot, "dist", "index.html"))) {
  console.log("Building production bundle in repo root first...");
  await runChecked(["bun", "run", "build"], repoRoot, "bun run build");
}

console.log("Starting static preview server on http://localhost:5173 ...");
const previewProc = Bun.spawn(
  ["bun", "--bun", "vite", "preview", "--port", "5173", "--strictPort"],
  {
    cwd: repoRoot,
    stdout: "pipe",
    stderr: "pipe",
  },
);

try {
  await waitForServer("http://localhost:5173");
  console.log("Preview server is ready.");

  if (mode === "preview") {
    await runChecked(["bunx", "astrake-recorder", "studio", "preview", "."], demoDir, "studio preview");
  } else if (mode === "draft") {
    await runChecked(["bunx", "astrake-recorder", "studio", "render", ".", "--draft"], demoDir, "studio render --draft");
    await masterTruePeak(path.join(demoDir, "renders"));
    await runChecked(["bunx", "astrake-recorder", "qa", "."], demoDir, "astrake-recorder qa");
  } else {
    await runChecked(["bunx", "astrake-recorder", "studio", "render", "."], demoDir, "studio render");
    await masterTruePeak(path.join(demoDir, "renders"));
    await runChecked(["bunx", "astrake-recorder", "qa", "."], demoDir, "astrake-recorder qa");
  }
} finally {
  previewProc.kill();
  await previewProc.exited.catch(() => {});
}
