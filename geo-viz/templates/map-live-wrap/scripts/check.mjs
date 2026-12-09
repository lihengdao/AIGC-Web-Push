#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wrapPath = fs.existsSync(path.join(root, "wrap.json"))
  ? path.join(root, "wrap.json")
  : path.join(root, "wrap.example.json");

function fail(msg) {
  console.error("check failed:", msg);
  process.exit(1);
}

function warn(msg) {
  console.warn("check warn:", msg);
}

const wrap = JSON.parse(fs.readFileSync(wrapPath, "utf8"));
if (!wrap.video) fail("需要 video");
if (!(Number(wrap.videoDurationSec) > 0)) fail("需要 videoDurationSec > 0");

const width = Number(wrap.width) || 1920;
const height = Number(wrap.height) || 1080;
if (width < 1280 || height < 720) {
  fail(`画幅 ${width}×${height} 过低，易糊（建议 ≥1280×720，默认 1920×1080）`);
}

const videoAbs = path.resolve(root, wrap.video);
const usingReal = path.basename(wrapPath) === "wrap.json";
if (usingReal && !fs.existsSync(videoAbs)) {
  fail(`找不到底片: ${videoAbs}`);
}

if (fs.existsSync(videoAbs)) {
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height:format=duration",
        "-of",
        "json",
        videoAbs,
      ],
      { encoding: "utf8" }
    );
    const j = JSON.parse(out);
    const stream = (j.streams && j.streams[0]) || {};
    const vw = Number(stream.width);
    const vh = Number(stream.height);
    const dur = Number(j.format?.duration);
    if (vw > 0 && vh > 0) {
      console.log(`底片 ${vw}×${vh}` + (dur > 0 ? ` · ${dur.toFixed(2)}s` : ""));
      if (vw < width * 0.92 || vh < height * 0.92) {
        warn(
          `底片 ${vw}×${vh} 小于 wrap ${width}×${height}，包装会放大变糊；请用 W/H≥${width}×${height} 重跑 map-live npm run record`
        );
      }
      if (dur > 0) {
        const drift = Math.abs(dur - Number(wrap.videoDurationSec));
        if (drift > 0.6) {
          warn(
            `videoDurationSec=${wrap.videoDurationSec} 与底片时长 ${dur.toFixed(2)}s 相差 ${drift.toFixed(2)}s，请改 wrap.json`
          );
        }
      }
    }
  } catch {
    warn("无 ffprobe 或探测失败，跳过底片分辨率/时长核对");
  }
}

for (const c of wrap.captions || []) {
  if (!(c.endSec > c.startSec)) fail(`字幕区间无效: ${JSON.stringify(c)}`);
  if (c.startSec < 0 || c.endSec > wrap.videoDurationSec + 0.05) {
    fail(`字幕超出底片时长: ${JSON.stringify(c)}`);
  }
}
for (const m of wrap.markers || []) {
  if (!(m.atSec >= 0) || m.atSec > wrap.videoDurationSec) {
    fail(`marker 时间无效: ${JSON.stringify(m)}`);
  }
}

if (wrap.narration) {
  const p = path.resolve(root, wrap.narration);
  if (usingReal && !fs.existsSync(p)) {
    fail(`找不到旁白: ${p}`);
  }
}

console.log("check ok", path.relative(process.cwd(), wrapPath), `${width}×${height}`);
