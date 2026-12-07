// Built-in scene planner: used when the LLM planner is unavailable or returns something unusable.
export const ICONS = [
  [/wi-?fi|signal|bluetooth|radio|antenna/i, "wifi"], [/password|lock|secure|encrypt|private/i, "lock"], [/cloud|server|internet|online|database|lookup/i, "cloud"],
  [/time|clock|second|minute|hour|timer|year|delay/i, "clock"], [/chip|processor|cpu|silicon|transistor/i, "chip"], [/screen|display|touch|pixel|camera|scan/i, "screen"],
  [/sound|wave|frequency|vibrat|audio|beep/i, "wave"], [/magnet/i, "magnet"], [/battery|power|electric|volt|charge|current|light/i, "bolt"],
];
const NUM = /(\d[\d,.]*)\s*(%|x|ms|gb|mb|kb|hz|ghz|years?|seconds?|minutes?|hours?|digits?|times)?/i;
const words = (t, n) => t.split(/\s+/).slice(0, n).join(" ");
// Only split on real list punctuation. Never cut a sentence in the middle of a clause.
const phrases = (t) => t.replace(/[.!?]+$/, "").split(/[,;:]/).map((x) => x.trim()).filter((x) => x.length > 1);
const nw = (t) => t.split(/\s+/).filter(Boolean).length;
// Whole sentence if short, else the first clause, else the first 10 words ending at a word boundary.
const sentence = (t) => { const s = t.replace(/\s+/g, " ").trim(); if (nw(s) <= 16) return s; const c = s.split(/[,:;.]/)[0]; return nw(c) >= 4 && nw(c) <= 16 ? c : words(s, 14); };

export function autoScenes(lines) {
  let flip = 0;
  return lines.map((t, i) => {
    const text = t.trim();
    if (i === 0) return { type: "hook", text: sentence(text) };
    if (/here'?s the (twist|catch|part)|actually|nobody|never |wrong|myth|surpris/i.test(text)) return { type: "twist", text: words(text, 10) };
    const n = text.match(NUM);
    if (n && n[1] && /\d/.test(n[1]) && (n[2] || n[1].length > 2)) return { type: "bigNumber", number: (n[1] + (n[2] ? " " + n[2] : "")).trim(), label: words(text.replace(n[0], "").replace(/\s+/g, " "), 8) };
    if (/\bvs\b|versus|instead of|rather than|compared|not (a|an|the)? ?\w+,? (it|but)/i.test(text)) {
      const [l, r] = text.split(/\bvs\.?\b|versus|instead of|rather than|\bbut\b/i);
      if (l && r) return { type: "compare", left: words(l.trim(), 6), right: words(r.trim(), 6) };
    }
    const icon = ICONS.find(([re]) => re.test(text));
    const ph = phrases(text);
    flip++;
    if (ph.length >= 3 && ph.every((x) => nw(x) <= 6)) return { type: "flow", items: ph.slice(0, 4) };
    if (ph.length === 2 && ph.every((x) => nw(x) <= 7)) return { type: "stack", items: ph };
    if (flip % 2) return { type: "icon", icon: icon ? icon[1] : "question", text: sentence(text) };
    return { type: "hook", text: sentence(text) };
  });
}

// A different scene for the same line (used by the automatic fixes). `avoid` = scene type or list of types to stay away from (e.g. the neighbours).
export function altScene(text, avoid) {
  const bad = new Set([].concat(avoid || []));
  const t = text.trim();
  const icon = ICONS.find(([re]) => re.test(t));
  const ph = phrases(t);
  const items = ph.length >= 2 && ph.every((x) => nw(x) <= 6) ? ph.slice(0, 4) : null;
  const opts = [{ type: "icon", icon: icon ? icon[1] : "question", text: sentence(t) }, items ? { type: "stack", items } : null, { type: "hook", text: sentence(t) }].filter(Boolean);
  return opts.find((o) => !bad.has(o.type)) || opts.find((o) => o.type !== [].concat(avoid || [])[0]) || opts[0];
}
