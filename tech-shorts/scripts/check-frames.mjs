// Frame check, part 2: turns the measurements into a verdict. With --fix, flagged lines get a different scene (up to the caller's retry limit).
import { p, epArg, readJSON, writeJSON } from "./lib/common.mjs";
import { altScene } from "./lib/auto-scenes.mjs";
import { contentIssues } from "./lib/content-checks.mjs";

const ep = epArg();
const fix = process.argv.includes("--fix");
const rep = readJSON(p("out/review", `${ep}.report.json`));
if (!rep) { console.error(`no report: run scripts/sheet.mjs ${ep} first`); process.exit(2); }
const EMPTY = 7, NOCAP = 4, DUP = 1.2, OVERLAP = 6;
const issues = [];
const add = (i) => issues.push({ severity: "error", ...i });
for (const f of rep.frames) {
  if (f.sceneDiff < EMPTY) add({ line: f.line, kind: "empty-scene", detail: `${f.type} scene draws almost nothing (diff ${f.sceneDiff})`, fixable: true });
  if (f.captionDiff < NOCAP) add({ line: f.line, kind: "captions-missing", detail: `no caption pixels (diff ${f.captionDiff})`, fixable: false });
  if (f.gapDiff > OVERLAP) add({ line: f.line, kind: "art-overlaps-captions", detail: `scene reaches into the caption area (diff ${f.gapDiff})`, fixable: true });
  if (f.dupPrev !== null && f.dupPrev < DUP) add({ line: f.line, kind: "same-as-previous", detail: `looks identical to line ${f.line - 1}`, fixable: true });
}
const dataNow = readJSON(p("public/data", `${ep}.json`));
issues.push(...contentIssues(dataNow));
const errors = issues.filter((i) => i.severity !== "warn");
let fixed = [];
if (fix && errors.some((i) => i.fixable)) {
  const scenes = dataNow.scenes.slice();
  const lines = [...new Set(errors.filter((x) => x.fixable).map((x) => x.line))];
  for (const li of lines) {
    const nb = [scenes[li - 1]?.type, scenes[li + 1]?.type, scenes[li].type].filter(Boolean);
    const alt = altScene(dataNow.lines[li].text, nb);
    fixed.push({ line: li, from: scenes[li].type, to: alt.type });
    scenes[li] = alt;
  }
  writeJSON(p("src/scenes", `${ep}.json`), { style: dataNow.style, scenes });
}
const clean = errors.length === 0;
writeJSON(p("out/review", `${ep}.verdict.json`), { ep, clean, issues, fixed });
const warns = issues.filter((i) => i.severity === "warn");
console.log((clean ? `frame check: CLEAN (${rep.frames.length} frames)` : `frame check: ${errors.length} issue(s): ` + errors.map((i) => `line ${i.line} ${i.kind}`).join(", ")) + (warns.length ? ` | ${warns.length} warning(s): ` + warns.map((i) => `line ${i.line} ${i.kind}`).join(", ") : "") + (fixed.length ? ` | changed scenes: ${fixed.map((x) => `${x.line}:${x.from}->${x.to}`).join(", ")}` : ""));
