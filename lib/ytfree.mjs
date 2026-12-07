// Key-free YouTube research: public search page + public channel RSS feeds (RSS entries carry view counts).
// Parsers follow the public page/feed formats; if YouTube changes them, the functions return [] and the agent falls back to the content map.
const UA = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "accept-language": "en-US,en;q=0.9", cookie: "CONSENT=YES+1; SOCS=CAI" };
const getText = async (url) => { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(`HTTP ${r.status} for ${new URL(url).pathname}`); return r.text(); };
export const parseViews = (t = "") => { const m = String(t).replace(/,/g, "").match(/([\d.]+)\s*([KMB])?/i); if (!m) return 0; return Math.round(parseFloat(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1)); };
const dig = (o, out = []) => { if (!o || typeof o !== "object") return out; if (o.videoRenderer?.videoId) out.push(o.videoRenderer); for (const v of Object.values(o)) dig(v, out); return out; };

// search results (sp=EgIYAQ%3D%3D = "under 4 minutes"; sorted by relevance) -> [{id,title,views,channelId,channel}]
export async function searchVideos(q) {
  const html = await getText(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIYAQ%253D%253D`);
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) return [];
  let data; try { data = JSON.parse(m[1]); } catch { return []; }
  return dig(data).map((v) => ({
    id: v.videoId, title: v.title?.runs?.[0]?.text || "", views: parseViews(v.viewCountText?.simpleText || ""),
    channelId: v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || v.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || "",
    channel: v.ownerText?.runs?.[0]?.text || "",
  })).filter((v) => v.id && v.title && v.channelId);
}
// "@handle" -> "UC..." channel id, from the public channel page
export async function channelIdFromHandle(handle) {
  const h = String(handle || "").replace(/^@?/, "@");
  const html = await getText(`https://www.youtube.com/${encodeURIComponent(h).replace("%40", "@")}`);
  const m = html.match(/"channelId":"(UC[\w-]{20,})"/) || html.match(/channel\/(UC[\w-]{20,})/) || html.match(/"externalId":"(UC[\w-]{20,})"/);
  return m ? m[1] : null;
}
// channel RSS: latest ~15 uploads with view counts
export async function channelFeed(channelId) {
  const xml = await getText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`);
  const title = (xml.match(/<title>([^<]*)<\/title>/) || [])[1] || channelId;
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((e) => ({
    id: (e[1].match(/<yt:videoId>([^<]+)</) || [])[1], title: (e[1].match(/<title>([^<]*)<\/title>/) || [])[1] || "",
    views: +((e[1].match(/<media:statistics views="(\d+)"/) || [])[1] || 0), published: (e[1].match(/<published>([^<]+)</) || [])[1] || "",
  })).filter((v) => v.id);
  return { id: channelId, title, videos: entries };
}
