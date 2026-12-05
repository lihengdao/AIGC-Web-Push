/** 清晰度 / 平缓度 / 风格参数：与 references/map-live.md「质量自检」一致。 */

export const ALLOWED_SMOOTH = ["cinematic", "soft", "normal", "crisp"];

/** 镜头阻尼与交界混合（越大越跟得紧、越「脆」；cinematic 最稳、更吃资源） */
export const SMOOTH_PRESETS = {
  cinematic: {
    label: "极致最稳（顶档）",
    edge: 0.34,
    pitchLambda: 1.15,
    zoomLambda: 0.62,
    rotLambdaBase: 0.85,
    rotLambdaFollow: 0.75,
    centerLambda: 6.0,
    zoomApplyEveryFrame: true,
    pathSmooth: 3,
    lookAhead: 0.02,
    maxDt: 0.028,
    deferSkin: true,
  },
  soft: {
    label: "更柔",
    edge: 0.22,
    pitchLambda: 2.2,
    zoomLambda: 1.5,
    rotLambdaBase: 1.4,
    rotLambdaFollow: 1.2,
    centerLambda: 9,
    zoomApplyEveryFrame: true,
  },
  normal: {
    label: "标准",
    edge: 0.16,
    pitchLambda: 3.2,
    zoomLambda: 2.2,
    rotLambdaBase: 2.0,
    rotLambdaFollow: 1.8,
    centerLambda: 11,
    zoomApplyEveryFrame: true,
  },
  crisp: {
    label: "更利落",
    edge: 0.09,
    pitchLambda: 5.0,
    zoomLambda: 3.6,
    rotLambdaBase: 3.0,
    rotLambdaFollow: 2.5,
    centerLambda: 14,
    zoomApplyEveryFrame: false,
  },
};

export const CLARITY_DEFAULT = {
  width: 1920,
  height: 1080,
  minBitrateMbps: 12,
  recQuery: "clean=1&rec=1",
};

export function resolveSmooth(brief) {
  const name = String(brief.smooth || "normal").toLowerCase();
  const key = ALLOWED_SMOOTH.includes(name) ? name : "normal";
  return { name: key, ...SMOOTH_PRESETS[key] };
}

export function resolveClarity(brief) {
  const w = Number(brief.recWidth) > 0 ? Math.round(Number(brief.recWidth)) : CLARITY_DEFAULT.width;
  const h = Number(brief.recHeight) > 0 ? Math.round(Number(brief.recHeight)) : CLARITY_DEFAULT.height;
  // 超采样：1 或 2。2=内部按 2× 像素画地图再缩回，路网更锐，更吃 GPU
  let ss = Number(brief.recSupersample ?? brief.supersample ?? 1) || 1;
  ss = Math.max(1, Math.min(2, ss));
  const rec =
    w === 1920 && h === 1080
      ? "1"
      : `${w}x${h}`;
  const recQuery =
    ss > 1 ? `clean=1&rec=${rec}&ss=${ss}` : `clean=1&rec=${rec}`;
  return {
    width: w,
    height: h,
    supersample: ss,
    minBitrateMbps: CLARITY_DEFAULT.minBitrateMbps,
    recQuery,
    recParam: rec,
  };
}

/**
 * 质量自检：风格链路、平缓度、清晰度参数是否可交付。
 * @returns {{ errors: string[], warnings: string[], report: object }}
 */
export function assessQuality(brief, ctx = {}) {
  const errors = [];
  const warnings = [];
  const smooth = resolveSmooth(brief);
  const clarity = resolveClarity(brief);
  const durationSec = ctx.durationSec != null ? Number(ctx.durationSec) : Number(brief.durationSec) || null;
  const shots = ctx.shots || brief.shots || [];
  const theme = brief.theme || brief.mapTheme || "normal";
  const mapStyle = ctx.mapStyle || brief.mapStyle || "";
  const headingMode = brief.headingMode || "auto";
  const travelMode = brief.travelMode || brief.mode || "driving";

  if (brief.smooth != null && brief.smooth !== "" && !ALLOWED_SMOOTH.includes(String(brief.smooth).toLowerCase())) {
    errors.push(`未知 smooth: ${brief.smooth}（cinematic|soft|normal|crisp）`);
  }
  if (brief.recWidth != null && !(Number(brief.recWidth) >= 640)) {
    errors.push(`recWidth=${brief.recWidth} 无效（≥640）`);
  }
  if (brief.recHeight != null && !(Number(brief.recHeight) >= 360)) {
    errors.push(`recHeight=${brief.recHeight} 无效（≥360）`);
  }
  if (clarity.width * clarity.height < 1280 * 720) {
    errors.push(`录制画幅 ${clarity.width}×${clarity.height} 低于 720p，成片易糊`);
  } else if (clarity.width * clarity.height < 1920 * 1080) {
    warnings.push(`录制画幅 ${clarity.width}×${clarity.height} 低于默认 1080p，放大到 wrap 可能变糊`);
  }

  // 平缓度：相邻镜皮肤突变 + 单段时长 + cinematic 顶档是否「短到会卡」
  const skinSeq = [];
  const edge = Number(smooth.edge) || 0.12;
  // 镜内两端各 edge 在混合，稳定段占比约 (1-2*edge)；顶档要更长才不显赶
  const minShotComfort = smooth.name === "cinematic" ? 6 : smooth.name === "soft" ? 5 : 4;
  const minStableSec = smooth.name === "cinematic" ? 2.2 : 1.5;
  if (Array.isArray(shots) && shots.length && durationSec != null && durationSec > 0) {
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const sec = durationSec * (Number(s.weight) || 0);
      const stable = sec * Math.max(0.05, 1 - 2 * edge);
      skinSeq.push({ mode: s.mode, skin: s.skin || "plane", sec: Number(sec.toFixed(1)) });
      if (sec < 3) {
        errors.push(
          `镜头 ${s.mode}/${s.skin || "?"} 约 ${sec.toFixed(1)}s < 3s，必卡/硬切；加长 durationSec、调大该镜 weight，或减少 shots`
        );
      } else if (sec < minShotComfort) {
        warnings.push(
          `镜头 ${s.mode}/${s.skin || "?"} 约 ${sec.toFixed(1)}s，相对 smooth=${smooth.name} 偏紧（建议单镜 ≥${minShotComfort}s）；AI 应加长总时长或合并镜头`
        );
      }
      if (stable < minStableSec && sec >= 3) {
        warnings.push(
          `镜头 ${s.mode} 稳定段仅 ~${stable.toFixed(1)}s（edge=${edge}），易显忙乱；可加长本段或改 soft/normal`
        );
      }
      if (i > 0) {
        const prev = shots[i - 1];
        const prevSkin = prev.skin || "plane";
        const curSkin = s.skin || "plane";
        const jump =
          (prevSkin.includes("satellite") !== curSkin.includes("satellite") ||
            !!String(prevSkin).includes("street") !== !!String(curSkin).includes("street") ||
            (prevSkin === "plane" && curSkin !== "plane")) &&
          sec < 5;
        if (jump && (smooth.name === "crisp" || smooth.name === "cinematic")) {
          warnings.push(
            `皮肤 ${prevSkin}→${curSkin} 且本段仅 ${sec.toFixed(1)}s + smooth=${smooth.name}，切换易显硬；加长权重或减少皮肤跳变`
          );
        }
      }
    }
    if (smooth.name === "cinematic" && durationSec < shots.length * 5.5) {
      warnings.push(
        `smooth=cinematic 但总时长 ${durationSec}s、${shots.length} 镜，偏赶（建议 ≥${Math.ceil(shots.length * 5.5)}s 或减镜）；时长仍以用户/pace 为准，质量不足时 check 会警告`
      );
    }
  }

  if (smooth.name === "crisp" && (brief.pace === "fast" || (ctx.secPerKm != null && ctx.secPerKm <= 5))) {
    warnings.push("smooth=crisp 且节奏很快，沿路线易抖；讲解/交付建议 cinematic 或 soft");
  }
  if (!brief.smooth || brief.smooth === "") {
    warnings.push("未写 smooth：交付请默认 cinematic（高质量）；预览可用 normal/crisp");
  }

  const report = {
    theme,
    mapStyle,
    headingMode,
    travelMode,
    traffic: !!brief.traffic,
    smooth: {
      name: smooth.name,
      label: smooth.label,
      edge: smooth.edge,
      pitchLambda: smooth.pitchLambda,
      zoomLambda: smooth.zoomLambda,
      centerLambda: smooth.centerLambda,
    },
    clarity: {
      width: clarity.width,
      height: clarity.height,
      supersample: clarity.supersample || 1,
      recQuery: clarity.recQuery,
      minBitrateMbps: clarity.minBitrateMbps,
      openUrl: `http://127.0.0.1:8765/?${clarity.recQuery}`,
    },
    skinSeq,
    selfCheck: [
      "npm run check（本报告无 errors）",
      `浏览器打开 ${`http://127.0.0.1:8765/?${clarity.recQuery}`}（有显卡、能硬件加速；推荐 Chrome）`,
      "逐一点 平面/卫星/卫星3D/楼块2.5D/街景感/路况，确认风格切换无闪黑",
      "重播全段：俯仰/转向无硬切，贴地段沿路线平缓",
      headingMode === "north" || headingMode === "auto"
        ? "全景段确认上北下南"
        : "follow 模式确认观众能辨方位",
      `底片分辨率 ≥ ${clarity.width}×${clarity.height}，码率 ≥ ${clarity.minBitrateMbps} Mbps`,
      "map-live-wrap width/height 与底片一致后再渲染",
    ],
  };

  return { errors, warnings, report, smooth, clarity };
}

export function printQualityReport(report, { warnings = [] } = {}) {
  console.log("--- quality ---");
  console.log(
    `style theme=${report.theme} mapStyle=${report.mapStyle} heading=${report.headingMode} travel=${report.travelMode} traffic=${report.traffic}`
  );
  console.log(
    `smooth=${report.smooth.name}(${report.smooth.label}) edge=${report.smooth.edge} λp=${report.smooth.pitchLambda}/λz=${report.smooth.zoomLambda}`
  );
  console.log(
    `clarity ${report.clarity.width}×${report.clarity.height} open ${report.clarity.openUrl}`
  );
  if (report.skinSeq?.length) {
    console.log(
      "shots",
      report.skinSeq.map((s) => `${s.mode}/${s.skin}@${s.sec}s`).join(" → ")
    );
  }
  for (const w of warnings) console.warn("quality warn:", w);
  console.log("self-check:");
  for (const line of report.selfCheck) console.log("  [ ]", line);
}
