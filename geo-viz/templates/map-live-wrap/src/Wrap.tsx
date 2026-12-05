import React from "react";
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { WrapConfig } from "./wrapTypes";

const cardStyle: React.CSSProperties = {
  justifyContent: "center",
  alignItems: "center",
  background: "linear-gradient(160deg, #0b1220 0%, #15233a 100%)",
  color: "#fff",
  // Linux/WSL 无雅黑时用 Noto CJK，避免片头字幕豆腐块
  fontFamily:
    '"Noto Sans CJK SC", "WenQuanYi Micro Hei", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif',
};

const TitleCard: React.FC<{ text: string; subtitle?: string }> = ({
  text,
  subtitle,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const op = interpolate(frame, [0, 8, Math.max(9, fps * 2.5)], [0, 1, 1], {
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ ...cardStyle, opacity: op }}>
      <div style={{ fontSize: 64, fontWeight: 700, letterSpacing: "0.04em" }}>
        {text}
      </div>
      {subtitle ? (
        <div style={{ marginTop: 18, fontSize: 28, opacity: 0.85 }}>{subtitle}</div>
      ) : null}
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ ...cardStyle, opacity: op }}>
      <div style={{ fontSize: 52, fontWeight: 650 }}>{text}</div>
    </AbsoluteFill>
  );
};

const CaptionsLayer: React.FC<{
  captions: NonNullable<WrapConfig["captions"]>;
  fps: number;
}> = ({ captions, fps }) => {
  const frame = useCurrentFrame();
  const t = frame / fps;
  const cur = captions.find((c) => t >= c.startSec && t < c.endSec);
  if (!cur) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        bottom: 72,
        transform: "translateX(-50%)",
        maxWidth: "78%",
        padding: "12px 22px",
        borderRadius: 10,
        background: "rgba(0,0,0,0.55)",
        color: "#fff",
        fontSize: 34,
        fontWeight: 600,
        textAlign: "center",
        lineHeight: 1.35,
        fontFamily:
          '"Noto Sans CJK SC", "WenQuanYi Micro Hei", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif',
      }}
    >
      {cur.text}
    </div>
  );
};

const MarkersLayer: React.FC<{
  markers: NonNullable<WrapConfig["markers"]>;
  fps: number;
}> = ({ markers, fps }) => {
  const frame = useCurrentFrame();
  const { fps: vfps } = useVideoConfig();
  const t = frame / fps;
  const cur = markers.find((m) => {
    const hold = m.holdSec ?? 2.5;
    return t >= m.atSec && t < m.atSec + hold;
  });
  if (!cur) return null;
  const local = frame - Math.round(cur.atSec * fps);
  const pop = spring({
    frame: local,
    fps: vfps,
    config: { damping: 16, stiffness: 120 },
  });
  return (
    <div
      style={{
        position: "absolute",
        left: 48,
        top: 48,
        transform: `scale(${0.92 + pop * 0.08})`,
        opacity: Math.min(1, pop),
        padding: "14px 20px",
        borderRadius: 12,
        background: "rgba(12, 28, 48, 0.82)",
        border: "1px solid rgba(124, 255, 178, 0.45)",
        color: "#eafff4",
        fontSize: 30,
        fontWeight: 650,
        fontFamily:
          '"Noto Sans CJK SC", "WenQuanYi Micro Hei", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif',
        boxShadow: "0 8px 28px rgba(0,0,0,0.35)",
      }}
    >
      {cur.text}
    </div>
  );
};

function mediaExt(p: string, fallback: string): string {
  const m = /\.[a-z0-9]+$/i.exec(p);
  return m ? m[0].toLowerCase() : fallback;
}

const MapSegment: React.FC<{ config: WrapConfig }> = ({ config }) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <OffthreadVideo src={staticFile("map-live.mp4")} />
      <CaptionsLayer captions={config.captions || []} fps={fps} />
      <MarkersLayer markers={config.markers || []} fps={fps} />
      {config.narration ? (
        <Audio src={staticFile("narration" + mediaExt(config.narration, ".mp3"))} />
      ) : null}
      {config.music ? (
        <Audio
          src={staticFile("music" + mediaExt(config.music, ".mp3"))}
          volume={config.musicVolume ?? 0.18}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export const Wrap: React.FC<{ config: WrapConfig }> = ({ config }) => {
  const { fps } = useVideoConfig();
  const titleSec = config.title?.seconds ?? 0;
  const endSec = config.endCard?.seconds ?? 0;
  const titleFrames = Math.round(titleSec * fps);
  const mapFrames = Math.round(config.videoDurationSec * fps);
  const endFrames = Math.round(endSec * fps);

  return (
    <AbsoluteFill>
      {titleFrames > 0 && config.title ? (
        <Sequence durationInFrames={titleFrames} name="title">
          <TitleCard text={config.title.text} subtitle={config.title.subtitle} />
        </Sequence>
      ) : null}
      <Sequence from={titleFrames} durationInFrames={mapFrames} name="map">
        <MapSegment config={config} />
      </Sequence>
      {endFrames > 0 && config.endCard ? (
        <Sequence from={titleFrames + mapFrames} durationInFrames={endFrames} name="end">
          <EndCard text={config.endCard.text} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
