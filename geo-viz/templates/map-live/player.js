(function () {
  const cfg = window.__MAP_LIVE__;
  const sub = document.getElementById("sub");
  const tip = document.getElementById("tip");
  const progress = document.getElementById("progress");
  const errEl = document.getElementById("err");
  const titleEl = document.getElementById("title");
  const skinLabel = document.getElementById("skinLabel");
  const compassEl = document.getElementById("compass");

  // 单源锁定高德：国内 Web 端楼块/卫星/驾车最稳。JS API 2.0 无手机 App 全景街景。
  const SKINS = {
    plane: { label: "平面路网", satellite: false, buildings: false, prefer3d: false, street: false },
    satellite: { label: "卫星平面", satellite: true, buildings: false, prefer3d: false, street: false },
    satellite3d: { label: "卫星 3D", satellite: true, buildings: false, prefer3d: true, street: false },
    building3d: { label: "楼块 2.5D", satellite: false, buildings: true, prefer3d: true, street: false },
    street: { label: "街景感 2.5D", satellite: false, buildings: true, prefer3d: true, street: true },
  };

  function showErr(msg) {
    errEl.style.display = "grid";
    errEl.textContent = msg;
  }

  if (!cfg || !cfg.credentials) {
    showErr("缺少 runtime/config.js。请先在本目录执行 npm run prepare-runtime");
    return;
  }

  titleEl.textContent = cfg.title || `${cfg.from} → ${cfg.to}`;

  if (/(?:^|[?&])clean=1(?:&|$)/.test(location.search)) {
    document.body.classList.add("clean");
    const btn = document.getElementById("btnClean");
    if (btn) btn.textContent = "显示控件";
  }

  /** ?rec=1 → brief.clarity 或 1920×1080；?rec=1920x1080；?ss=2 超采样（内部 2× 再缩回更锐） */
  (function applyRecordStage() {
    const m = location.search.match(/[?&]rec=([^&]*)/);
    if (!m) return;
    let w = (cfg.clarity && cfg.clarity.width) || 1920;
    let h = (cfg.clarity && cfg.clarity.height) || 1080;
    const raw = decodeURIComponent(m[1] || "1");
    if (raw !== "1" && raw !== "") {
      const parts = raw.toLowerCase().split("x");
      const rw = Number(parts[0]);
      const rh = Number(parts[1]);
      if (rw >= 640 && rh >= 360) {
        w = Math.round(rw);
        h = Math.round(rh);
      }
    }
    // 超采样：brief.clarity.supersample / ?ss=2 → 内部按 2× 开画布（录完再缩回目标分辨率）
    let ss = Number((cfg.clarity && cfg.clarity.supersample) || 1) || 1;
    const ssM = location.search.match(/[?&]ss=([0-9.]+)/);
    if (ssM) ss = Number(ssM[1]) || ss;
    ss = Math.max(1, Math.min(2, ss));
    const bufW = Math.round(w * ss);
    const bufH = Math.round(h * ss);

    document.body.classList.add("rec-stage");
    document.documentElement.style.setProperty("--rec-w", bufW + "px");
    document.documentElement.style.setProperty("--rec-h", bufH + "px");

    function fitRecScale() {
      const sx = window.innerWidth / bufW;
      const sy = window.innerHeight / bufH;
      const s = Math.min(1, sx, sy);
      document.documentElement.style.setProperty("--rec-scale", String(s));
    }
    fitRecScale();
    window.addEventListener("resize", fitRecScale);

    window.__MAP_LIVE_REC__ = {
      width: w,
      height: h,
      bufferWidth: bufW,
      bufferHeight: bufH,
      supersample: ss,
    };
  })();

  window._AMapSecurityConfig = {
    securityJsCode: cfg.credentials.amapSecurityJsCode,
  };

  const script = document.createElement("script");
  script.src =
    "https://webapi.amap.com/maps?v=2.0&key=" +
    encodeURIComponent(cfg.credentials.amapWebKey);
  script.onerror = function () {
    showErr("高德 JS API 加载失败");
  };
  script.onload = function () {
    start();
  };
  document.head.appendChild(script);

  function setProgress(p) {
    progress.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(2) + "%";
  }

  function haversine(a, b) {
    const toRad = Math.PI / 180;
    const dLat = (b[1] - a[1]) * toRad;
    const dLng = (b[0] - a[0]) * toRad;
    const lat1 = a[1] * toRad;
    const lat2 = b[1] * toRad;
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 6371000 * 2 * Math.asin(Math.sqrt(h));
  }

  function buildDist(path) {
    const dist = [0];
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      total += haversine(path[i - 1], path[i]);
      dist.push(total);
    }
    return { dist, total };
  }

  function pointAt(path, dist, total, t) {
    if (!path.length) return [0, 0];
    if (t <= 0) return path[0];
    if (t >= 1) return path[path.length - 1];
    const target = total * t;
    let i = 1;
    while (i < dist.length && dist[i] < target) i++;
    const a = path[i - 1];
    const b = path[i] || a;
    const seg = dist[i] - dist[i - 1] || 1;
    const u = (target - dist[i - 1]) / seg;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }

  function bearing(from, to) {
    const lng1 = (from[0] * Math.PI) / 180;
    const lat1 = (from[1] * Math.PI) / 180;
    const lng2 = (to[0] * Math.PI) / 180;
    const lat2 = (to[1] * Math.PI) / 180;
    const y = Math.sin(lng2 - lng1) * Math.cos(lat2);
    const x =
      Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(lng2 - lng1);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpAngle(a, b, t) {
    let d = ((b - a + 540) % 360) - 180;
    return (a + d * t + 360) % 360;
  }

  function damp(current, target, lambda, dt) {
    return lerp(current, target, 1 - Math.exp(-lambda * dt));
  }

  function dampAngle(current, target, lambda, dt) {
    return lerpAngle(current, target, 1 - Math.exp(-lambda * dt));
  }

  function normalizeSkin(name) {
    return SKINS[name] ? name : "plane";
  }

  function cameraForMode(mode, tInShot) {
    const u = easeInOut(Math.min(1, Math.max(0, tInShot)));
    switch (mode) {
      case "overview":
        return { pitch: 0, zoom: 14.3, follow: 0.25 };
      case "approach":
        return { pitch: lerp(10, 38, u), zoom: lerp(15.05, 16.0, u), follow: 0.6 };
      case "street3d":
        return {
          pitch: lerp(57, 63, Math.sin(u * Math.PI) * 0.4 + 0.5),
          zoom: 17.55,
          follow: 1,
        };
      case "wide":
        return { pitch: lerp(38, 16, u), zoom: lerp(16.35, 15.1, u), follow: 0.45 };
      default:
        return { pitch: 35, zoom: 16, follow: 0.8 };
    }
  }

  function shotAt(shots, t) {
    let acc = 0;
    for (let i = 0; i < shots.length; i++) {
      const w = shots[i].weight;
      if (t <= acc + w || i === shots.length - 1) {
        const local = w > 0 ? (t - acc) / w : 0;
        return {
          index: i,
          mode: shots[i].mode,
          skin: normalizeSkin(shots[i].skin),
          local: Math.min(1, Math.max(0, local)),
          weight: w,
        };
      }
      acc += w;
    }
    const last = shots[shots.length - 1];
    return {
      index: shots.length - 1,
      mode: last.mode,
      skin: normalizeSkin(last.skin),
      local: 1,
      weight: last.weight,
    };
  }

  function smoothCfg() {
    const s = (cfg && cfg.smooth) || {};
    return {
      edge: typeof s.edge === "number" ? s.edge : 0.16,
      pitchLambda: typeof s.pitchLambda === "number" ? s.pitchLambda : 3.2,
      zoomLambda: typeof s.zoomLambda === "number" ? s.zoomLambda : 2.2,
      rotLambdaBase: typeof s.rotLambdaBase === "number" ? s.rotLambdaBase : 2.0,
      rotLambdaFollow: typeof s.rotLambdaFollow === "number" ? s.rotLambdaFollow : 1.8,
      centerLambda: typeof s.centerLambda === "number" ? s.centerLambda : 11,
      zoomApplyEveryFrame: s.zoomApplyEveryFrame !== false,
      pathSmooth: typeof s.pathSmooth === "number" ? s.pathSmooth : 0,
      lookAhead: typeof s.lookAhead === "number" ? s.lookAhead : 0.01,
      maxDt: typeof s.maxDt === "number" ? s.maxDt : 0.05,
      deferSkin: !!s.deferSkin,
      name: s.name || "normal",
    };
  }

  /** Chaikin 折线光滑：顶档 cinematic 减少折角甩镜 */
  function smoothPath(pts, iterations) {
    let p = Array.isArray(pts) ? pts.slice() : [];
    const n = Math.max(0, Math.min(4, iterations | 0));
    for (let k = 0; k < n; k++) {
      if (p.length < 3) break;
      const out = [p[0]];
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i];
        const b = p[i + 1];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      out.push(p[p.length - 1]);
      p = out;
    }
    return p;
  }

  /** 过整数 zoom 级时减速，减轻瓦片 LOD 跳变 */
  function easeZoomToward(current, target, lambda, dt) {
    let next = damp(current, target, lambda, dt);
    const lo = Math.min(current, target);
    const hi = Math.max(current, target);
    const cross = Math.ceil(lo);
    if (cross < hi && cross > lo) {
      const dist = Math.abs(next - cross);
      if (dist < 0.12) {
        // 贴着整数级时再减速一档
        next = damp(current, target, lambda * 0.45, dt);
      }
    }
    return next;
  }

  /** 镜间交界做目标相机混合，避免 pitch/zoom 硬切 */
  function blendedCamera(shots, t) {
    const shot = shotAt(shots, t);
    const cam = cameraForMode(shot.mode, shot.local);
    const edge = smoothCfg().edge;
    if (shot.local < edge && shot.index > 0) {
      const prev = shots[shot.index - 1];
      const prevCam = cameraForMode(prev.mode, 1);
      const k = easeInOut(shot.local / edge);
      const skin = shot.local < edge * 0.45 ? normalizeSkin(prev.skin) : shot.skin;
      return refineCam(
        {
          pitch: lerp(prevCam.pitch, cam.pitch, k),
          zoom: lerp(prevCam.zoom, cam.zoom, k),
          follow: lerp(prevCam.follow, cam.follow, k),
        },
        skin,
        shot.mode
      );
    }
    if (shot.local > 1 - edge && shot.index < shots.length - 1) {
      const next = shots[shot.index + 1];
      const nextCam = cameraForMode(next.mode, 0);
      const k = easeInOut((shot.local - (1 - edge)) / edge);
      const skin = shot.local > 1 - edge * 0.45 ? normalizeSkin(next.skin) : shot.skin;
      return refineCam(
        {
          pitch: lerp(cam.pitch, nextCam.pitch, k),
          zoom: lerp(cam.zoom, nextCam.zoom, k),
          follow: lerp(cam.follow, nextCam.follow, k),
        },
        skin,
        shot.mode
      );
    }
    return refineCam(cam, shot.skin, shot.mode);
  }

  function refineCam(cam, skin, mode) {
    const meta = SKINS[normalizeSkin(skin)] || SKINS.plane;
    let pitch = cam.pitch;
    let zoom = cam.zoom;
    let follow = cam.follow;
    if (meta.street) {
      pitch = Math.max(pitch, 60);
      zoom = Math.max(zoom, 17.6);
      follow = 1;
    } else if (meta.buildings && mode === "street3d") {
      pitch = Math.max(pitch, 52);
      zoom = Math.max(zoom, 16.8);
    }
    return { pitch: pitch, zoom: zoom, follow: follow, skin: skin, mode: mode };
  }

  function detectWebGL() {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl", { failIfMajorPerformanceCaveat: false }) ||
        c.getContext("experimental-webgl", { failIfMajorPerformanceCaveat: false });
      if (!gl) return false;
      if (AMap.Browser) {
        AMap.Browser.isWebGL = true;
        AMap.Browser.any3d = true;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function start() {
    const shots = Array.isArray(cfg.shots) && cfg.shots.length ? cfg.shots : [
      { mode: "overview", weight: 0.2, skin: "plane" },
      { mode: "approach", weight: 0.25, skin: "satellite" },
      { mode: "street3d", weight: 0.4, skin: "street" },
      { mode: "wide", weight: 0.15, skin: "satellite3d" },
    ];

    if (window.__MAP_LIVE_REC__) {
      tip.textContent =
        "定幅录制 " +
        window.__MAP_LIVE_REC__.width +
        "×" +
        window.__MAP_LIVE_REC__.height +
        " · 请按画框像素采集，勿放大小窗";
    }

    const webglOk = detectWebGL();
    const wantTilt = shots.some(function (s) {
      return (
        s.mode === "street3d" ||
        s.mode === "approach" ||
        s.mode === "wide" ||
        SKINS[normalizeSkin(s.skin)]?.prefer3d
      );
    });
    const use3D = webglOk && wantTilt;
    const defaultSkin = normalizeSkin(cfg.mapMode || shots[0].skin || "plane");

    const map = new AMap.Map("map", {
      viewMode: use3D ? "3D" : "2D",
      pitchEnable: use3D,
      rotateEnable: true,
      // 漫游由 rAF 驱动；关掉交互缩放/拖拽，避免与自动镜头抢控制
      scrollWheel: false,
      doubleClickZoom: false,
      dragEnable: false,
      keyboardEnable: false,
      jogEnable: false,
      pitch: 0,
      zoom: 14,
      // 缺坐标时落在示例路线附近（国贸）；prepare 后会有 fromLngLat
      center: Array.isArray(cfg.fromLngLat) ? cfg.fromLngLat : [116.461, 39.909],
      mapStyle: cfg.mapStyle || "amap://styles/normal",
      features: ["bg", "road", "building", "point"],
      showBuildingBlock: use3D,
      buildingAnimation: use3D,
      WebGLParams: {
        preserveDrawingBuffer: true,
        antialias: true,
      },
    });
    window.__amap = map;

    // 定幅后强制按容器真像素重建，避免画布小于 CSS 导致发糊
    let sharpenTipOnce = false;
    function sharpenMapBuffer() {
      try {
        map.resize();
      } catch (_) {}
      if (!sharpenTipOnce && window.__MAP_LIVE_REC__ && tip) {
        sharpenTipOnce = true;
        const rec = window.__MAP_LIVE_REC__;
        const bw = rec.bufferWidth || rec.width;
        const bh = rec.bufferHeight || rec.height;
        tip.textContent =
          "定幅 " +
          rec.width +
          "×" +
          rec.height +
          " · 画布 " +
          bw +
          "×" +
          bh +
          (rec.supersample > 1 ? "（超采样 " + rec.supersample + "× 更锐）" : "") +
          " · 请按画框/canvas 采集，勿放大小窗";
      }
    }

    let path = [];
    let distMeta = { dist: [0], total: 1 };
    let car = null;
    let raf = 0;
    let startAt = 0;
    let lastNow = 0;
    let durationMs = (cfg.durationSec || 90) * 1000;
    let routeStarted = false;
    let currentSkin = "";
    let skinLocked = null; // 手动预览时锁定底图
    let layers = {
      satellite: null,
      roadNet: null,
      default: null,
      buildings: null,
      traffic: null,
    };
    let buildingsOn = false;
    let trafficOn = false;
    let camState = { pitch: 0, zoom: 14.2, rotation: 0, lng: null, lat: null };
    // 已应用到地图的相机
    let appliedCam = { pitch: null, zoom: null, rotation: null };
    let trafficWanted = !!cfg.traffic;

    function ensureLayers() {
      if (!layers.satellite) layers.satellite = new AMap.TileLayer.Satellite();
      if (!layers.roadNet) layers.roadNet = new AMap.TileLayer.RoadNet();
      if (!layers.default) layers.default = new AMap.TileLayer();
      if (!layers.traffic && typeof AMap.TileLayer.Traffic === "function") {
        layers.traffic = new AMap.TileLayer.Traffic({ zIndex: 12, opacity: 0.75 });
      }
      if (!layers.buildings && typeof AMap.Buildings === "function") {
        layers.buildings = new AMap.Buildings({
          zooms: [15, 20],
          zIndex: 10,
          heightFactor: metaHeightFactor(),
        });
      }
    }

    function setTrafficVisible(on) {
      ensureLayers();
      if (!layers.traffic) return;
      try {
        if (on && !trafficOn) {
          map.add(layers.traffic);
          trafficOn = true;
        } else if (!on && trafficOn) {
          map.remove(layers.traffic);
          trafficOn = false;
        }
      } catch (_) {}
      const btn = document.querySelector('[data-overlay="traffic"]');
      if (btn) btn.classList.toggle("active", !!on);
    }

    function metaHeightFactor() {
      return 2.2;
    }

    function setBuildingsVisible(on) {
      if (!use3D) return;
      ensureLayers();
      if (!layers.buildings) return;
      try {
        if (on && !buildingsOn) {
          map.add(layers.buildings);
          buildingsOn = true;
        } else if (!on && buildingsOn) {
          map.remove(layers.buildings);
          buildingsOn = false;
        }
      } catch (_) {}
      try {
        if (typeof map.setStatus === "function") {
          map.setStatus({ showBuildingBlock: !!on });
        }
      } catch (_) {}
    }

    /** 手动预览某皮肤时的俯仰/缩放目标（与分镜相机分开，避免 tick 把 pitch 压回 0） */
    function skinCamera(meta) {
      if (!use3D || !meta) return { pitch: 0, zoom: null };
      if (meta.street) return { pitch: 62, zoom: 17.6 };
      if (meta.prefer3d || meta.buildings) {
        return { pitch: meta.satellite ? 48 : 55, zoom: 16.8 };
      }
      return { pitch: 0, zoom: null };
    }

    function applySkin(name, force) {
      const skin = normalizeSkin(name);
      if (!force && skin === currentSkin) return;
      currentSkin = skin;
      const meta = SKINS[skin];
      ensureLayers();
      try {
        if (meta.satellite) {
          map.setLayers([layers.satellite, layers.roadNet]);
        } else {
          map.setLayers([layers.default]);
          map.setMapStyle(cfg.mapStyle || "amap://styles/normal");
        }
        // setLayers 会清掉叠加层，楼块/路况需重挂
        buildingsOn = false;
        trafficOn = false;
      } catch (_) {}
      try {
        map.setFeatures(["bg", "road", "building", "point"]);
      } catch (_) {}
      setBuildingsVisible(!!(use3D && meta.buildings));
      setTrafficVisible(trafficWanted);
      // 抬俯仰：cinematic/soft 只改目标由 tick 缓入；其它档可快跟一层，避免楼块贴地
      if (use3D) {
        try {
          const cam = skinCamera(meta);
          const softLock =
            (cfg.smooth && (cfg.smooth.name === "cinematic" || cfg.smooth.name === "soft")) ||
            false;
          if (cam.zoom != null) {
            if (!softLock) {
              map.setPitch(cam.pitch, true);
              map.setZoom(cam.zoom, true);
              camState.pitch = cam.pitch;
              camState.zoom = cam.zoom;
              appliedCam.pitch = cam.pitch;
              appliedCam.zoom = cam.zoom;
            }
            // softLock：不硬切，留给 rAF 阻尼缓入
          } else if (!softLock) {
            map.setPitch(0, true);
            camState.pitch = 0;
            appliedCam.pitch = 0;
          }
        } catch (_) {}
      }
      if (skinLabel) skinLabel.textContent = meta.label;
      tip.textContent =
        (use3D ? "3D 镜头" : "平面跟车") +
        " · " +
        meta.label +
        (webglOk
          ? ""
          : "（无 WebGL/软渲染常无楼块，云电脑 CPU 环境请改用本地精渲或平面）");
      document.querySelectorAll("[data-skin]").forEach(function (btn) {
        btn.classList.toggle("active", btn.getAttribute("data-skin") === skin);
      });
    }

    function resizeMap() {
      sharpenMapBuffer();
    }
    window.addEventListener("resize", resizeMap);
    map.on("complete", sharpenMapBuffer);
    setTimeout(sharpenMapBuffer, 200);
    setTimeout(sharpenMapBuffer, 800);

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function fly() {
      if (path.length < 2) return;
      stop();
      startAt = performance.now();
      lastNow = startAt;
      const c0 = map.getCenter && map.getCenter();
      camState = {
        pitch: map.getPitch() || 0,
        zoom: map.getZoom() || 14.2,
        rotation: map.getRotation() || 0,
        lng: c0 && c0.lng != null ? c0.lng : path[0][0],
        lat: c0 && c0.lat != null ? c0.lat : path[0][1],
      };
      appliedCam = { pitch: null, zoom: null, rotation: null };
      setProgress(0);
      sub.textContent = "漫游中";
      if (!skinLocked) applySkin(normalizeSkin(shots[0].skin || defaultSkin), true);

      const tick = function (now) {
        const sm0 = smoothCfg();
        const dt = Math.min(
          sm0.maxDt || 0.05,
          Math.max(0.001, (now - lastNow) / 1000)
        );
        lastNow = now;
        const raw = Math.min(1, (now - startAt) / durationMs);
        // 顶档：两端再缓入缓出一点
        const t =
          sm0.name === "cinematic"
            ? easeInOut(easeInOut(raw))
            : easeInOut(raw);
        const pos = pointAt(path, distMeta.dist, distMeta.total, t);
        const look = pointAt(
          path,
          distMeta.dist,
          distMeta.total,
          Math.min(1, t + (sm0.lookAhead || 0.01))
        );
        const target = blendedCamera(shots, t);
        const rotFollow = bearing(pos, look) - 90;
        const shotInfo = shotAt(shots, t);

        // 顶档延后切皮肤：避开镜间混合区，减少 setLayers 闪卡（同肤不重复 force）
        if (skinLocked) {
          if (normalizeSkin(skinLocked) !== currentSkin) applySkin(skinLocked, true);
        } else if (sm0.deferSkin) {
          const edge = sm0.edge;
          const want = normalizeSkin(target.skin);
          const inStable =
            shotInfo.local > edge * 0.85 && shotInfo.local < 1 - edge * 0.85;
          const zoomSettled = Math.abs(camState.zoom - target.zoom) < 0.15;
          if (want !== currentSkin && inStable && zoomSettled) {
            applySkin(want, true);
          }
        } else if (normalizeSkin(target.skin) !== currentSkin) {
          applySkin(target.skin);
        }

        // 朝向：默认遵守上北下南；仅 follow / auto 的贴地段才跟车转向
        const headingMode = String(cfg.headingMode || "auto").toLowerCase();
        const follow = target.follow;
        // 手动锁皮肤时用皮肤相机，否则 tick 会把刚抬起的俯仰 damp 回分镜值
        let pitchTarget = use3D ? target.pitch : 0;
        let zoomTarget = target.zoom;
        if (skinLocked && use3D) {
          const lockedMeta = SKINS[normalizeSkin(skinLocked)];
          const cam = skinCamera(lockedMeta);
          pitchTarget = cam.pitch;
          if (cam.zoom != null) zoomTarget = cam.zoom;
        }
        let rotDesired = 0;
        if (use3D) {
          if (headingMode === "follow") {
            rotDesired = rotFollow;
          } else if (headingMode === "north") {
            rotDesired = 0;
          } else {
            // auto：overview / wide 北朝上；street3d 跟车；approach 过渡少转
            if (target.mode === "street3d") rotDesired = rotFollow;
            else if (target.mode === "approach" && follow > 0.85) rotDesired = rotFollow * 0.35;
            else rotDesired = 0;
          }
        }

        const sm = sm0;
        camState.pitch = damp(camState.pitch, pitchTarget, sm.pitchLambda, dt);
        camState.zoom = easeZoomToward(
          camState.zoom,
          zoomTarget,
          Math.max(0.55, sm.zoomLambda),
          dt
        );
        camState.rotation = dampAngle(
          camState.rotation,
          rotDesired,
          headingMode === "north"
            ? Math.max(4.2, sm.pitchLambda + 0.8)
            : sm.rotLambdaBase + follow * sm.rotLambdaFollow,
          dt
        );
        // 中心也阻尼：跟车稳、少抖
        if (camState.lng == null) {
          camState.lng = pos[0];
          camState.lat = pos[1];
        } else {
          camState.lng = damp(camState.lng, pos[0], sm.centerLambda, dt);
          camState.lat = damp(camState.lat, pos[1], sm.centerLambda, dt);
        }

        if (car) car.setPosition(pos);
        // 立即设值（true）：自管平滑，绝不叠加高德内置动画
        try {
          map.setCenter([camState.lng, camState.lat], true);
          const z = camState.zoom;
          const p = camState.pitch;
          const r = camState.rotation;
          const everyZoom = sm.zoomApplyEveryFrame || sm.name === "cinematic" || sm.name === "soft";
          const zoomEps = sm.name === "crisp" ? 0.028 : 0.012;
          if (
            everyZoom ||
            appliedCam.zoom == null ||
            Math.abs(z - appliedCam.zoom) >= zoomEps
          ) {
            map.setZoom(z, true);
            appliedCam.zoom = z;
          }
          if (use3D) {
            map.setPitch(p, true);
            appliedCam.pitch = p;
            map.setRotation(r, true);
            appliedCam.rotation = r;
          }
        } catch (_) {}

        // 指北针：红 N 始终朝地理北（抵消地图 rotation）
        if (compassEl) {
          compassEl.style.transform =
            "rotate(" + (-(camState.rotation || 0)).toFixed(2) + "deg)";
        }

        setProgress(raw);
        if (raw < 1) {
          raf = requestAnimationFrame(tick);
        } else {
          sub.textContent = "结束 · 点重播可再录";
          setProgress(1);
        }
      };
      raf = requestAnimationFrame(tick);
    }

    function mountPath(nextPath, km, driveMin) {
      const smMount = smoothCfg();
      path =
        smMount.pathSmooth > 0
          ? smoothPath(nextPath, smMount.pathSmooth)
          : nextPath;
      if (path.length < 2) {
        showErr("路径点不足");
        return;
      }
      if (km != null && cfg.distanceKm == null && !cfg._explicitDuration) {
        const spk = Number(cfg.secPerKm) || 12;
        durationMs = Math.max(60, Math.round(km * spk)) * 1000;
      }
      if (km != null) {
        const floorNeeded = Math.max(60, Math.round(km * (Number(cfg.secPerKm) || 12)));
        if (cfg._explicitDuration && durationMs / 1000 < floorNeeded) {
          tip.textContent =
            "时长偏快：建议 ≥ " + floorNeeded + "s（当前 " + Math.round(durationMs / 1000) + "s）";
        }
        sub.textContent =
          "路线 " +
          Number(km).toFixed(1) +
          " km" +
          (driveMin != null ? " · 车程约 " + driveMin + " 分" : "") +
          " · 镜头 " +
          Math.round(durationMs / 1000) +
          "s";
      } else {
        sub.textContent = "镜头 " + Math.round(durationMs / 1000) + "s";
      }

      distMeta = buildDist(path);
      map.add(
        new AMap.Polyline({
          path: path,
          strokeColor: "#35d0ff",
          strokeWeight: 9,
          strokeOpacity: 0.92,
          showDir: true,
          zIndex: 50,
          lineJoin: "round",
          lineCap: "round",
        })
      );
      new AMap.Marker({
        map: map,
        position: path[0],
        label: { content: "起点", direction: "right" },
      });
      new AMap.Marker({
        map: map,
        position: path[path.length - 1],
        label: { content: "终点", direction: "right" },
      });
      (cfg.stops || []).forEach(function (stop, i) {
        if (!stop || !Array.isArray(stop.lngLat) || stop.lngLat.length !== 2) return;
        new AMap.Marker({
          map: map,
          position: stop.lngLat,
          label: {
            content: String(stop.name || "途经" + (i + 1)),
            direction: "top",
          },
          zIndex: 80,
        });
      });
      car = new AMap.Marker({
        map: map,
        position: path[0],
        content:
          '<div style="width:14px;height:14px;border-radius:50%;background:#7cffb2;border:2px solid #fff;box-shadow:0 0 12px #7cffb2"></div>',
        offset: new AMap.Pixel(-7, -7),
        zIndex: 100,
      });
      applySkin(skinLocked || defaultSkin, true);
      map.setZoomAndCenter(15, path[0], true, 500);
      setTimeout(fly, 800);
    }

    function beginRoute() {
      if (routeStarted) return;
      routeStarted = true;
      sub.textContent = "规划路线中…";

      if (Array.isArray(cfg.path) && cfg.path.length >= 2) {
        mountPath(cfg.path, cfg.distanceKm, null);
        return;
      }

      const travelMode = String(cfg.travelMode || "driving").toLowerCase();
      const pluginName =
        travelMode === "walking"
          ? "AMap.Walking"
          : travelMode === "riding"
            ? "AMap.Riding"
            : "AMap.Driving";

      AMap.plugin([pluginName], function () {
        const hasLL =
          Array.isArray(cfg.fromLngLat) &&
          cfg.fromLngLat.length === 2 &&
          Array.isArray(cfg.toLngLat) &&
          cfg.toLngLat.length === 2;
        const origin = hasLL
          ? new AMap.LngLat(cfg.fromLngLat[0], cfg.fromLngLat[1])
          : cfg.from;
        const dest = hasLL
          ? new AMap.LngLat(cfg.toLngLat[0], cfg.toLngLat[1])
          : cfg.to;

        function onRoute(status, result) {
          const route = result && (result.routes || result.rides || result.walks || [])[0];
          if (status === "complete" && route) {
            const pts = [];
            (route.steps || []).forEach(function (step) {
              (step.path || []).forEach(function (p) {
                pts.push([p.lng, p.lat]);
              });
            });
            mountPath(
              pts,
              (route.distance || 0) / 1000,
              route.time != null ? Math.round(route.time / 60) : null
            );
          } else if (hasLL) {
            mountPath([cfg.fromLngLat, cfg.toLngLat], cfg.distanceKm, null);
          } else {
            showErr(
              "路径规划失败（" + travelMode + "）：" + status + "。请检查起终点或 Key 权限。"
            );
          }
        }

        const viaLngLats = (cfg.stops || [])
          .filter(function (s) {
            return s && Array.isArray(s.lngLat) && s.lngLat.length === 2;
          })
          .slice(0, 16)
          .map(function (s) {
            return new AMap.LngLat(s.lngLat[0], s.lngLat[1]);
          });

        if (travelMode === "walking") {
          new AMap.Walking().search(origin, dest, onRoute);
        } else if (travelMode === "riding") {
          new AMap.Riding().search(origin, dest, onRoute);
        } else {
          const driving = new AMap.Driving({
            policy: AMap.DrivingPolicy.LEAST_TIME,
          });
          if (viaLngLats.length) {
            driving.search(origin, dest, { waypoints: viaLngLats }, onRoute);
          } else {
            driving.search(origin, dest, onRoute);
          }
        }
      });
    }

    document.getElementById("btnReplay").onclick = function () {
      skinLocked = null;
      fly();
    };
    function setCleanMode(on) {
      document.body.classList.toggle("clean", !!on);
      const label = document.body.classList.contains("clean") ? "显示控件" : "纯净录屏";
      const btn = document.getElementById("btnClean");
      if (btn) btn.textContent = label;
    }
    document.getElementById("btnClean").onclick = function () {
      setCleanMode(!document.body.classList.contains("clean"));
    };
    const btnCleanFloat = document.getElementById("btnCleanFloat");
    if (btnCleanFloat) {
      btnCleanFloat.onclick = function () {
        setCleanMode(false);
      };
    }

    document.querySelectorAll("[data-skin]").forEach(function (btn) {
      btn.onclick = function () {
        skinLocked = btn.getAttribute("data-skin");
        applySkin(skinLocked, true); // 俯仰/缩放已在 applySkin 内处理
      };
    });

    const btnUnlock = document.getElementById("btnSkinAuto");
    if (btnUnlock) {
      btnUnlock.onclick = function () {
        skinLocked = null;
        tip.textContent = "已恢复按分镜自动切底图";
      };
    }

    const btnTraffic = document.querySelector('[data-overlay="traffic"]');
    if (btnTraffic) {
      btnTraffic.onclick = function () {
        trafficWanted = !trafficOn;
        setTrafficVisible(trafficWanted);
        tip.textContent = trafficOn ? "路况层已开" : "路况层已关";
      };
      if (trafficWanted) setTrafficVisible(true);
    }

    map.on("complete", beginRoute);
    setTimeout(beginRoute, 2500);

    // 暴露调试接口，方便本机 Console 抽查
    window.__mapLive = {
      applySkin: function (s) {
        skinLocked = s;
        applySkin(s, true);
      },
      unlockSkin: function () {
        skinLocked = null;
      },
      replay: fly,
      getState: function () {
        return {
          skin: currentSkin,
          use3D: use3D,
          webglOk: webglOk,
          pitch: map.getPitch && map.getPitch(),
          zoom: map.getZoom && map.getZoom(),
          viewMode: map.getViewMode_ && map.getViewMode_(),
        };
      },
    };
  }
})();
