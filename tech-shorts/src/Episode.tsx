import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, H, W } from "./theme";
import { SceneView } from "./Scenes";
import { EpisodeProps, Line } from "./types";

const Background: React.FC = () => {
  const f = useCurrentFrame();
  const drift = (f * 0.6) % 80;
  return (
    <AbsoluteFill style={{ background: `linear-gradient(170deg, ${C.bg} 0%, ${C.bg2} 100%)` }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `linear-gradient(${C.dim}22 2px, transparent 2px), linear-gradient(90deg, ${C.dim}22 2px, transparent 2px)`,
        backgroundSize: "80px 80px", backgroundPosition: `${drift}px ${drift}px` }} />
    </AbsoluteFill>
  );
};

const Captions: React.FC<{ lines: Line[]; t: number }> = ({ lines, t }) => {
  const line = lines.find((l) => t >= l.s && t <= l.e + 0.05);
  if (!line || !line.words.length) return null;
  let wi = line.words.findIndex((w) => t >= w.s && t < w.e);
  if (wi < 0) wi = t >= line.words[line.words.length - 1].s ? line.words.length - 1 : 0;
  const chunk = Math.floor(wi / 4) * 4;
  const shown = line.words.slice(chunk, chunk + 4);
  return (
    <div style={{ position: "absolute", left: 40, right: 40, top: 1440, height: 300, display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap",
      fontFamily: FONT, fontWeight: 900, fontSize: 84, textAlign: "center", textTransform: "uppercase" }}>
      {shown.map((w, i) => (
        <span key={chunk + i} style={{ margin: "0 16px", color: chunk + i === wi ? C.colors[0] : C.ink, WebkitTextStroke: "10px #000", paintOrder: "stroke fill"}}>{w.w}</span>
      ))}
    </div>
  );
};

export const Episode: React.FC<EpisodeProps> = ({ data, bgOnly }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  if (!data) return <AbsoluteFill style={{ background: C.bg }} />;
  const { lines, scenes, style } = data;
  return (
    <AbsoluteFill>
      <Background />
      {!bgOnly && data.audio ? <Audio src={staticFile(data.audio)} /> : null}
      {!bgOnly && lines.map((l, i) => {
        const from = Math.round((i === 0 ? 0 : l.s) * fps);
        const end = Math.round((i + 1 < lines.length ? lines[i + 1].s : data.total) * fps);
        const sc = scenes[i];
        return sc ? (
          <Sequence key={i} from={from} durationInFrames={Math.max(1, end - from)}>
            <SceneView scene={sc} neon={style.neon} />
            {style.chapters && sc.chapter ? (
              <div style={{ position: "absolute", left: 50, top: 80, padding: "10px 26px", borderRadius: 40, background: C.colors[3], color: C.dark, fontFamily: FONT, fontWeight: 800, fontSize: 40 }}>{sc.chapter}</div>
            ) : null}
          </Sequence>
        ) : null;
      })}
      {!bgOnly ? <Captions lines={lines} t={t} /> : <CaptionsRegionMarker />}
      {style.progress ? (
        <div style={{ position: "absolute", left: 0, top: 0, height: 14, width: `${Math.min(100, (t / data.total) * 100)}%`, background: C.colors[1] }} />
      ) : null}
    </AbsoluteFill>
  );
};
const CaptionsRegionMarker: React.FC = () => <div style={{ position: "absolute", left: 0, top: H - 1, width: W, height: 1 }} />;
