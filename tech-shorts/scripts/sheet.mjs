// Frame check, part 1: renders one still per script line (plus a background-only reference), builds the contact sheet
// out/review/<ep>.jpg and measures each frame (blank scene? captions present? same as previous scene?).
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { p, epArg, writeJSON, chromePath, bundleProject, ff, FPS } from "./lib/common.mjs";
import { assemble } from "./lib/assemble.mjs";

const ep = epArg();
const { data, id } = assemble(ep);
const { selectComposition, renderStill } = await import("@remotion/renderer");
const browserExecutable = await chromePath();
const serveUrl = await bundleProject();
const comp = await selectComposition({ serveUrl, id, browserExecutable, inputProps: {} });
const ref = await selectComposition({ serveUrl, id, browserExecutable, inputProps: { bgOnly: true } });

const dir = p("out/review", ep);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const pad = (n) => String(n).padStart(2, "0");
const frames = data.lines.map((l) => Math.min(comp.durationInFrames - 1, Math.round((l.s + 0.6 * (l.e - l.s)) * FPS)));
for (let k = 0; k < frames.length; k++) {
  await renderStill({ composition: comp, serveUrl, output: join(dir, `f${pad(k)}.png`), frame: frames[k], browserExecutable, scale: 0.35, inputProps: {} });
  await renderStill({ composition: ref, serveUrl, output: join(dir, `r${pad(k)}.png`), frame: frames[k], browserExecutable, scale: 0.35, inputProps: { bgOnly: true } });
}

const W = 36, H = 64;
const gray = (f) => execFileSync("ffmpeg", ["-v", "error", "-i", f, "-vf", `scale=${W}:${H}:flags=area,format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 20 });
const region = (a, b, y0, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { s += Math.abs(a[y * W + x] - b[y * W + x]); n++; } return s / n; };
const SCENE = [6, 44], CAP = [48, 58], GAP = [46, 48];
const report = [];
let prev = null;
for (let k = 0; k < frames.length; k++) {
  const f = gray(join(dir, `f${pad(k)}.png`)), r = gray(join(dir, `r${pad(k)}.png`));
  report.push({ k, line: k, t: +(frames[k] / FPS).toFixed(2), type: data.scenes[k].type, text: data.lines[k].text,
    sceneDiff: +region(f, r, SCENE[0], SCENE[1]).toFixed(2), captionDiff: +region(f, r, CAP[0], CAP[1]).toFixed(2), gapDiff: +region(f, r, GAP[0], GAP[1]).toFixed(2),
    dupPrev: prev ? +region(f, prev, SCENE[0], SCENE[1]).toFixed(2) : null });
  prev = f;
}
writeJSON(p("out/review", `${ep}.report.json`), { ep, frames: report });
const rows = Math.ceil(frames.length / 6);
ff(["-framerate", "1", "-i", join(dir, "f%02d.png"), "-vf", `tile=6x${rows}:padding=8:color=black`, "-frames:v", "1", "-q:v", "3", p("out/review", `${ep}.jpg`)]);
console.log(`sheet: ${frames.length} frames -> out/review/${ep}.jpg`);
