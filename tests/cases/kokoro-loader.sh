# Uses a STUB engine in place of kokoro-js: proves the loading + fallback plumbing, not the real model.
set -e
cd "$(dirname "$0")/../../tech-shorts"
mk() { # $1 = dir, $2 = behaviour (good|broken)
  mkdir -p "$1/node_modules/kokoro-js/dist"
  cat > "$1/node_modules/kokoro-js/dist/kokoro.js" <<JS
import { execFileSync } from "node:child_process";
export class KokoroTTS {
  static async from_pretrained() { return new KokoroTTS(); }
  async generate(text) { return { save: (out) => { if ("$2" === "broken") execFileSync("ffmpeg", ["-y","-v","error","-f","lavfi","-i","anullsrc=r=24000:cl=mono","-t","0.02", out]); else execFileSync("espeak-ng", ["-w", out, text]); } }; }
}
JS
}
T=$(mktemp -d); mk "$T/good" good; mk "$T/broken" broken
KOKORO_DIR="$T/good" TTS=kokoro node scripts/make-voice.mjs e00 > /tmp/kl1.txt 2>&1 || { cat /tmp/kl1.txt; exit 1; }
grep -q "voice: kokoro" /tmp/kl1.txt || { echo "stub Kokoro was not used:"; cat /tmp/kl1.txt; exit 1; }
KOKORO_DIR="$T/broken" TTS=auto node scripts/make-voice.mjs e00 > /tmp/kl2.txt 2>&1 || { cat /tmp/kl2.txt; exit 1; }
grep -q "broken clip" /tmp/kl2.txt && grep -q "using espeak-ng for this line" /tmp/kl2.txt || { echo "no per-line fallback:"; cat /tmp/kl2.txt; exit 1; }
echo ok
