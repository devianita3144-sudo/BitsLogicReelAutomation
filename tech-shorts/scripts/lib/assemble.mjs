import { p, readJSON, writeJSON, loadScript, FPS } from "./common.mjs";
import { autoScenes } from "./auto-scenes.mjs";

const TYPES = ["hook", "bigNumber", "flow", "compare", "icon", "stack", "twist"];
const ok = (s) => {
  if (!s || !TYPES.includes(s.type)) return false;
  if (process.env.ALLOW_EMPTY_SCENES === "1") return true; // test hook: lets the frame check be proven against a blank scene
  switch (s.type) {
    case "hook": case "twist": return !!s.text;
    case "bigNumber": return !!(s.number || s.text);
    case "flow": return (s.items || []).length >= 2;
    case "compare": return !!(s.left && s.right);
    case "icon": return !!s.text;
    case "stack": return (s.items || []).length >= 1;
  }
};

// Merges timing (voice) + scene plan (LLM or built-in) into public/data/<ep>.json and registers the composition.
export function assemble(ep) {
  const sc = loadScript(ep);
  const timing = readJSON(p("src/timing", ep + ".json"));
  if (!timing) throw new Error(`no timing for ${ep}: run scripts/make-voice.mjs ${ep} first`);
  const plan = readJSON(p("src/scenes", ep + ".json"), {});
  const auto = autoScenes(timing.lines.map((l) => l.text));
  const scenes = timing.lines.map((_, i) => (ok((plan.scenes || [])[i]) ? plan.scenes[i] : auto[i]));
  const style = { neon: false, progress: true, chapters: false, ...(plan.style || {}) };
  const data = { ep, fps: FPS, total: timing.total, audio: `audio/${ep}.mp3`, style, lines: timing.lines, scenes };
  writeJSON(p("public/data", ep + ".json"), data);
  const reg = readJSON(p("src/episodes.generated.json"), []).filter((e) => e.ep !== ep);
  reg.push({ ep, slug: sc.slug });
  writeJSON(p("src/episodes.generated.json"), reg);
  return { data, id: `${ep}-${sc.slug}`, slug: sc.slug };
}
