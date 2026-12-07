// Final quality gate on the MP4 itself. Exit code 1 when something is wrong (the agent stops instead of approving a broken video).
import { existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { p, epArg, loadScript, writeJSON } from "./lib/common.mjs";

const ep = epArg();
const f = p("out", `${ep}-${loadScript(ep).slug}.mp4`);
const issues = [];
if (!existsSync(f)) { console.log(`VIDEO ISSUES: ${f} does not exist`); process.exit(1); }
const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", f]).toString());
const v = j.streams.find((s) => s.codec_type === "video"), a = j.streams.find((s) => s.codec_type === "audio");
const dur = parseFloat(j.format.duration), mb = statSync(f).size / 1e6;
const SC = parseFloat(process.env.RENDER_SCALE || "1"); // tests render small; real runs are always 1080x1920
if (!v || v.width !== Math.round(1080 * SC) || v.height !== Math.round(1920 * SC)) issues.push(`size is ${v?.width}x${v?.height}, expected ${Math.round(1080 * SC)}x${Math.round(1920 * SC)}`);
if (v && v.codec_name !== "h264") issues.push(`codec ${v.codec_name}, expected h264`);
if (dur > 60) issues.push(`${dur.toFixed(1)}s is longer than a 60s Short`);
if (dur < 15) issues.push(`${dur.toFixed(1)}s is suspiciously short`);
if (!a) issues.push("no audio track");
if (mb > 49) issues.push(`${mb.toFixed(1)} MB is too big for Telegram preview (limit 50 MB)`);
let mean = null;
// ffmpeg prints volumedetect to stderr, so read it through a shell redirect.
const log = a ? (() => { try { return execFileSync("sh", ["-c", `ffmpeg -hide_banner -i "${f}" -af volumedetect -f null - 2>&1 | grep mean_volume`]).toString(); } catch { return ""; } })() : "";
const m = log.match(/mean_volume:\s*(-?[\d.]+)/);
if (m) { mean = parseFloat(m[1]); if (mean < -35) issues.push(`audio is nearly silent (mean ${mean} dB)`); }
writeJSON(p("out", `${ep}.video-verdict.json`), { ep, file: f, seconds: +dur.toFixed(1), mb: +mb.toFixed(1), meanVolume: mean, ok: !issues.length, issues });
console.log(issues.length ? `VIDEO ISSUES: ${issues.join("; ")}` : `VIDEO OK: ${dur.toFixed(1)}s, ${v.width}x${v.height}, ${mb.toFixed(1)} MB, audio ${mean} dB`);
process.exit(issues.length ? 1 : 0);
