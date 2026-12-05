# map-live · 在线渲染

高德 Web 端按 `brief.json` 自动漫游，产出地图底片 `raw/map-live.mp4`。总流程见 `../../references/map-live.md`。旁白/字幕用同级 `map-live-wrap`。

**特点：** 快，真地图沿路线往前走；要地图 Key；有显卡三维更好，没显卡也能出但三维差。

## 用法

```bash
mkdir -p <作品目录>/raw <作品目录>/audio
cp -r <geo-viz>/templates/map-live <作品目录>/map-live
cd <作品目录>/map-live
cp brief.example.json brief.json
cp credentials.example.json credentials.json
# 编辑 from/to/pace；填入 Web 端 Key + 安全密钥
npm run check
npm run doctor   # 可选：凭证/runtime/raw/wrap 管道体检
npm run serve
```

**请用 Windows 本机 GPU Chrome**（硬件 WebGL；WSL/云 CPU 常无俯仰楼块）。厂商锁定高德，见 `references/map-live.md`。

出片（防糊）：

- 打开 `http://127.0.0.1:8765/?clean=1&rec=1`（定幅 1920×1080；竖版 `rec=1080x1920`）
- 采集软件框选画框像素，输出 ≥ 成片分辨率；勿录小窗再放大
- 可点「平面 / 卫星 / 卫星3D / 楼块2.5D / 街景感」；「自动切底图」跟 `shots[].skin`
- 保存为 `../raw/map-live.mp4`

可选：`amapWebServiceKey` 供 prepare 预取公里数。

## 一句话 → brief

| 用户说 | brief |
| --- | --- |
| 从 A 到 B | `from` / `to`，`pace: "normal"` |
| 慢讲 | `pace: "slow"` |
| 两分钟 | `"durationSec": 120` |
| 预览 | `pace: "fast"`, `"preview": true` |
| 卫星 / 楼块 / 街景感 | `skin`: `satellite` / `building3d` / `street` |
| 暗色片 / 配色跟主题 | `"theme": "dark"` 或 `"darkblue"`（也可用 `mapStyle`） |
| 必须上北下南 | `"headingMode": "north"`；默认 `auto`（全景北朝上，贴地才转向） |
| 步行 / 骑行 | `"travelMode": "walking"` / `"riding"` |
| 路况 | `"traffic": true` |
| 途经小吃点等 | `"stops": [{ "name": "…", "address": "…" }]` |
| 镜头最稳（推荐交付） | `"smooth": "cinematic"`（只提质量，不改时长；时长仍用 pace/durationSec） |
| 定幅清晰度 | 默认 1080p；路网发糊优先 `"recSupersample": 2`（内部 2× 再缩回）；或提高 `recWidth/Height` |

质量自检：`npm run check` 打印 style / smooth / clarity / self-check；`npm run doctor` 再扫凭证与作品管道。细节见 `references/map-live.md`「清晰度与平缓度」。
