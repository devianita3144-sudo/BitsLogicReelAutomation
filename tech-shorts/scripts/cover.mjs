// Cover image: still of the chosen line -> out/<ep>-cover.jpg
import { mkdirSync } from "node:fs";
import { p, epArg, chromePath, bundleProject, FPS } from "./lib/common.mjs";
import { assemble } from "./lib/assemble.mjs";

const ep = epArg();
const { data, id } = assemble(ep);
const idx = Math.max(0, Math.min(data.lines.length - 1, parseInt(process.argv[3] || "0", 10) || 0));
const { selectComposition, renderStill } = await import("@remotion/renderer");
const browserExecutable = await chromePath();
const serveUrl = await bundleProject();
const composition = await selectComposition({ serveUrl, id, browserExecutable, inputProps: {} });
const l = data.lines[idx];
mkdirSync(p("out"), { recursive: true });
const output = p("out", `${ep}-cover.jpg`);
await renderStill({ composition, serveUrl, output, frame: Math.min(composition.durationInFrames - 1, Math.round((l.s + 0.7 * (l.e - l.s)) * FPS)), imageFormat: "jpeg", jpegQuality: 90, browserExecutable, inputProps: {} });
console.log(`cover: ${output}`);
