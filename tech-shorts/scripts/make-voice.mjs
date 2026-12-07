// Script lines -> one voice track + exact per-line / per-word timing (src/timing/<ep>.json). The agent expects these names.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { p, epArg, loadScript, spoken, shown, ff, ffprobeDuration, writeJSON, cfgVideo, FPS } from "./lib/common.mjs";
import { makeTTS, espeak } from "./lib/tts.mjs";

const ep = epArg();
const sc = loadScript(ep);
const V = cfgVideo();
const tts = await makeTTS({ provider: process.env.TTS || V.tts || "auto", voice: V.voice || "af_heart", speed: V.speed || 1 });
const dir = p(".cache/voice", ep);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

const raw = [];
for (let i = 0; i < sc.lines.length; i++) {
  const f = join(dir, `raw${i}.wav`);
  let d = 0;
  try { await tts.say(spoken(sc.lines[i]), f); d = ffprobeDuration(f); } catch (e) { d = 0; }
  const nWords = spoken(sc.lines[i]).split(/\s+/).length;
  if (!(d > 0.12 * nWords) && tts !== espeak) { console.log(`  line ${i}: ${tts.name} gave a broken clip (${d.toFixed(2)}s), using espeak-ng for this line`); await espeak.say(spoken(sc.lines[i]), f); d = ffprobeDuration(f); }
  raw.push(d);
}
const GAP = 0.12, LEAD = 0.2, TAIL = 0.6, MAX = V.maxSeconds || 58;
const sum = raw.reduce((a, b) => a + b, 0) + GAP * (raw.length - 1) + LEAD + TAIL;
const tempo = Math.min(1.35, Math.max(1, sum / MAX)); // Shorts must stay under a minute: speak a little faster if needed
const norm = [];
for (let i = 0; i < raw.length; i++) {
  const out = join(dir, `n${i}.wav`);
  ff(["-i", join(dir, `raw${i}.wav`), "-af", tempo > 1.005 ? `atempo=${tempo.toFixed(3)}` : "anull", "-ar", "24000", "-ac", "1", out]);
  norm.push(ffprobeDuration(out));
}
const silence = (name, sec) => { const f = join(dir, name + ".wav"); ff(["-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(sec), f]); return f; };
const lines = [];
const list = [silence("lead", LEAD)];
let t = LEAD;
norm.forEach((d, i) => {
  const text = shown(sc.lines[i]).trim();
  const ws = text.split(/\s+/).filter(Boolean);
  const wt = ws.map((w) => w.length + 1);
  const tot = wt.reduce((a, b) => a + b, 0);
  let c = t;
  const words = ws.map((w, k) => { const dur = (wt[k] / tot) * d; const o = { w, s: +c.toFixed(3), e: +(c + dur).toFixed(3) }; c += dur; return o; });
  lines.push({ i, s: +t.toFixed(3), e: +(t + d).toFixed(3), text, words });
  list.push(join(dir, `n${i}.wav`));
  t += d + GAP;
  if (i < norm.length - 1) list.push(silence(`g${i}`, GAP));
});
list.push(silence("tail", TAIL));
const total = +(t - GAP + TAIL).toFixed(3);
writeFileSync(join(dir, "list.txt"), list.map((f) => `file '${f}'`).join("\n"));
mkdirSync(p("public/audio"), { recursive: true });
ff(["-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-c", "copy", p("public/audio", `${ep}-voice.wav`)]);
writeJSON(p("src/timing", `${ep}.json`), { ep, fps: FPS, tts: tts.name, tempo: +tempo.toFixed(3), total, lines });
console.log(`voice: ${tts.name}, ${lines.length} lines, ${total}s${tempo > 1.005 ? ` (sped up x${tempo.toFixed(2)} to fit ${MAX}s)` : ""}`);
if (total > MAX + 0.5) console.log(`WARNING: still ${total}s after speed-up: shorten the script`);
