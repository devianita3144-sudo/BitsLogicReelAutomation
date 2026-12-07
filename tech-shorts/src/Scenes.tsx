import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { fitText } from "@remotion/layout-utils";
import { C, FONT, W } from "./theme";
import { Icon } from "./icons";
import { Scene } from "./types";

// Every scene is drawn inside a <Sequence>, so useCurrentFrame() is local to the scene.
const useAppear = (delay = 0) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: Math.max(0, f - delay), fps, config: { damping: 15, stiffness: 140 } });
};

const wrap = (text: string, maxChars: number): string[] => {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if ((cur + " " + w).trim().length > maxChars && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  return out;
};

// Text that always fits its box: every line is measured and the smallest fitting size is used (no cut-off text).
const Fit: React.FC<{ text: string; width: number; max: number; color?: string; weight?: number; maxChars?: number; glow?: boolean; align?: "center" | "left" }> =
  ({ text, width, max, color = C.ink, weight = 800, maxChars = 16, glow, align = "center" }) => {
    const lines = wrap(text, maxChars);
    if (!lines.length) return null;
    const size = Math.min(max, ...lines.map((l) => fitText({ text: l, withinWidth: width, fontFamily: FONT, fontWeight: String(weight) }).fontSize));
    return (
      <div style={{ width, textAlign: align, fontFamily: FONT, fontWeight: weight, fontSize: size, lineHeight: 1.12, color, textShadow: glow ? `0 0 24px ${color}` : "none" }}>
        {lines.map((l, i) => <div key={i}>{l}</div>)}
      </div>
    );
  };

const Center: React.FC<{ children: React.ReactNode; gap?: number }> = ({ children, gap = 40 }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: 170, height: 1190, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap }}>{children}</div>
);

const Box: React.FC<{ color: string; w: number; h: number; neon?: boolean; children?: React.ReactNode; fill?: boolean }> = ({ color, w, h, neon, children, fill }) => (
  <div style={{ width: w, height: h, borderRadius: 28, border: `8px solid ${color}`, background: fill ? color : "rgba(255,255,255,0.05)", boxShadow: neon ? `0 0 28px ${color}` : `10px 10px 0 ${color}55`,
    display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box" }}>{children}</div>
);

const Arrow: React.FC<{ color: string }> = ({ color }) => (
  <svg width={70} height={60} viewBox="0 0 70 60"><path d="M35 4 V40 M14 26 L35 50 L56 26" stroke={color} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none" /></svg>
);

const clip = (s: string | undefined, n: number) => { const t = (s || "").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };

const Hook: React.FC<{ s: Scene; neon?: boolean }> = ({ s, neon }) => {
  const a = useAppear();
  return (
    <Center>
      <div style={{ transform: `scale(${0.7 + 0.3 * a})`, opacity: a }}><Fit text={clip(s.text, 90)} width={920} max={150} maxChars={14} glow={neon} /></div>
      <div style={{ width: 520 * a, height: 14, borderRadius: 7, background: C.colors[0] }} />
      {s.sub ? <Fit text={clip(s.sub, 50)} width={860} max={64} color={C.dim} weight={600} maxChars={22} /> : null}
    </Center>
  );
};

const BigNumber: React.FC<{ s: Scene; neon?: boolean }> = ({ s, neon }) => {
  const a = useAppear();
  return (
    <Center>
      <div style={{ transform: `scale(${0.5 + 0.5 * a})`, opacity: a }}><Fit text={clip(s.number || s.text, 14)} width={940} max={330} color={C.colors[0]} maxChars={14} glow={neon} /></div>
      <Fit text={clip(s.label || s.sub, 60)} width={860} max={72} color={C.ink} weight={700} maxChars={20} />
    </Center>
  );
};

const Flow: React.FC<{ s: Scene; neon?: boolean }> = ({ s, neon }) => {
  const items = (s.items || []).slice(0, 4).map((x) => clip(x, 64)).filter(Boolean);
  return (
    <Center gap={14}>
      {items.map((t, i) => <FlowItem key={i} i={i} t={t} h={items.length <= 3 ? 250 : 200} neon={neon} last={i === items.length - 1} />)}
    </Center>
  );
};
const FlowItem: React.FC<{ i: number; t: string; h: number; neon?: boolean; last: boolean }> = ({ i, t, h, neon, last }) => {
  const a = useAppear(i * 9);
  const col = C.colors[i % C.colors.length];
  return (
    <div style={{ opacity: a, transform: `translateY(${(1 - a) * 40}px)`, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      <Box color={col} w={900} h={h} neon={neon}><Fit text={t} width={820} max={92} maxChars={20} /></Box>
      {last ? null : <Arrow color={col} />}
    </div>
  );
};

const Compare: React.FC<{ s: Scene; neon?: boolean }> = ({ s, neon }) => {
  const a = useAppear(), b = useAppear(10);
  return (
    <Center gap={26}>
      <div style={{ opacity: a, transform: `translateX(${(1 - a) * -120}px)` }}><Box color={C.colors[2]} w={900} h={340} neon={neon}><Fit text={clip(s.left, 44)} width={820} max={84} maxChars={18} /></Box></div>
      <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 70, color: C.dim }}>VS</div>
      <div style={{ opacity: b, transform: `translateX(${(1 - b) * 120}px)` }}><Box color={C.colors[1]} w={900} h={340} neon={neon}><Fit text={clip(s.right, 44)} width={820} max={84} maxChars={18} /></Box></div>
    </Center>
  );
};

const IconScene: React.FC<{ s: Scene; neon?: boolean }> = ({ s, neon }) => {
  const a = useAppear();
  return (
    <Center gap={50}>
      <div style={{ transform: `scale(${0.6 + 0.4 * a}) rotate(${(1 - a) * -12}deg)`, opacity: a }}>
        <Box color={C.colors[3]} w={560} h={560} neon={neon}><Icon name={s.icon} size={380} color={C.colors[0]} glow={neon} /></Box>
      </div>
      <Fit text={clip(s.text, 80)} width={900} max={96} maxChars={20} />
    </Center>
  );
};

const Stack: React.FC<{ s: Scene; neon?: boolean }> = ({ s, neon }) => {
  const items = (s.items || []).slice(0, 4).map((x) => clip(x, 64)).filter(Boolean);
  return (
    <Center gap={26}>
      {s.text ? <Fit text={clip(s.text, 40)} width={880} max={66} color={C.dim} weight={700} maxChars={24} /> : null}
      {items.map((t, i) => <StackItem key={i} i={i} t={t} h={items.length <= 2 ? 360 : items.length === 3 ? 270 : 210} neon={neon} />)}
    </Center>
  );
};
const StackItem: React.FC<{ i: number; t: string; h: number; neon?: boolean }> = ({ i, t, h, neon }) => {
  const a = useAppear(i * 8);
  const col = C.colors[(i + 1) % C.colors.length];
  return (
    <div style={{ opacity: a, transform: `translateX(${(1 - a) * 200}px)` }}>
      <Box color={col} w={920} h={h} neon={neon}><Fit text={t} width={840} max={100} maxChars={20} /></Box>
    </div>
  );
};

const Twist: React.FC<{ s: Scene }> = ({ s }) => {
  const f = useCurrentFrame();
  const a = useAppear();
  const shake = Math.sin(f * 1.7) * (f < 14 ? 14 : 3);
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: 300, height: 900, borderRadius: 48, background: C.colors[0], transform: `translateX(${shake}px) scale(${0.85 + 0.15 * a})`,
      display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `14px 14px 0 ${C.colors[2]}` }}>
      <Fit text={clip(s.text, 60)} width={860} max={130} color={C.dark} maxChars={14} />
    </div>
  );
};

export const SceneView: React.FC<{ scene: Scene; neon?: boolean }> = ({ scene, neon }) => {
  switch (scene.type) {
    case "hook": return <Hook s={scene} neon={neon} />;
    case "bigNumber": return <BigNumber s={scene} neon={neon} />;
    case "flow": return <Flow s={scene} neon={neon} />;
    case "compare": return <Compare s={scene} neon={neon} />;
    case "icon": return <IconScene s={scene} neon={neon} />;
    case "stack": return <Stack s={scene} neon={neon} />;
    case "twist": return <Twist s={scene} />;
    default: return null;
  }
};
export const SCENE_WIDTH = W;
