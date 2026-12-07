import React from "react";
import { IconName } from "./types";

const P: Record<IconName, React.ReactNode> = {
  bolt: <polygon points="55,5 25,55 48,55 40,95 78,40 54,40" />,
  wifi: <><path d="M10 38 Q50 0 90 38" /><path d="M24 52 Q50 28 76 52" /><path d="M38 66 Q50 54 62 66" /><circle cx="50" cy="80" r="5" /></>,
  lock: <><rect x="25" y="45" width="50" height="40" rx="6" /><path d="M33 45 V32 a17 17 0 0 1 34 0 V45" /></>,
  cloud: <path d="M28 78 H72 A16 16 0 0 0 74 46 A22 22 0 0 0 32 40 A19 19 0 0 0 28 78 Z" />,
  clock: <><circle cx="50" cy="50" r="38" /><path d="M50 24 V50 L68 60" /></>,
  chip: <><rect x="28" y="28" width="44" height="44" rx="5" /><path d="M38 14V28M50 14V28M62 14V28M38 72V86M50 72V86M62 72V86M14 38H28M14 50H28M14 62H28M72 38H86M72 50H86M72 62H86" /></>,
  screen: <><rect x="12" y="20" width="76" height="50" rx="6" /><path d="M35 85 H65 M50 70 V85" /></>,
  wave: <path d="M5 50 Q15 10 25 50 T45 50 T65 50 T85 50 T95 50" />,
  magnet: <path d="M25 15 V55 A25 25 0 0 0 75 55 V15 H60 V55 A10 10 0 0 1 40 55 V15 Z" />,
  question: <><path d="M35 35 A15 15 0 1 1 57 48 Q50 53 50 62" /><circle cx="50" cy="80" r="4" /></>,
};
export const ICON_NAMES = Object.keys(P) as IconName[];

export const Icon: React.FC<{ name?: string; size: number; color: string; glow?: boolean }> = ({ name, size, color, glow }) => {
  const key = (ICON_NAMES.includes(name as IconName) ? name : "question") as IconName;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" stroke={color} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round"
      style={glow ? { filter: `drop-shadow(0 0 14px ${color})` } : undefined}>
      {P[key]}
    </svg>
  );
};
