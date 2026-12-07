// Self-test of the video engine WITHOUT any Claude login: built-in sample script -> voice -> music -> frame check -> MP4 -> verify.
// Usage: node scripts/smoke.mjs [--no-render]
import { spawnSync } from "node:child_process";
import { p } from "./lib/common.mjs";

const steps = [["make-voice"], ["make-audio"], ["sheet", "36"], ["check-frames", "--fix"], ...(process.argv.includes("--no-render") ? [] : [["render"]])];
for (const [name, ...extra] of steps) {
  const args = name === "check-frames" ? ["e00", ...extra] : ["e00", ...extra];
  console.log(`\n=== ${name} ===`);
  const r = spawnSync("node", [p("scripts", `${name}.mjs`), ...args], { stdio: "inherit", env: { ...process.env, SCRIPTS_FILE: "" } });
  if (r.status !== 0) { console.log(`SMOKE FAILED at ${name}`); process.exit(1); }
}
console.log("\nSMOKE OK: voice, music, scenes, frame check" + (process.argv.includes("--no-render") ? "" : ", render and video check") + " all passed");
