// Reply drafting, 3-day analytics, hit -> remix, flop -> lesson, Telegram notification, and own-channel stats from RSS (all mocked, test mode).
import assert from "node:assert";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
const R = new URL("../../", import.meta.url).pathname;
process.env.AGENT_RESEARCH_MODE = "rss"; process.env.AGENT_TEST_MODE = "1"; process.env.YT_REFRESH_TOKEN = "fake-refresh"; process.env.YT_CLIENT_ID = "id"; process.env.YT_CLIENT_SECRET = "sec"; process.env.YT_API_KEY = "";
process.env.TELEGRAM_BOT_TOKEN = "tok"; process.env.TELEGRAM_CHAT_ID = "1";
const sent = [], calls = [];
const day = 864e5, iso = (n) => new Date(Date.now() - n * day).toISOString();
const feed = (rows) => `<feed><title>Own</title>${rows.map(([t, v], i) => `<entry><yt:videoId>o${i}</yt:videoId><title>${t}</title><media:statistics views="${v}"/></entry>`).join("")}</feed>`;
globalThis.fetch = async (url, o = {}) => {
  const u = String(url); calls.push((o.method || "GET") + " " + u.split("?")[0]);
  const json = (b) => ({ ok: true, status: 200, json: async () => b, text: async () => JSON.stringify(b) });
  if (u.includes("oauth2.googleapis.com/token")) return json({ access_token: "a", expires_in: 3600 });
  if (u.includes("api.telegram.org")) { if (u.endsWith("sendMessage")) sent.push(JSON.parse(o.body).text); return json({ ok: true, result: [] }); }
  if (u.includes("/youtube/v3/channels")) return json({ items: [{ id: "UCown", snippet: { title: "Own" }, contentDetails: { relatedPlaylists: { uploads: "UUown" } }, statistics: { subscriberCount: "9" } }] });
  if (u.includes("/playlistItems")) return json({ items: ["vA", "vB", "vC", "vD", "vE", "vF"].map((id) => ({ contentDetails: { videoId: id } })) });
  if (u.includes("/youtube/v3/videos")) return json({ items: ["vA", "vB", "vC", "vD", "vE", "vF"].map((id, i) => ({ id, snippet: { title: "T" + id, publishedAt: iso(20 - i) }, statistics: { viewCount: String(id === "vHIT" ? 90000 : 1000) }, contentDetails: { duration: "PT30S" } })) });
  if (u.includes("youtubeanalytics.googleapis.com")) { const hit = u.includes("2026-11-0"); return json({ rows: [[hit ? 60000 : 100, 5, 2, 1, 3, 60]], columnHeaders: ["views", "shares", "likes", "comments", "subscribersGained", "averageViewPercentage"].map((name) => ({ name })) }); }
  if (u.includes("commentThreads")) return json({ items: [{ id: "c1", snippet: { topLevelComment: { id: "c1", snippet: { authorDisplayName: "Ann", textDisplay: "Great video" } } } }, { id: "c2", snippet: { topLevelComment: { id: "c2", snippet: { authorDisplayName: "Bob", textDisplay: "spam link" } } } }] });
  if (u.includes("videos.xml")) return { ok: true, status: 200, text: async () => feed([["Own one", 1000], ["Own two", 1200], ["Own three", 900]]) };
  if (u.includes("youtube.com/@")) return { ok: true, status: 200, text: async () => '<html>..."channelId":"UCownchannel0000000000"...</html>' };
  return json({});
};
const { DATA } = await import(R + "lib/store.mjs");
mkdirSync(DATA, { recursive: true });
const A = await import(R + "agents.mjs");
const mk = (episode, title, ago, extra = {}) => ({ episode, title, topic: "Topic " + episode, hook: "Hook " + episode, hookType: "Question", style: "box-world", youtubeId: null, postAt: iso(ago), ...extra });
// 1) public-page analytics path (hand-uploaded videos, no login): own channel RSS provides the numbers
writeFileSync(join(DATA, "posted.json"), JSON.stringify([mk("e01", "Own one", 5), mk("e02", "Own two", 5), mk("e03", "Own three", 1)]));
const s = (await import(R + "lib/store.mjs")).runState("2099-02-01");
await A.research(s);   // rss mode path writes channel-stats.json from the own-channel feed
const stats = JSON.parse(readFileSync(join(DATA, "channel-stats.json"), "utf8"));
assert.strictEqual(stats.shorts.length, 3, "own channel stats were not written");
// 2) API analytics path with OAuth: a hit (>= hitMultiple) and a flop (<= flopMultiple)
const { posted } = await import(R + "lib/store.mjs");
posted.set([mk("e10", "Hit video", 5, { youtubeId: "vHIT", postAt: "2026-11-01T00:00:00Z" }), mk("e11", "Flop video", 5, { youtubeId: "vB", postAt: "2026-12-01T00:00:00Z" }), mk("e12", "Too new", 1, { youtubeId: "vC" })]);
await A.analytics();
const after = posted.get();
assert.strictEqual(after.find((p) => p.episode === "e10").result, "hit", "hit not recognised");
assert.strictEqual(after.find((p) => p.episode === "e11").result, "flop", "flop not recognised");
assert(!after.find((p) => p.episode === "e12").checked, "a video younger than checkAfterDays was analysed too early");
const bank = JSON.parse(readFileSync(join(DATA, "hook-bank.json"), "utf8")); assert(bank.some((h) => /OUR HIT/.test(h.sourceTitle || "")), "remix hooks not saved");
const les = JSON.parse(readFileSync(join(DATA, "lessons.json"), "utf8")); assert(les.length === 1 && /surprising fact/.test(les[0].lesson), "lesson not saved");
const map = JSON.parse(readFileSync(join(DATA, "content-map.json"), "utf8")); assert(map.some((m) => m.status === "remix"), "remake topic not queued");
assert(sent.some((t) => /HIT/.test(t)) && sent.some((t) => /Flop/.test(t)), "Telegram notifications missing: " + sent.join(" | "));
// 3) replies: drafted, never posted in test mode
await A.replies();
const drafts = JSON.parse(readFileSync(join(DATA, "reply-drafts.json"), "utf8"));
assert(drafts.length >= 1 && drafts.every((d) => d.posted === false), "replies were posted or none drafted");
assert(!calls.some((c) => /^POST .*comments/.test(c)), "a comment POST was sent in test mode: " + calls.filter((c) => /comments/.test(c)));
console.log("ok");
