// Renders the final 1080x1920 H.264 MP4 -> out/<ep>-<slug>.mp4, then verifies it.
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { p, epArg, chromePath, bundleProject } from "./lib/common.mjs";
import { assemble } from "./lib/assemble.mjs";

const ep = epArg();
const { id, slug } = assemble(ep);
const { selectComposition, renderMedia } = await import("@remotion/renderer");
const browserExecutable = await chromePath();
const serveUrl = await bundleProject();
const composition = await selectComposition({ serveUrl, id, browserExecutable, inputProps: {} });
mkdirSync(p("out"), { recursive: true });
const outputLocation = p("out", `${ep}-${slug}.mp4`);
let last = -1;
await renderMedia({ composition, serveUrl, codec: "h264", crf: 23, scale: parseFloat(process.env.RENDER_SCALE || "1"), pixelFormat: "yuv420p", outputLocation, browserExecutable, inputProps: {},
  onProgress: ({ progress }) => { const pc = Math.floor(progress * 10); if (pc !== last) { last = pc; console.log(`render ${pc * 10}%`); } } });
console.log(`rendered ${outputLocation}`);
execFileSync("node", [p("scripts/verify-video.mjs"), ep], { stdio: "inherit" });
