import React from "react";
import { Composition, staticFile } from "remotion";
import { Episode } from "./Episode";
import { EpisodeData, EpisodeProps } from "./types";
import { FPS, H, W } from "./theme";
import episodes from "./episodes.generated.json";

// One composition per episode, id "<ep>-<slug>". Everything else (lines, scenes, timing) comes from public/data/<ep>.json,
// written by scripts/lib/assemble.mjs before every bundle.
export const Root: React.FC = () => (
  <>
    {(episodes as { ep: string; slug: string }[]).map((e) => (
      <Composition
        key={e.ep}
        id={`${e.ep}-${e.slug}`}
        component={Episode as React.FC<EpisodeProps>}
        width={W}
        height={H}
        fps={FPS}
        durationInFrames={FPS * 10}
        defaultProps={{} as EpisodeProps}
        calculateMetadata={async ({ props }) => {
          const data: EpisodeData = await fetch(staticFile(`data/${e.ep}.json`)).then((r) => r.json());
          return { durationInFrames: Math.max(1, Math.ceil(data.total * FPS)), props: { ...props, data } };
        }}
      />
    ))}
  </>
);
