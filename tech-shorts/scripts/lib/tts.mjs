import { execFileSync } from "node:child_process";
import { p } from "./common.mjs";

export const espeak = { name: "espeak", say: async (text, out) => { execFileSync("espeak-ng", ["-v", "en-us", "-s", "172", "-p", "42", "-w", out, text]); } };

// Voice providers: "kokoro" (natural, the af_heart voice from config; one-time model download, cached in .cache/models) or "espeak" (robotic, fully offline).
// "auto" tries Kokoro (3 attempts) and falls back to espeak-ng, so a run never dies because the model could not be downloaded.
export async function makeTTS({ provider = "auto", voice = "af_heart", speed = 1 } = {}) {
  if (provider === "espeak") return espeak;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { KokoroTTS } = await import("kokoro-js");
      try { (await import("@huggingface/transformers")).env.cacheDir = p(".cache/models"); } catch {}
      const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
      return { name: "kokoro", say: async (text, out) => { const a = await tts.generate(text, { voice, speed }); a.save(out); } };
    } catch (e) {
      lastErr = e;
      if (String(e.code) === "ERR_MODULE_NOT_FOUND" || /Cannot find package/.test(String(e.message))) break; // not installed: retrying cannot help
      console.log(`  kokoro attempt ${attempt}/3 failed (${String(e.message).split("\n")[0].slice(0, 90)})`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  if (provider === "kokoro") throw lastErr;
  console.log(`  kokoro unavailable (${String(lastErr?.message).split("\n")[0].slice(0, 90)}), using espeak-ng`);
  return espeak;
}
