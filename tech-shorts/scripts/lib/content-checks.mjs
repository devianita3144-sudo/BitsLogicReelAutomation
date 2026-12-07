// Rule-based checks on WHAT is on screen (no LLM, no pixels): invented text, repeated scenes, wrong icons, unreadable captions.
import { ICONS } from "./auto-scenes.mjs";

const STOP = new Set("that this with from have they them then than what when were will your about into just like only also very more most some such their there these those which would could should because while where been being does doesn't it's i'm you're don't can't".split(" "));
const tok = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9'\s-]/g, " ").split(/[\s-]+/).map((w) => w.replace(/'s$/, "").replace(/^'+|'+$/g, "")).filter(Boolean);
const stem = (w) => w.replace(/(ing|ed|es|s)$/, "");
const same = (a, b) => a === b || stem(a) === stem(b) || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5));
const screenText = (sc) => [sc.text, sc.sub, sc.number, sc.label, sc.left, sc.right, ...(sc.items || [])].filter(Boolean).join(" ");

export function contentIssues(data) {
  const out = [], { lines, scenes } = data;
  const add = (line, kind, detail, fixable = true, severity = "error") => out.push({ line, kind, detail, fixable, severity });
  scenes.forEach((sc, i) => {
    const lineWords = tok(lines[i].text), onScreen = tok(screenText(sc));
    const content = onScreen.filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d/.test(w));
    const missing = content.filter((w) => !lineWords.some((lw) => same(w, lw)));
    if (missing.length >= 2 || (missing.length === 1 && content.length <= 3)) add(i, "text-not-in-script", `on-screen words not in the line: ${missing.slice(0, 4).join(", ")}`);
    const nums = onScreen.filter((w) => /^\d/.test(w)), lnums = lineWords.filter((w) => /^\d/.test(w)).join(" ");
    if (nums.some((n) => !lnums.includes(n.replace(/[^\d.]/g, "")) && !lineWords.some((w) => w.includes(n)))) add(i, "number-not-in-script", `number on screen (${nums.join(", ")}) is not in the line`);
    if (sc.type === "icon" && sc.icon && sc.icon !== "question") {
      const rule = ICONS.find(([, name]) => name === sc.icon);
      if (rule && !rule[0].test(lines[i].text)) add(i, "icon-mismatch", `icon "${sc.icon}" does not fit this line`);
    }
    if (i > 0 && screenText(sc) && screenText(sc) === screenText(scenes[i - 1])) add(i, "same-text-as-previous", "identical on-screen text two lines in a row");
    if (i >= 2 && scenes[i - 1].type === sc.type && scenes[i - 2].type === sc.type) add(i, "repetitive-scenes", `three "${sc.type}" scenes in a row`);
    if (sc.type === "twist" && scenes.slice(0, i).some((x) => x.type === "twist")) add(i, "second-twist", "the twist scene should appear only once");
  });
  if (scenes.length >= 8) {
    const n = {}; scenes.forEach((s) => (n[s.type] = (n[s.type] || 0) + 1));
    const [t, c] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    if (c / scenes.length > 0.55) { let k = 0; scenes.forEach((s, i) => { if (s.type === t && ++k % 2 === 0 && !out.some((x) => x.line === i)) add(i, "repetitive-scenes", `"${t}" is ${Math.round((100 * c) / scenes.length)}% of all scenes`); }); }
  }
  lines.forEach((l, i) => {
    const long = l.words.find((w) => w.w.length > 16);
    if (long) add(i, "caption-word-too-long", `"${long.w}" may overflow the caption width`, false, "warn");
    for (let k = 0; k < l.words.length; k += 4) { const ch = l.words.slice(k, k + 4); if (ch.length === 4 && ch[3].e - ch[0].s < 0.9) { add(i, "captions-too-fast", `4 words change in ${(ch[3].e - ch[0].s).toFixed(2)}s`, false, "warn"); break; } }
  });
  return out;
}
