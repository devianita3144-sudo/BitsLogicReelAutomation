# tech-shorts

Built-in video generator for the Content Agent. Script -> voice (Kokoro or espeak-ng) -> procedural music -> animated scenes + word-by-word captions -> 1080x1920 MP4 (Remotion).

Pipeline scripts (all take an episode id like `e01`): `make-voice`, `make-audio`, `sheet` (frame check stills + contact sheet), `check-frames [--fix]`, `render` (MP4 + `verify-video`), `cover`.
Self-test without any Claude login: `npm run smoke` (add `-- --no-render` to skip the long render).
Scene types: hook, bigNumber, flow, compare, icon, stack, twist (see `src/types.ts`, `src/Scenes.tsx`). Pin TypeScript 5.x: Remotion 4 breaks with TypeScript 7.
