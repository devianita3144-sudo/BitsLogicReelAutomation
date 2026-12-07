// Test suite. Pipeline tests use a MOCK Claude (tests/fake-claude): they prove orchestration (handoff, resume, errors, approval, test mode, video build),
// NOT the quality of real Claude output. Run: node tests/run.mjs   (about 3-6 minutes, most of it video rendering)
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

const ROOT = new URL("..", import.meta.url).pathname;
const sh = (cmd, args, env = {}, cwd = ROOT) => spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 1 << 26 });
chmodSync(join(ROOT, "tests/fake-claude/claude"), 0o755);
const base = { PATH: join(ROOT, "tests/fake-claude") + ":" + process.env.PATH, AGENT_TEST_MODE: "1", AGENT_RESEARCH_MODE: "api", TTS: "espeak", RENDER_SCALE: "0.25", YT_API_KEY: "", TELEGRAM_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "" };
const results = [];
async function test(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push({ name, status: "PASS", s: Math.round((Date.now() - t0) / 1000) }); }
  catch (e) { results.push({ name, status: "FAIL", s: Math.round((Date.now() - t0) / 1000), why: String(e.message).slice(0, 1500) }); }
  const r = results.at(-1); console.log(`${r.status}  ${name} (${r.s}s)${r.why ? "\n      " + r.why.split("\n").slice(0, 6).join("\n      ") : ""}`);
}
const reset = () => { for (const d of ["data", "tech-shorts/out", "tech-shorts/src/scenes", "tech-shorts/src/timing", "tech-shorts/public/data"]) rmSync(join(ROOT, d), { recursive: true, force: true });
  writeFileSync(join(ROOT, "tech-shorts/src/episodes.generated.json"), "[]"); };
const lastRun = () => { const d = join(ROOT, "data/runs"); const f = readdirSync(d).sort().at(-1); return JSON.parse(readFileSync(join(d, f), "utf8")); };
const must = (r, what) => assert.strictEqual(r.status, 0, `${what} exited ${r.status}: ${(r.stderr || r.stdout).slice(-1200)}`);

await test("syntax: every .mjs file parses", () => {
  const files = sh("git", ["ls-files", "-co", "--exclude-standard", "*.mjs"]).stdout.split("\n").filter(Boolean);
  for (const f of files) must(sh("node", ["--check", f]), f);
});
await test("typescript: the Remotion project type-checks", () => must(sh("npx", ["tsc", "--noEmit"], {}, join(ROOT, "tech-shorts")), "tsc"));
for (const [label, file, runner] of [["unit: content checks catch invented text, wrong icons, fake numbers, repetition", "content-checks.mjs", "node"],
  ["unit: key-free research finds outliers and survives YouTube being unreachable (fixtures)", "research-rss.mjs", "node"],
  ["unit: Telegram approvals are never lost between episodes (mocked Telegram)", "telegram-inbox.mjs", "node"],
  ["unit: replies drafted (not posted), 3-day analytics, hit->remix, flop->lesson, Telegram alerts, own-channel stats (mocked)", "stages-12-14.mjs", "node"],
  ["unit: hooks stage works when research finds real outliers (mock Claude), and ignores malformed hooks", "hooks-stage.mjs", "node"],
  ["voice: Kokoro loader works, and a broken Kokoro clip falls back to espeak for that line (stub engine)", "kokoro-loader.sh", "bash"],
  ["safety: upload / reply / thumbnail are refused in test mode", "testmode-guard.mjs", "node"],
  ["safety: secret scanner flags keys/tokens and passes clean data", "secret-scan.sh", "bash"],
  ["quality: final video check rejects a bad MP4 (wrong size, no audio)", "verify-bad-video.sh", "bash"]]) {
  await test(label, () => { reset(); const r = sh(runner, [join(ROOT, "tests/cases", file)], base); must(r, file); assert(/ok\s*$/.test(r.stdout), "no ok marker: " + r.stdout.slice(-200)); });
}

reset();
await test("MOCK-LLM pipeline: failure at fact-check is recorded and stops the run", () => {
  const r = sh("node", ["agent.mjs", "run"], { ...base, STUB_FAIL: "1" });
  assert.notStrictEqual(r.status, 0, "should exit non-zero");
  const s = lastRun(); assert.strictEqual(s.failed, "factcheck"); assert.deepStrictEqual(s.done, ["research", "hooks", "strategy", "script"]);
});
await test("MOCK-LLM pipeline: resume continues after the failed stage and builds voice, music, scenes, MP4, cover", () => {
  const r = sh("node", ["agent.mjs", "run"], base); must(r, "run"); assert(/resuming after script/.test(r.stdout), "did not resume from saved state");
  const s = lastRun(); for (const st of ["factcheck", "style", "video", "framecheck", "cover"]) assert(s.done.includes(st), "missing stage " + st);
  assert(!s.done.includes("approval") && !s.approved, "must wait for approval");
  assert(existsSync(s.videoFile), "no MP4"); assert(existsSync(s.coverFile), "no cover");
  const v = JSON.parse(readFileSync(join(ROOT, "tech-shorts/out", s.episode + ".video-verdict.json"), "utf8")); assert(v.ok, "video verdict not ok: " + v.issues);
  assert(s.log.some((l) => /semantic review: line 2/.test(l)), "semantic review stage did not run");
  const d = JSON.parse(readFileSync(join(ROOT, "tech-shorts/public/data", s.episode + ".json"), "utf8")); assert.strictEqual(d.scenes[2].type, "hook", "reviewer's replacement scene was not applied");
});
await test("MOCK-LLM pipeline: approval then publish in TEST MODE uploads nothing", () => {
  must(sh("node", ["agent.mjs", "approve", "e01"], base), "approve"); must(sh("node", ["agent.mjs", "tick"], base), "tick");
  const posted = JSON.parse(readFileSync(join(ROOT, "data/posted.json"), "utf8")); assert(posted.length >= 1 && posted.every((p) => !p.youtubeId), "a youtubeId exists: something was uploaded");
  const q = join(ROOT, "tech-shorts/out/upload-queue"); assert(existsSync(q) && readdirSync(q).some((f) => f.endsWith(".mp4")), "hand-upload pack missing");
});
await test("MOCK-LLM pipeline: scene planner outage falls back to the built-in planner", () => {
  const r = sh("node", ["agent.mjs", "step", "video"], { ...base, STUB_NO_SCENES: "1" }); must(r, "step video");
  assert(lastRun().log.some((l) => /scene planner failed/.test(l)), "fallback not noted");
  const plan = JSON.parse(readFileSync(join(ROOT, "tech-shorts/src/scenes/e01.json"), "utf8")); assert.deepStrictEqual(plan.scenes, []);
});
reset();
const fails = results.filter((r) => r.status === "FAIL").length;
console.log(`\n${results.length - fails}/${results.length} passed${fails ? `, ${fails} FAILED` : ""}`);
writeFileSync(join(ROOT, "tests/last-result.json"), JSON.stringify({ when: new Date().toISOString(), results }, null, 1));
process.exit(fails ? 1 : 0);
