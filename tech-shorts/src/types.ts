export type IconName = "bolt" | "wifi" | "lock" | "cloud" | "clock" | "chip" | "screen" | "wave" | "magnet" | "question";
export type SceneType = "hook" | "bigNumber" | "flow" | "compare" | "icon" | "stack" | "twist";
export type Scene = {
  type: SceneType;
  text?: string; sub?: string; number?: string; label?: string;
  items?: string[]; left?: string; right?: string; icon?: IconName; chapter?: string;
};
export type Word = { w: string; s: number; e: number };
export type Line = { i: number; s: number; e: number; text: string; words: Word[] };
export type StyleFlags = { neon?: boolean; progress?: boolean; chapters?: boolean };
export type EpisodeData = { ep: string; fps: number; total: number; audio?: string; style: StyleFlags; lines: Line[]; scenes: Scene[] };
export type EpisodeProps = { data?: EpisodeData; bgOnly?: boolean };
