// Installs the natural voice engine (kokoro-js) into its OWN folder (.cache/kokoro), independent of tech-shorts' lockfile.
// Reason: as an optional dependency npm silently drops it when anything in its chain fails; here we try normally, then without install scripts, and print why.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { KOKORO_DIR, kokoroEntry } from "./lib/tts.mjs";

mkdirSync(KOKORO_DIR, { recursive: true });
writeFileSync(`${KOKORO_DIR}/package.json`, JSON.stringify({ name: "kokoro-box", private: true, type: "module" }));
const base = ["install", "--no-audit", "--no-fund", "--no-package-lock"];
for (const [label, extra] of [["normally", ["--foreground-scripts"]], ["without install scripts", ["--ignore-scripts"]]]) {
  try {
    execFileSync("npm", [...base, ...extra, "kokoro-js@1.2.1"], { cwd: KOKORO_DIR, stdio: "inherit" });
    if (existsSync(kokoroEntry())) { console.log(`kokoro-js installed ${label}`); process.exit(0); }
    console.log(`npm finished ${label} but kokoro-js is missing`);
  } catch (e) { console.log(`npm install ${label} failed: ${String(e.message).split("\n")[0]}`); }
}
process.exit(1);
