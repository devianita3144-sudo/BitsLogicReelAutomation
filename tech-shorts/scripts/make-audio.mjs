// Procedural background music (no downloads, no copyright) + ducked mix with the voice -> public/audio/<ep>.mp3
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { p, epArg, readJSON, ff } from "./lib/common.mjs";

const ep = epArg();
const timing = readJSON(p("src/timing", ep + ".json"));
if (!timing) throw new Error(`no timing for ${ep}: run scripts/make-voice.mjs ${ep} first`);

const sr = 44100;
const dur = timing.total + 1;
const N = Math.floor(dur * sr);
const buf = new Float32Array(N);
const rng = ((a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })((parseInt(ep.replace(/\D/g, ""), 10) || 1) * 7919);
const root = [57, 55, 53, 52, 50, 48][Math.floor(rng() * 6)];
const bpm = 84 + Math.floor(rng() * 20);
const beat = 60 / bpm, bar = beat * 4;
const prog = [[0, -4, -7, -5], [0, -3, -7, -2], [0, -5, -9, -7]][Math.floor(rng() * 3)];
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const CH = [0, 3, 7, 10];
const arp = [0, 2, 1, 3, 2, 1, 3, 2];

for (let b = 0; b * bar < dur; b++) {
  const r = root + prog[b % prog.length];
  const t0 = b * bar;
  for (const iv of CH) { // warm pad
    const f = hz(r - 12 + iv);
    const n0 = Math.floor(t0 * sr), n1 = Math.min(N, Math.floor((t0 + bar + 0.5) * sr));
    for (let n = n0; n < n1; n++) {
      const t = (n - n0) / sr, env = Math.min(1, t / 0.4) * Math.min(1, (bar + 0.5 - t) / 0.5);
      buf[n] += 0.045 * env * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2.003 * t));
    }
  }
  for (let e = 0; e < 8; e++) { // plucked arpeggio
    const f = hz(r + 12 + CH[arp[e]]);
    const s0 = t0 + e * beat / 2;
    const n0 = Math.floor(s0 * sr), n1 = Math.min(N, n0 + Math.floor(0.7 * sr));
    for (let n = n0; n < n1; n++) { const t = (n - n0) / sr; buf[n] += 0.09 * Math.exp(-t * 6) * Math.sin(2 * Math.PI * f * t); }
  }
  for (const k of [0, 2]) { // soft kick on beats 1 and 3
    const n0 = Math.floor((t0 + k * beat) * sr), n1 = Math.min(N, n0 + Math.floor(0.2 * sr));
    for (let n = n0; n < n1; n++) { const t = (n - n0) / sr; buf[n] += 0.16 * Math.exp(-t * 18) * Math.sin(2 * Math.PI * (50 + 70 * Math.exp(-t * 30)) * t); }
  }
}
const a = 1 - Math.exp((-2 * Math.PI * 2500) / sr); // gentle low-pass: warm, not harsh
let y = 0, peak = 0;
for (let n = 0; n < N; n++) { y += a * (buf[n] - y); buf[n] = y; peak = Math.max(peak, Math.abs(y)); }
const pcm = Buffer.alloc(44 + N * 2);
pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + N * 2, 4); pcm.write("WAVEfmt ", 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
pcm.writeUInt32LE(sr, 24); pcm.writeUInt32LE(sr * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(N * 2, 40);
for (let n = 0; n < N; n++) {
  const fade = Math.min(1, n / sr, (N - n) / sr);
  pcm.writeInt16LE(Math.round((buf[n] / (peak || 1)) * 0.5 * fade * 32767), 44 + n * 2);
}
mkdirSync(p("public/audio"), { recursive: true });
const music = p("public/audio", `${ep}-music.wav`);
writeFileSync(music, pcm);

// Music ducks under the voice (sidechain), then the whole mix is loudness-normalised for Shorts.
ff(["-i", p("public/audio", `${ep}-voice.wav`), "-i", music, "-filter_complex",
  "[1:a]volume=0.55[m];[m][0:a]sidechaincompress=threshold=0.03:ratio=10:attack=15:release=350[duck];[0:a][duck]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-15:TP=-1.5:LRA=11[out]",
  "-map", "[out]", "-t", String(timing.total), "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "160k", p("public/audio", `${ep}.mp3`)]);
const vd = execFileSync("ffmpeg", ["-hide_banner", "-i", p("public/audio", `${ep}.mp3`), "-af", "volumedetect", "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] });
console.log(`audio: bpm ${bpm}, mix ok`);
