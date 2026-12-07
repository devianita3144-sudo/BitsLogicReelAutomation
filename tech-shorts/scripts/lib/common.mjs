import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const p = (...a) => join(ROOT, ...a);
export const FPS = 30;
export const readJSON = (f, d) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : d);
export const writeJSON = (f, v) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 1)); };
export const cfgVideo = () => readJSON(join(ROOT, "..", "config.json"), {}).video || {};

// The Content Agent keeps scripts in its persistent data/ folder and passes SCRIPTS_FILE; standalone use falls back to src/scripts.json.
export const scriptsFile = () => process.env.SCRIPTS_FILE || p("src/scripts.json");
export function loadScript(ep) {
  const S = { ...readJSON(p("src/sample.json"), {}), ...readJSON(scriptsFile(), {}) };
  if (!S[ep]) throw new Error(`episode ${ep} not found in ${scriptsFile()}`);
  const s = S[ep];
  return { ...s, slug: String(s.slug || ep).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || ep };
}
// Script markup used by the Content Agent: "[spoken|SHOWN]" = say the first part, show the second.
export const spoken = (l) => l.replace(/\[([^|\]]+)\|[^\]]+\]/g, "$1");
export const shown = (l) => l.replace(/\[[^|\]]+\|([^\]]+)\]/g, "$1");

export const ffprobeDuration = (f) => parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
export const ff = (args) => execFileSync("ffmpeg", ["-y", "-v", "error", ...args], { stdio: ["ignore", "inherit", "inherit"] });

// Chromium that ships inside the npm package, so rendering works the same on a phone-triggered GitHub runner and anywhere else.
export async function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const m = await import("@sparticuz/chromium");
  return await (m.default || m).executablePath();
}
export async function bundleProject() {
  mkdirSync(p("public"), { recursive: true });
  const { bundle } = await import("@remotion/bundler");
  return bundle({ entryPoint: p("src/index.ts"), publicDir: p("public"), onProgress: () => {} });
}
export const epArg = () => {
  const ep = process.argv[2];
  if (!/^e\d+$/.test(ep || "")) { console.error("usage: node scripts/<name>.mjs eNN"); process.exit(2); }
  return ep;
};
