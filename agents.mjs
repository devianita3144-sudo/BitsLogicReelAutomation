// The 12 agents from the reel, adapted to Bitsnlogic (YouTube Shorts, code-drawn "box world" videos).
// Each agent reads/writes the shared JSON store, so any step can be re-run on its own.
import { readFileSync, existsSync, writeFileSync, statSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { ask, work } from "./lib/llm.mjs";
import { cfg, ROOT, DATA, hookBank, contentMap, lessons, posted, readJSON, writeJSON } from "./lib/store.mjs";
import * as yt from "./lib/youtube.mjs";
import * as ytfree from "./lib/ytfree.mjs";
import * as tg from "./lib/telegram.mjs";

const prompt = (name, vars) =>
  readFileSync(join(ROOT, "prompts", name + ".md"), "utf8").replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? "");
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const P = () => resolve(ROOT, cfg().video.project); // tech-shorts folder
// Built-in video engine (tech-shorts/ in this repo). Used whenever its files exist; a different tech-shorts folder without them keeps the old flow where Claude Code builds each episode by hand.
export const hasEngine = () => existsSync(join(P(), "scripts/make-voice.mjs")) && existsSync(join(P(), "src/Episode.tsx"));
// With the built-in engine the scripts live in data/ so they persist between GitHub Actions runs (data/ is saved to the agent-data branch).
export const scriptsPath = () => (hasEngine() ? join(DATA, "scripts.json") : join(P(), "src/scripts.json"));
const eng = (name, args, stdio = "inherit") => { process.env.SCRIPTS_FILE = scriptsPath(); return execFileSync("node", [`scripts/${name}.mjs`, ...args], { cwd: P(), stdio }); };
const SCENE_ICONS = ["bolt", "wifi", "lock", "cloud", "clock", "chip", "screen", "wave", "magnet", "question"];
const SCENE_SCHEMA = { type: "object", required: ["scenes"], properties: { scenes: { type: "array", items: { type: "object", required: ["type"], properties: {
  type: { type: "string", enum: ["hook", "bigNumber", "flow", "compare", "icon", "stack", "twist"] }, text: { type: "string" }, sub: { type: "string" }, number: { type: "string" }, label: { type: "string" },
  items: { type: "array", items: { type: "string" } }, left: { type: "string" }, right: { type: "string" }, icon: { type: "string", enum: SCENE_ICONS }, chapter: { type: "string" } } } } } };
const words = (lines) => lines.join(" ").replace(/\[([^|\]]+)\|[^\]]+\]/g, "$1").split(/\s+/).filter(Boolean).length;
const shown = (lines) => lines.map((l, i) => `${i}: ${l}`).join("\n");

// 1. RESEARCH: last N uploads of each niche channel -> outliers (views >= multiple x that channel's median)
// mode "browser": Claude opens YouTube in Chrome and reads the numbers off the pages (no API key needed).
// mode "api": YouTube Data API (needs YT_API_KEY).
// Key-free research (research.mode "rss", or "auto" when there is no YT_API_KEY): the public search page finds channels with popular Shorts-length videos,
// each channel's public RSS feed gives its recent uploads with view counts, and a video at >= outlierMultiple x the channel's median is an outlier.
async function researchRss(s) {
  const c = cfg().research, found = [], ids = new Map();
  const known = readJSON(discoveredPath(), []).filter((d) => d.keep !== false && d.channelId);
  for (const d of known) ids.set(d.channelId, d.handle);
  let searched = 0;
  for (const q of c.searches.slice(0, 3)) {
    try { for (const v of await ytfree.searchVideos(q)) if (!ids.has(v.channelId) && ids.size < c.maxDiscover + known.length) ids.set(v.channelId, v.channel); searched++; }
    catch (e) { s.note(`research: search "${q}" failed: ${e.message}`); }
  }
  const discovered = readJSON(discoveredPath(), []);
  for (const [channelId, name] of ids) {
    try {
      const f = await ytfree.channelFeed(channelId);
      if (!discovered.some((d) => d.channelId === channelId)) discovered.push({ handle: name || f.title, channelId, why: "found by search (rss mode)", found: s.date });
      const norm = median(f.videos.map((v) => v.views)) || 1;
      for (const v of f.videos) if (v.views >= norm * c.outlierMultiple) found.push({ id: v.id, title: v.title, views: v.views, channel: f.title, multiple: +(v.views / norm).toFixed(1) });
      s.note(`research: ${f.title}: ${f.videos.length} videos, normal ${norm.toLocaleString()} views`);
    } catch (e) { s.note(`research: channel ${channelId} failed: ${e.message}`); }
  }
  writeJSON(discoveredPath(), discovered);
  await ownStatsRss(s);
  s.outliers = found.sort((a, b) => b.multiple - a.multiple).slice(0, 12);
  s.note(s.outliers.length ? `research: ${s.outliers.length} outliers (no API key needed): ` + s.outliers.slice(0, 4).map((o) => `"${o.title}" ${o.multiple}x`).join(", ")
    : `research: no outliers found${searched ? "" : " (YouTube search pages unreachable)"}; strategy falls back to the content map`);
}

// Our own channel's recent uploads + views from its public RSS feed: feeds "our normal" into strategy and the 3-day analytics check (no login needed).
async function ownStatsRss(s) {
  if (!cfg().myChannel || /REPLACE/.test(cfg().myChannel)) return;
  try {
    const idFile = join(DATA, "own-channel.json");
    let own = readJSON(idFile, null);
    if (!own?.id || own.handle !== cfg().myChannel) { own = { handle: cfg().myChannel, id: await ytfree.channelIdFromHandle(cfg().myChannel) }; if (own.id) writeJSON(idFile, own); }
    if (!own.id) return s.note(`research: could not find the channel id for ${cfg().myChannel}`);
    const f = await ytfree.channelFeed(own.id);
    if (!f.videos.length) return;
    const med = median(f.videos.map((v) => v.views)) || 1;
    writeJSON(channelStatsPath(), { date: s.date, median: med, shorts: f.videos.map((v) => ({ title: v.title, views: v.views, multiple: +(v.views / med).toFixed(2) })) });
    s.note(`research: our channel: ${f.videos.length} recent uploads, normal ${med.toLocaleString()} views`);
  } catch (e) { s.note(`research: our channel stats failed: ${e.message}`); }
}

export async function research(s) {
  const c = cfg().research;
  const mode = c.mode === "auto" ? (yt.hasKey() ? "api" : "rss") : c.mode || "browser";
  if (mode === "browser") return researchBrowser(s);
  if (mode === "rss") return researchRss(s);
  if (!yt.hasKey()) { s.note("research: no YT_API_KEY, skipped (strategy will use the content map only)"); s.outliers = []; return; }
  const found = [], chans = [];
  for (const h of c.channels.filter((x) => !x.includes("REPLACE"))) {
    try { chans.push(await yt.channelByHandle(h)); } catch (e) { s.note(`research: ${h} failed: ${e.message}`); }
  }
  // No fixed channel list (or room left): discover niche channels from the configured searches.
  if (chans.length < c.maxDiscover) {
    const discovered = readJSON(discoveredPath(), []);
    const ids = new Set(discovered.filter((d) => d.keep !== false && d.channelId).map((d) => d.channelId));
    for (const q of c.searches.slice(0, 3)) {
      try { for (const id of await yt.searchChannelIds(q, 10)) ids.add(id); } catch (e) { s.note(`research: search "${q}" failed: ${e.message}`); }
    }
    const have = new Set(chans.map((x) => x.id));
    const extra = await yt.channelsByIds([...ids].filter((id) => !have.has(id)).slice(0, c.maxDiscover - chans.length)).catch((e) => { s.note(`research: channel lookup failed: ${e.message}`); return []; });
    for (const ch of extra) {
      chans.push(ch);
      if (!discovered.some((d) => d.channelId === ch.id)) discovered.push({ handle: ch.handle, channelId: ch.id, why: "found by search (api mode)", found: s.date });
    }
    writeJSON(discoveredPath(), discovered);
  }
  for (const ch of chans) {
    try {
      let vids = await yt.lastUploads(ch.uploads, c.lastN);
      if (c.shortsOnly) vids = vids.filter((v) => v.seconds <= c.maxSeconds);
      const norm = median(vids.map((v) => v.views)) || 1;
      for (const v of vids) if (v.views >= norm * c.outlierMultiple) found.push({ ...v, channel: ch.title, multiple: +(v.views / norm).toFixed(1) });
      s.note(`research: ${ch.title}: ${vids.length} videos, normal ${norm.toLocaleString()} views`);
    } catch (e) { s.note(`research: ${ch.title} failed: ${e.message}`); }
  }
  s.outliers = found.sort((a, b) => b.multiple - a.multiple).slice(0, 12);
  s.note(`research: ${s.outliers.length} outliers: ` + s.outliers.slice(0, 4).map((o) => `"${o.title}" ${o.multiple}x`).join(", "));
}

const discoveredPath = () => join(DATA, "discovered-channels.json");
const channelStatsPath = () => join(DATA, "channel-stats.json");
const ourPerformance = () => {
  const st = readJSON(channelStatsPath(), null);
  if (!st) return "(unknown yet)";
  const s = [...st.shorts].sort((a, b) => b.views - a.views);
  return `Our normal is ${st.median} views. Best: ` + s.slice(0, 5).map((v) => `"${v.title}" ${v.multiple}x`).join("; ") +
    ". Worst: " + s.slice(-3).map((v) => `"${v.title}" ${v.multiple}x`).join("; ");
};
async function researchBrowser(s) {
  const c = cfg().research;
  const shots = join(DATA, "research-shots", s.date);
  mkdirSync(shots, { recursive: true });
  const mcp = join(DATA, "mcp-browser.json");
  const args = [join(ROOT, "node_modules/@playwright/mcp/cli.js"), "--browser", "chrome", "--isolated", "--viewport-size", "1280,1000",
    "--output-dir", shots, "--image-responses", "omit"];
  if (!c.showBrowser) args.push("--headless");
  writeJSON(mcp, { mcpServers: { playwright: { command: process.execPath, args } } });
  const known = c.channels.filter((x) => !x.includes("REPLACE"));
  const discovered = readJSON(discoveredPath(), []);
  const channels = [...new Set([...known, ...discovered.filter((d) => d.keep !== false).map((d) => d.handle)])];
  s.note(`research: opening YouTube in Chrome (${channels.length} channels, ${c.searches.length} searches)...`);
  const r = await ask(prompt("research", { channel: cfg().channel, myChannel: cfg().myChannel, niche: cfg().niche, multiple: c.outlierMultiple, lastN: c.lastN,
    channels: channels.join(", ") || "(none yet, skip step 1)", searches: c.searches.map((x) => `"${x}"`).join(", "),
    maxDiscover: c.maxDiscover, maxPages: c.maxPages,
    made: contentMap.get().filter((m) => m.status === "made").map((m) => m.topic).join("; ") }), {
    model: cfg().models.research || cfg().models.text, mcpConfig: mcp, allow: "mcp__playwright", cwd: shots,
    system: "You are a careful YouTube research analyst operating a real web browser. Report only numbers you actually saw on the page.",
    schema: { type: "object", required: ["ownShorts", "outliers", "channelsChecked", "discovered"], properties: {
      ownShorts: { type: "array", items: { type: "object", required: ["title", "views"], properties: { title: { type: "string" }, views: { type: "integer" }, url: { type: "string" } } } },
      outliers: { type: "array", items: { type: "object", required: ["title", "url", "channel", "views", "channelNormal"], properties: {
        title: { type: "string", description: "exact title as shown, nothing added" }, url: { type: "string" }, channel: { type: "string" }, views: { type: "integer" },
        channelNormal: { type: "integer", description: "median views of that channel's recent Shorts" },
        onTopic: { type: "boolean", description: "true only if the topic fits our niche (a tech/everyday-object 'why/how' explainer); false for vlogs, gadget unboxings, prayers, memes" },
        note: { type: "string", description: "your remarks, e.g. why it worked; never put remarks in title" } } } },
      channelsChecked: { type: "array", items: { type: "object", required: ["handle", "shortsSeen", "median"], properties: { handle: { type: "string" }, shortsSeen: { type: "integer" }, median: { type: "integer" } } } },
      discovered: { type: "array", items: { type: "object", required: ["handle", "why"], properties: { handle: { type: "string" }, why: { type: "string" } } } } } } });
  const off = r.outliers.filter((o) => o.onTopic === false).length;
  if (off) s.note(`research: dropped ${off} off-topic outliers`);
  // Trust the channel medians it measured over a per-outlier number (guards against a misread like "1.7" for 1,700).
  const h = (x) => (String(x).match(/@[\w.-]+/) || [String(x)])[0].toLowerCase();
  for (const o of r.outliers) { const ch = r.channelsChecked.find((c) => h(c.handle) === h(o.channel) || String(o.channel).toLowerCase().includes(h(c.handle))); if (ch?.median) o.channelNormal = ch.median; }
  s.outliers = r.outliers.filter((o) => o.views && o.channelNormal >= 50 && o.onTopic !== false).map((o) => ({ ...o, id: (o.url.match(/shorts\/([\w-]{6,})|v=([\w-]{6,})/) || [])
    .slice(1).find(Boolean), multiple: +(o.views / o.channelNormal).toFixed(1) })).filter((o) => o.multiple >= c.outlierMultiple)
    .sort((a, b) => b.multiple - a.multiple).slice(0, 15);
  s.channelsChecked = r.channelsChecked;
  s.shots = readdirSync(shots).filter((f) => /\.(png|jpe?g)$/i.test(f)).map((f) => join(shots, f));
  for (const d of r.discovered) if (!discovered.some((x) => x.handle.toLowerCase() === d.handle.toLowerCase())) discovered.push({ ...d, found: s.date });
  writeJSON(discoveredPath(), discovered);
  if (r.ownShorts?.length) {
    const med = median(r.ownShorts.map((v) => v.views)) || 1;
    writeJSON(channelStatsPath(), { date: s.date, median: med, shorts: r.ownShorts.map((v) => ({ ...v, multiple: +(v.views / med).toFixed(2) })) });
    s.note(`research: our channel: ${r.ownShorts.length} Shorts, normal ${med.toLocaleString()} views, best "${[...r.ownShorts].sort((a, b) => b.views - a.views)[0].title}"`);
  }
  for (const ch of r.channelsChecked) s.note(`research: ${ch.handle}: ${ch.shortsSeen} Shorts, normal ${ch.median.toLocaleString()} views`);
  s.note(`research: ${s.outliers.length} outliers, ${s.shots.length} screenshots, ${r.discovered.length} channels discovered. Top: ` +
    s.outliers.slice(0, 3).map((o) => `"${o.title}" ${o.multiple}x`).join(", "));
}

// 2. HOOK: how each outlier starts -> hook bank
export async function hooks(s) {
  if (!s.outliers?.length) return s.note("hooks: no outliers today, bank unchanged");
  const bank = hookBank.get();
  const r = await ask(prompt("hooks", { niche: cfg().niche,
    outliers: s.outliers.map((o) => `- "${o.title}" (${o.channel}, ${o.views.toLocaleString()} views, ${o.multiple}x normal) ${o.description?.slice(0, 160) || ""}`).join("\n"),
    bank: bank.slice(-40).map((b) => "- " + b.hook).join("\n") || "(empty)" }), {
    schema: { type: "object", required: ["hooks"], properties: { hooks: { type: "array", items: { type: "object", required: ["hook", "type", "sourceTitle", "topic"],
      properties: { hook: { type: "string" }, type: { type: "string" }, sourceTitle: { type: "string" }, topic: { type: "string", description: "the underlying topic, 2-6 words" } } } } } } });
  const add = (r.hooks || []).filter((h) => h && h.hook && h.topic).map((h) => { const o = s.outliers.find((x) => x.title === h.sourceTitle) || {}; return { ...h, views: o.views, multiple: o.multiple, added: s.date }; });
  hookBank.set([...bank, ...add]);
  const map = contentMap.get();
  for (const h of add) if (!map.some((m) => m.topic.toLowerCase() === h.topic.toLowerCase()))
    map.push({ topic: h.topic, status: "proven", proof: `${h.sourceTitle} (${h.multiple}x)`, added: s.date });
  contentMap.set(map);
  s.note(`hooks: +${add.length} hooks in the bank (${bank.length + add.length} total)`);
}

// 3. STRATEGY: content map + lessons + outliers -> today's topic
export async function strategy(s) {
  const map = contentMap.get();
  const r = await ask(prompt("strategy", { channel: cfg().channel, niche: cfg().niche, audience: cfg().audience,
    map: map.map((m) => `- [${m.status}] ${m.topic}${m.proof ? " | proof: " + m.proof : ""}`).join("\n"),
    lessons: lessons.get().map((l) => "- " + l.lesson).join("\n") || "(none yet)",
    outliers: (s.outliers || []).map((o) => `- ${o.title} (${o.multiple}x)`).join("\n") || "(no research today)", ours: ourPerformance() }), {
    schema: { type: "object", required: ["topic", "angle", "twist", "why"], properties: { topic: { type: "string" }, angle: { type: "string" }, twist: { type: "string" }, why: { type: "string" } } } });
  s.topic = r;
  const m = map.find((x) => x.topic.toLowerCase() === r.topic.toLowerCase());
  if (m) m.status = "today"; else map.push({ topic: r.topic, status: "today", added: s.date });
  contentMap.set(map);
  s.note(`strategy: "${r.topic}" because ${r.why}`);
}

// 4 + 5. SCRIPT -> FACT CHECK loop (a flagged claim sends it back for a rewrite)
export async function script(s, feedback = "") {
  const bank = hookBank.get();
  const hook = feedback && s.script ? { hook: s.script.hook, type: s.script.hookType }
    : bank.length ? [...bank].sort((a, b) => (b.multiple || 0) - (a.multiple || 0))[Math.floor(Math.random() * Math.min(5, bank.length))]
    : { hook: "You do this every day. So why does nobody know how it works?", type: "Question" };
  const c = cfg().script;
  const r = await ask(prompt("script", { channel: cfg().channel, topic: s.topic.topic, angle: s.topic.angle, twist: s.topic.twist,
    hook: hook.hook, hookType: hook.type, ...c, lessons: lessons.get().map((l) => "- " + l.lesson).join("\n") || "(none yet)",
    feedback: feedback ? `\nREVISION. Here is the last draft:\n${shown(s.script.lines)}\n\nThe fact checker flagged these. Change ONLY the flagged lines, using the suggested wording or softer wording the source supports (or cut the claim). Keep every other line, the slug and the title exactly the same. Do not add new facts. The whole script must stay within ${c.maxWords} words (it is ${words(s.script.lines)} now), so make fixed lines shorter, not longer.\n${feedback}` : "" }), {
    schema: { type: "object", required: ["slug", "title", "lines"], properties: { slug: { type: "string", description: "kebab-case, 2-3 words" },
      title: { type: "string", description: "the question the video answers" }, lines: { type: "array", items: { type: "string" } } } } });
  s.script = { ...r, hook: hook.hook, hookType: hook.type };
  s.note(`script: "${r.title}", ${r.lines.length} lines, ${words(r.lines)} words (hook type ${hook.type})`);
}

export async function factcheck(s) {
  for (let round = 0; ; round++) {
    const r = await ask(prompt("factcheck", { script: shown(s.script.lines) }), { tools: "WebSearch,WebFetch",
      system: "You are a meticulous fact checker. Search the web before judging any claim.",
      schema: { type: "object", required: ["pass", "flags", "sources"], properties: { pass: { type: "boolean" },
        flags: { type: "array", items: { type: "object", required: ["line", "problem", "fix", "severity"], properties: { line: { type: "string" }, problem: { type: "string" }, fix: { type: "string" },
          severity: { type: "string", enum: ["major", "minor"], description: "major = false, unsupported, or would mislead a viewer, AND any number, measurement, date or statistic that does not match the sources; minor = wording nitpick that is still basically true and has no wrong numbers" } } } },
        sources: { type: "array", items: { type: "string" } } } } });
    s.factcheck = r;
    const major = r.flags.filter((f) => f.severity === "major");
    if (r.flags.length && !major.length) s.note(`factcheck: ${r.flags.length} minor nitpick(s) only: ${r.flags.map((f) => f.problem).join(" | ").slice(0, 200)}`);
    if (!major.length) return s.note(`factcheck: passed (${r.sources.length} sources)`);
    r.flags = major;
    s.note(`factcheck: ${r.flags.length} claim(s) flagged: ${r.flags.map((f) => f.problem).join(" | ").slice(0, 300)}`);
    if (round >= cfg().script.maxRewrites) throw new Error("factcheck still failing after rewrites; check data/runs/" + s.date + ".json");
    await script(s, r.flags.map((f) => `- "${f.line}": ${f.problem} -> use: ${f.fix}`).join("\n"));
  }
}

// 6. STYLE: rotate the looks so the analytics agent can compare them later
export function style(s) {
  const st = cfg().styles, used = posted.get().slice(-st.length).map((p) => p.style);
  s.style = st.find((x) => !used.includes(x.name)) || st[0];
  s.note(`style: ${s.style.name}`);
}

// 7. VIDEO: register the episode, then Claude Code builds it in tech-shorts exactly like e01-e40
export async function video(s) {
  const S = readJSON(scriptsPath(), {});
  if (!s.episode) {
    const n = Math.max(0, ...Object.keys(S).map((k) => +k.slice(1)).filter(Number.isFinite)) + 1;
    s.episode = "e" + String(n).padStart(2, "0");
  }
  S[s.episode] = { slug: s.script.slug, title: s.script.title, lines: s.script.lines };
  writeJSON(scriptsPath(), S);
  if (hasEngine()) {
    s.note(`video: ${s.episode} saved, building voice, music and scenes with the built-in engine...`);
    let plan = [];
    try {
      const flags = Object.keys(s.style.flags).length ? `Visual experiment flags are applied by the renderer: ${JSON.stringify(s.style.flags)}. ${s.style.flags.chapters ? "Fill chapter labels." : ""}` : "";
      const r = await ask(prompt("scenes", { channel: cfg().channel, flags, lines: s.script.lines.map((l, i) => `${i}: ${l.replace(/\[[^|\]]+\|([^\]]+)\]/g, "$1")}`).join("\n") }), { schema: SCENE_SCHEMA });
      plan = r.scenes;
      if (plan.length !== s.script.lines.length) s.note(`video: scene planner returned ${plan.length} scenes for ${s.script.lines.length} lines, the built-in planner fills the gaps`);
    } catch (e) { s.note(`video: scene planner failed (${e.message.slice(0, 100)}), using the built-in planner`); }
    writeJSON(join(P(), "src/scenes", s.episode + ".json"), { style: s.style.flags, scenes: plan });
    eng("make-voice", [s.episode]);
    eng("make-audio", [s.episode]);
    s.note(`video: ${s.episode} voice, music and scene plan ready`);
    return;
  }
  s.note(`video: ${s.episode} added to tech-shorts/src/scripts.json, building (this takes a while)...`);
  const flags = Object.keys(s.style.flags).length ? `Set these EpisodeDef flags: ${JSON.stringify(s.style.flags)}.` : "No experiment flags.";
  await work(`Build episode ${s.episode} ("${s.script.title}") end to end, following HOW-THE-VIDEOS-ARE-MADE.txt exactly (read Part A first, and read two recent episodes such as src/ep/e39.tsx and src/ep/e40.tsx for the current style).
The script is already in src/scripts.json under ${s.episode}. Do NOT change its words.
Steps: 1) check odd words with phonemizer; 2) node scripts/make-voice.mjs ${s.episode} (VOICE=${cfg().video.voice}); 3) add a MOODS entry for ${s.episode} in scripts/make-audio.mjs with a new seed, then node scripts/make-audio.mjs; 4) write src/ep/${s.episode}.tsx with one scene per line synced to words with at("word"), show the main prop from t=0.05, keep art above y~1380; ${flags} 5) register it in src/ep/index.ts; 6) npx tsc --noEmit must be clean; 7) node scripts/sheet.mjs ${s.episode} 36, open out/review/${s.episode}.jpg and fix any empty, overlapping, cut-off or unreadable scene, repeat until clean.
Do not render the final MP4. Finish with one line: DONE ${s.episode}.`, { cwd: P(), tools: "Read,Edit,Write,Glob,Grep,Bash(node:*),Bash(npx tsc:*),Bash(npx remotion:*)" });
  s.note(`video: ${s.episode} built`);
}

// 8. FRAME CHECK: a second, fresh pair of eyes on the contact sheet before rendering
export async function framecheck(s) {
  if (hasEngine()) return framecheckEngine(s);
  for (let round = 0; !s.frameChecked && round < cfg().video.maxFixRounds; round++) {
    execFileSync("node", ["scripts/sheet.mjs", s.episode, "36"], { cwd: P(), stdio: "ignore" });
    const verdict = await work(`You are the frame checker. Open out/review/${s.episode}.jpg (a contact sheet of video ${s.episode}) and src/scripts.json (${s.episode}).
Look for: an empty or near-empty scene, text cut off or overlapping, captions covered by art (art must stay above y~1380), a scene that does not match its line, broken or glitchy shapes, unreadable small text.
If you find problems, fix them in src/ep/${s.episode}.tsx, run npx tsc --noEmit, and answer FIXED: <what>. If it is clean answer CLEAN.`, { cwd: P(), tools: "Read,Edit,Glob,Grep,Bash(node:*),Bash(npx tsc:*)" });
    s.note(`framecheck round ${round + 1}: ${verdict.slice(0, 200)}`);
    if (/CLEAN/.test(verdict) && !/FIXED/.test(verdict)) break;
  }
  s.frameChecked = true; s.save(); // a resumed run goes straight to rendering
  // Render, retrying once: Remotion's temp audio-mixing folder occasionally vanishes on Windows.
  for (let attempt = 1; ; attempt++) {
    try { execFileSync("node", ["scripts/render.mjs", s.episode], { cwd: P(), stdio: "inherit" }); break; }
    catch (e) { if (attempt >= 2) throw e; s.note("render failed, retrying once..."); }
  }
  s.videoFile = join(P(), "out", `${s.episode}-${s.script.slug}.mp4`);
  s.note(`render: ${s.videoFile} (${(statSync(s.videoFile).size / 1e6).toFixed(1)} MB)`);
}

// Claude looks at the contact sheet and judges meaning (wrong visuals, irrelevant scenes, bad captions); fixes are applied as scene replacements and re-checked.
const REVIEW_SCHEMA = { type: "object", required: ["lines"], properties: { lines: { type: "array", items: { type: "object", required: ["line", "ok"], properties: {
  line: { type: "integer" }, ok: { type: "boolean" }, problem: { type: "string" }, scene: SCENE_SCHEMA.properties.scenes.items } } } } };
async function semanticReview(s) {
  const ep = s.episode;
  try {
    const data = readJSON(join(P(), "public/data", ep + ".json"));
    const lines = data.lines.map((l, i) => `${i}: "${l.text}" -> ${JSON.stringify(data.scenes[i])}`).join("\n");
    const r = await ask(prompt("review", { sheet: `out/review/${ep}.jpg`, lines }), { schema: REVIEW_SCHEMA, tools: "Read", cwd: P() });
    const bad = (r.lines || []).filter((x) => !x.ok && x.scene && x.line >= 0 && x.line < data.scenes.length);
    s.note(`semantic review: ${bad.length ? bad.map((x) => `line ${x.line} (${(x.problem || "").slice(0, 60)})`).join("; ") : "all scenes OK"}`);
    if (!bad.length) return;
    const scenes = data.scenes.slice();
    for (const x of bad) scenes[x.line] = x.scene;
    writeJSON(join(P(), "src/scenes", ep + ".json"), { style: data.style, scenes });
    eng("sheet", [ep, "36"], "ignore");
    eng("check-frames", [ep, "--fix"], "ignore"); // the rule checks re-validate whatever Claude proposed (assemble drops unusable scenes)
    eng("sheet", [ep, "36"], "ignore");
    eng("check-frames", [ep], "ignore");
    const v = readJSON(join(P(), "out/review", ep + ".verdict.json"));
    s.note(`semantic review applied, re-check: ${v.clean ? "CLEAN" : v.issues.filter((i) => i.severity !== "warn").map((i) => `line ${i.line} ${i.kind}`).join(", ")}`);
  } catch (e) { s.note("semantic review skipped (" + e.message.slice(0, 100) + ")"); }
}

// Built-in engine: measured frame check (blank scenes, missing captions, repeated scenes) with automatic scene swaps, optional Claude visual review, then render + final MP4 check.
async function framecheckEngine(s) {
  const R = cfg().video.maxFixRounds ?? 2, ep = s.episode;
  const vfile = join(P(), "out/review", ep + ".verdict.json");
  for (let round = 0; !s.frameChecked && round <= R; round++) {
    eng("sheet", [ep, "36"], "ignore");
    eng("check-frames", [ep, ...(round < R ? ["--fix"] : [])], "ignore");
    const v = readJSON(vfile);
    s.note(`framecheck round ${round + 1}: ${v.clean ? "CLEAN" : v.issues.map((i) => `line ${i.line} ${i.kind}`).join(", ") + (v.fixed?.length ? " (scenes swapped automatically)" : "")}`);
    if (v.clean || !v.fixed?.length) { if (!v.clean) s.note("framecheck: issues remain that cannot be fixed automatically; check the video before approving"); break; }
  }
  if (!s.frameChecked && cfg().video.semanticReview) await semanticReview(s);
  s.frameChecked = true; s.save();
  for (let attempt = 1; ; attempt++) {
    try { eng("render", [ep]); break; }
    catch (e) {
      const vv = readJSON(join(P(), "out", ep + ".video-verdict.json"));
      if (vv && !vv.ok) throw new Error("final video check failed: " + vv.issues.join("; "));
      if (attempt >= 2) throw e;
      s.note("render failed, retrying once...");
    }
  }
  s.videoFile = join(P(), "out", `${ep}-${s.script.slug}.mp4`);
  s.note(`render: ${s.videoFile} (${(statSync(s.videoFile).size / 1e6).toFixed(1)} MB), final video check passed`);
}

// 9. COVER + CAPTION: title, description, tags, pinned comment, best frame as cover
export async function cover(s) {
  const r = await ask(prompt("caption", { channel: cfg().channel, script: shown(s.script.lines),
    pastTitles: posted.get().slice(-6).map((p) => p.title).join(" / ") || "(none)",
    guide: cfg().reply.guideLink ? `. End it with: Comment "${cfg().reply.guideKeyword}" and I'll send you the guide.` : "" }), {
    schema: { type: "object", required: ["title", "description", "tags", "coverLine", "pinnedComment"], properties: { title: { type: "string" }, description: { type: "string" },
      tags: { type: "array", items: { type: "string" } }, coverLine: { type: "integer" }, pinnedComment: { type: "string" } } } });
  s.meta = r;
  try {
    s.coverFile = join(P(), "out", `${s.episode}-cover.jpg`);
    if (hasEngine()) eng("cover", [s.episode, String(r.coverLine)], "ignore");
    else {
    const tm = readJSON(join(P(), "src/timing", s.episode + ".json"));
    const ln = tm.lines[Math.min(r.coverLine, tm.lines.length - 1)];
    const frame = Math.round(((ln.s + ln.e) / 2) * (tm.fps || 60));
    execFileSync("node", ["node_modules/@remotion/cli/remotion-cli.js", "still", "src/index.ts", `${s.episode}-${s.script.slug}`, s.coverFile, `--frame=${frame}`, "--log=error"], { cwd: P(), stdio: "ignore" });
    }
  } catch (e) { s.note("cover: still failed (" + e.message.slice(0, 80) + "), continuing without"); }
  s.note(`cover+caption: "${r.title}"`);
}

// 10. APPROVAL: "Today's reel is ready. Post it at 7pm?" -> you tap yes
export async function approval(s) {
  if (!cfg().publish.requireApproval) return (s.approved = true);
  if (!s.asked) {
    await tg.askApproval(s.episode, { video: s.videoFile, cover: s.coverFile,
      text: `Today's Short is ready: ${s.meta.title}\nPosts at ${cfg().publish.postTime}. Approve?\n\nHook: ${s.script.lines[0]}\nFact check: ${s.factcheck && !s.factcheck.flags.some((f) => f.severity === "major") ? `passed (${s.factcheck.sources.length} sources)` : "see log"}` });
    s.asked = true; s.save();
  }
  const v = await tg.checkApproval(s.episode);
  if (v === "ok") { s.approved = true; s.note("approval: approved"); }
  else if (v?.startsWith("edit:")) { s.editRequest = v.slice(5); s.note("approval: edit requested: " + s.editRequest); }
  else s.note("approval: still waiting");
}

// 11. PUBLISH: scheduled upload at postTime (YouTube publishes it for us, no 7pm job needed)
// One video per day: the first free day after the last scheduled one, never before publish.notBefore.
export function nextPostTime() {
  const [h, m] = cfg().publish.postTime.split(":").map(Number), d = new Date();
  d.setHours(h, m, 0, 0);
  if (d - Date.now() < 30 * 60000) d.setDate(d.getDate() + 1);
  const nb = cfg().publish.notBefore;
  if (nb) { const x = new Date(nb + "T00:00:00"); x.setHours(h, m, 0, 0); if (x > d) d.setTime(x); }
  const taken = new Set(posted.get().map((p) => new Date(p.postAt).toDateString()));
  while (taken.has(d.toDateString())) d.setDate(d.getDate() + 1);
  return d.toISOString();
}
// Test mode (config publish.testMode or AGENT_TEST_MODE=1): nothing is uploaded or posted; a hand-upload pack is written instead.
export const testMode = () => !!cfg().publish.testMode;
export async function publish(s) {
  const at = nextPostTime();
  if (cfg().publish.platforms.includes("youtube") && (testMode() || !yt.hasOAuth())) {
    // No YouTube login yet: hand-upload pack (video + paste-ready metadata) instead of failing.
    const q = join(P(), "out", "upload-queue"); mkdirSync(q, { recursive: true });
    const base = `${s.episode}-${s.script.slug}`;
    copyFileSync(s.videoFile, join(q, base + ".mp4"));
    writeFileSync(join(q, base + ".txt"), `TITLE\n${s.meta.title}\n\nDESCRIPTION\n${s.meta.description}\n\nTAGS\n${s.meta.tags.join(", ")}\n\nPINNED COMMENT\n${s.meta.pinnedComment}\n\nSCHEDULE FOR\n${new Date(at).toLocaleString()}\nMade for kids: ${cfg().publish.madeForKids ? "Yes" : "No"}\n`);
    s.manualUpload = join(q, base + ".mp4");
    s.note(`publish: ${testMode() ? "TEST MODE, nothing uploaded" : "no YouTube login"}, so upload by hand: ${s.manualUpload} (title, description and tags in ${base}.txt). Schedule for ${new Date(at).toLocaleString()}`);
  } else if (cfg().publish.platforms.includes("youtube")) {
    const id = await yt.upload(s.videoFile, { title: s.meta.title, description: s.meta.description, tags: s.meta.tags, publishAt: at, madeForKids: cfg().publish.madeForKids });
    if (s.coverFile && existsSync(s.coverFile)) await yt.setThumbnail(id, s.coverFile).catch(() => {});
    s.youtubeId = id;
    s.note(`publish: youtube.com/shorts/${id} scheduled for ${new Date(at).toLocaleString()}`);
  }
  for (const p of cfg().publish.platforms.filter((x) => x !== "youtube")) s.note(`publish: ${p} not connected yet (see SETUP.md), post ${s.videoFile} by hand`);
  posted.set([...posted.get(), { episode: s.episode, title: s.meta.title, topic: s.topic.topic, hook: s.script.lines[0], hookType: s.script.hookType,
    style: s.style.name, youtubeId: s.youtubeId, postAt: at, pinnedComment: s.meta.pinnedComment }]);
  const map = contentMap.get(), m = map.find((x) => x.status === "today" && x.topic.toLowerCase() === s.topic.topic.toLowerCase()) || map.find((x) => x.status === "today");
  if (m) { m.status = "made"; m.episode = s.episode; contentMap.set(map); }
  await tg.notify(s.manualUpload ? `Ready to upload by hand: ${s.meta.title}\n${s.manualUpload}` : `Scheduled: ${s.meta.title} (${new Date(at).toLocaleString()})`);
}

// 12. REPLY: answer comments in your voice; keyword comments get the guide link
export async function replies() {
  if (!yt.hasOAuth()) return console.log("  reply: not signed in to YouTube, skipped");
  const r = cfg().reply, drafts = readJSON(join(DATA, "reply-drafts.json"), []);
  for (const p of posted.get().filter((x) => x.youtubeId && new Date(x.postAt) < new Date()).slice(-7)) {
    const fresh = (await yt.commentThreads(p.youtubeId)).filter((c) => !c.myReply && !drafts.some((d) => d.id === c.id));
    if (!fresh.length) continue;
    const out = await ask(prompt("reply", { channel: cfg().channel, voice: r.voiceSample, title: p.title,
      guideRule: r.guideLink ? `If a comment contains "${r.guideKeyword}", thank them and give this link: ${r.guideLink}` : "",
      comments: fresh.map((c) => `[${c.id}] ${c.author}: ${c.text}`).join("\n") }), {
      schema: { type: "object", required: ["replies"], properties: { replies: { type: "array", items: { type: "object", required: ["id", "skip", "reply"],
        properties: { id: { type: "string" }, skip: { type: "boolean" }, reply: { type: "string" } } } } } } });
    for (const x of out.replies.filter((y) => !y.skip)) {
      const c = fresh.find((f) => f.id === x.id); if (!c) continue;
      const post = r.autoPost && !testMode();
      if (post) await yt.reply(x.id, x.reply);
      drafts.push({ id: x.id, video: p.title, comment: c.text, reply: x.reply, posted: post, at: new Date().toISOString() });
    }
    console.log(`  reply: ${p.title}: ${out.replies.filter((y) => !y.skip).length} replies ${r.autoPost ? "posted" : "drafted"}`);
  }
  writeJSON(join(DATA, "reply-drafts.json"), drafts);
}

// 13 + 14. ANALYTICS after N days -> hit: 3 new hooks to remake it / flop: one lesson -> content map
export async function analytics() {
  const a = cfg().analytics, list = posted.get(), login = yt.hasOAuth();
  const due = list.filter((p) => !p.checked && Date.now() - new Date(p.postAt) > a.checkAfterDays * 864e5);
  if (!due.length) return console.log("  analytics: nothing due");
  // With login: YouTube Analytics API. Without: public view counts the research agent read off our Shorts tab today.
  const pub = readJSON(channelStatsPath(), null);
  const recent = login ? await yt.lastUploads((await yt.myChannel()).uploads, a.normalOverLast + 5, true) : null;
  const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  for (const p of due) {
    let views, normal, st = null;
    if (login && p.youtubeId) {
      normal = median(recent.filter((v) => v.id !== p.youtubeId).slice(0, a.normalOverLast).map((v) => v.views)) || 1;
      st = await yt.videoAnalytics(p.youtubeId, p.postAt.slice(0, 10)).catch(() => null);
      views = st?.views ?? recent.find((v) => v.id === p.youtubeId)?.views;
    } else {
      const v = pub?.shorts.find((x) => norm(x.title) === norm(p.title) || norm(x.title).includes(norm(p.title)));
      if (!v) { console.log(`  analytics: "${p.title}" not found on the channel yet (uploaded?)`); continue; }
      views = v.views;
      normal = median(pub.shorts.filter((x) => x !== v).slice(0, a.normalOverLast).map((x) => x.views)) || 1;
    }
    if (views == null) continue;
    p.stats = st || { views, source: login ? "api" : "public page" }; p.multiple = +(views / normal).toFixed(2); p.checked = new Date().toISOString();
    console.log(`  analytics: "${p.title}" ${views} views = ${p.multiple}x normal`);
    if (p.multiple >= a.hitMultiple) {
      p.result = "hit";
      const S = readJSON(scriptsPath(), {});
      const r = await ask(prompt("remix", { multiple: p.multiple, title: p.title, script: (S[p.episode]?.lines || []).join("\n") }), {
        schema: { type: "object", required: ["hooks"], properties: { hooks: { type: "array", items: { type: "object", required: ["hook", "type"], properties: { hook: { type: "string" }, type: { type: "string" } } } } } } });
      hookBank.set([...hookBank.get(), ...r.hooks.map((h) => ({ ...h, sourceTitle: "OUR HIT: " + p.title, multiple: p.multiple, added: new Date().toISOString().slice(0, 10) }))]);
      contentMap.set([...contentMap.get(), { topic: p.topic + " (remake)", status: "remix", proof: `our ${p.episode} did ${p.multiple}x`, hooks: r.hooks }]);
      await tg.notify(`HIT: ${p.title} = ${p.multiple}x your normal. Queued a remake with 3 new hooks.`);
    } else if (p.multiple <= a.flopMultiple) {
      p.result = "flop";
      const r = await ask(prompt("lesson", { multiple: p.multiple, flop: `${p.title} | hook: ${p.hook} (${p.hookType}) | style: ${p.style}`,
        others: list.filter((x) => x.checked && x !== p).slice(-12).map((x) => `${x.title} | ${x.hook} (${x.hookType}) | ${x.multiple}x`).join("\n") || "(no history yet)",
        lessons: lessons.get().map((l) => "- " + l.lesson).join("\n") || "(none)" }), {
        schema: { type: "object", required: ["lesson"], properties: { lesson: { type: "string" } } } });
      lessons.set([...lessons.get(), { lesson: r.lesson, from: p.episode, date: new Date().toISOString().slice(0, 10) }]);
      await tg.notify(`Flop: ${p.title} = ${p.multiple}x. Lesson saved: ${r.lesson}`);
    } else p.result = "normal";
  }
  posted.set(list);
}

// Seed the content map from what is already made + the proven topics noted earlier.
export function seed() {
  const map = contentMap.get();
  const S = readJSON(scriptsPath(), {});
  for (const [ep, v] of Object.entries(S)) if (!map.some((m) => m.episode === ep)) map.push({ topic: v.title, status: "made", episode: ep });
  const proven = [["How touchscreens know where you touched", "14M"], ["How barcodes actually work", "10M"], ["The year 2038 problem", "8.3M"],
    ["Undersea internet cables", "8.3M"], ["How vending machines check coins", "20M"], ["The illegal prime number", "11M"], ["What a USB killer does", "27M"],
    ["How 3D glasses work", "15M"], ["Hidden iPhone features", "34M"]];
  for (const [t, p] of proven) if (!map.some((m) => m.topic === t)) map.push({ topic: t, status: "proven", proof: p + " views on a Short" });
  contentMap.set(map);
  console.log(`content map: ${map.length} topics (${map.filter((m) => m.status === "made").length} made, ${map.filter((m) => m.status === "proven").length} proven)`);
}
