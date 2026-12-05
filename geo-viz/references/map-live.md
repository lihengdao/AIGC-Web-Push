# 地图直播渲

用**高德 Web 端**（锁定单源）按 brief 自动漫游，先产出素片，再用 Remotion 叠加旁白、字幕、标记与配乐。实现见 `templates/map-live/`、`templates/map-live-wrap/`。

## 与主技能的关系

`aigc-web-push` 本身通用：文章、贴图、产品动效、口播、自由视觉成片都不依赖本路径。  
**仅当主叙事需要真地图跟车 / 导航感 / 城区楼块**时启用本路径；旁白顺带提地名、概念示意、普通 KPI → 不启用地图直播渲。

## 为何只定高德（不通用多厂商）

为降低配置与踩坑面，直播渲**只接高德 JS API 2.0**。四家 Key 实测对比（同账号下复测）：

| 能力 | 高德 | 百度 | 腾讯 | 天地图 |
| --- | --- | --- | --- | --- |
| 浏览器底图 | ✓ | ✓ | ✓ | ✓ |
| 驾车/路径（服务端） | ✓ 最稳 | ✓（服务端 AK） | 常撞日配额 | 非强项 |
| 卫星 | ✓ | ✓ | ✓ | ✓ 影像瓦片 |
| 楼块 2.5D / 俯仰跟车 | ✓ 最稳 | 一般 | 一般 | ✗ 无此楼块漫游 |
| **真 360° 全景街景** | ✗ API 无 | △ 产品有，须**单独开通全景权限**；未开通会弹「申请全景地图服务使用权限」 | △ `getPano` 能吸附 svid，但 V2 街景查看器常空白，不适合素片 | ✗ 无街景 API |

结论：跟车导航素片 → **高德**；真全景 → 仅百度在文档上最完整，但通常要**单独开通全景高级服务**；腾讯街景接口半通、画面不可靠。暂不把多厂商/全景并进默认流水线，避免用户踩开通与配额坑。

## 选用

| | 本地精渲 | 地图直播渲 |
| --- | --- | --- |
| 画面 | 自绘地图与数据镜头 | 高德在线地图漫游 |
| 特点 | 免 Key、多镜配方、终稿可控 | 真路网与跟车感、出片快；城区可带楼块 |
| Key | 通常不需要 | Web 端 Key + 安全密钥 |

适合直播渲：真地图跟车或导航感、要较快出画面、需要城区楼块。  
适合精渲：免 Key、多数据图层、复杂分镜一次渲成。  
非地理主叙事：不用本路径。

## 画面与底图

| `shots[].mode` | 含义 |
| --- | --- |
| `overview` | 平面全景 |
| `approach` | 推进 |
| `street3d` | 贴地跟车（街景感主段） |
| `wide` | 拉开 |

| `shots[].skin` | 含义 |
| --- | --- |
| `plane` | 矢量路网平面 |
| `satellite` | 卫星 + 路网（俯视） |
| `satellite3d` | 卫星 + 俯仰 |
| `building3d` | 路网 + 楼块 2.5D |
| `street` | **街景感 2.5D**（更近更高俯仰 + Buildings 楼块层） |

默认：`plane → satellite → street → satellite3d`。播放器对 pitch/zoom/朝向做阻尼平滑，镜间交界混合，避免硬切。页面可手动切底图；`?clean=1` 隐藏控件。

## 清晰度与平缓度（参数 → 效果 → 自检）

### 参数怎么传

| brief 字段 | 作用 | 进 runtime |
| --- | --- | --- |
| `theme` / `mapStyle` | 矢量底图配色（跟片主题） | `theme`, `mapStyle` |
| `shots[].skin` | 平面/卫星/楼块/街景感切换 | `shots` |
| `travelMode` / `traffic` / `stops` | 出行、路况、途经标注 | 同名 |
| `headingMode` | 北朝上 / 跟车 | `headingMode` |
| `smooth` | 镜头平缓：交付默认 `cinematic`；另有 `soft` / `normal` / `crisp` | `smooth.{edge,λ…}` |
| `recWidth` / `recHeight` | 定幅录制像素（默认 1920×1080） | `clarity.*` |
| `pace` / `durationSec` | 节奏与时长（影响每段秒数） | `durationSec` |

`npm run check` / `prepare` 会打印 **quality** 报告：风格链路、smooth 阻尼、推荐打开 URL、分镜秒数、自检清单。

### 清晰度怎么衡量

| 项 | 合格标准 |
| --- | --- |
| 打开方式 | `?clean=1&rec=1`（或 `rec=宽x高`），定幅采集，勿录小窗再放大 |
| 分辨率 | 素片 ≥ wrap 的 width×height（默认 1080p）；**画质发糊常不是 1080 不够，而是画布被 CSS 压小**（已用 transform 预览、内部真像素） |
| 超采样 | 可选 `"recSupersample": 2` 或 `&ss=2`（内部 2×）。**默认不要开**：4K 画布易黑屏/超 GPU 限额；先保证 1080 真像素定幅清晰 |
| 码率 | 1080p 建议 ≥ 12 Mbps |
| 底图 | 卫星本身偏柔；矢量平面/楼块路网通常更锐 |
| WebGL | Windows GPU Chrome；云 CPU 常无楼块（非 Key 问题） |
| 机器检查 | `prepare-public` 对偏小素片告警；`check` 对过小 `recWidth/Height` 报错 |

### 平缓度怎么衡量

| 项 | 合格标准 |
| --- | --- |
| 镜间 | pitch/zoom/朝向有阻尼；交界 `edge` 混合，无硬切闪一下 |
| 皮肤切换 | 切卫星/楼块时不闪黑、不跳俯仰（可点按钮预览） |
| 单段时长 | 每镜 ≥ 3s（check **报错**）；`cinematic` 建议单镜 ≥ 6s、稳定段够长（check **警告**，AI 须处理） |
| `smooth=cinematic` | **顶档/交付默认**：极致稳（路径光滑、延后切皮肤、过整数缩放减速等）；**不强制加长时长**——时长仍由 `pace`/`durationSec` 按需求定；最吃 CPU/GPU |
| `smooth=soft` | 讲解、长镜更稳 |
| `smooth=crisp` | 预览快切；与 `pace:fast` 叠用易抖（check 警告） |
| 实现要点 | 自管阻尼 + 立即设值；过整数 zoom 级减速；关掉滚轮/拖拽避免抢镜 |
| 目视 | 重播全段：跟车不抖、北朝上段不乱转 |

### 自检步骤（每次出素片）

1. `npm run check`（看 quality 段无 failed）→ 可选 `npm run doctor`（凭证/runtime/raw/wrap 管道）  
2. 打开 check 打印的 `clarity open http://127.0.0.1:8765/?…`  
3. 逐一点 平面 / 卫星 / 卫星3D / 楼块2.5D / 街景感 / 路况；确认指北针（红 N）  
4. 重播全段看平缓与朝向  
5. 按定幅录屏 → wrap `check`（ffprobe 分辨率/时长）→ 成片

## 流程

```text
map-live（?clean=1&rec=1）→ raw/map-live.mp4
TTS / 配乐（design-video §5 / §7）→ audio/
map-live-wrap → out/<主题>.mp4
```

素片阶段不配音；旁白与字幕在 wrap 完成。

## 配色、朝向与出行

| 字段 | 含义 |
| --- | --- |
| `theme` | 底图配色主题，尽量与成片主题一致：`normal` / `fresh` / `whitesmoke` / `grey` / `dark` / `darkblue` / `blue` / `macaron` / `wine` |
| `mapStyle` | 直接写高德样式 URL（优先于 `theme`），如 `amap://styles/darkblue` |
| `headingMode` | 地图朝向：`north` 始终上北下南左西右东；`follow` 全程跟车转向；`auto`（默认）全景/拉开北朝上，仅 `street3d` 贴地段跟车 |
| `travelMode` | 路径：`driving`（默认）/ `walking` / `riding` |
| `traffic` | `true` 时叠加实时路况层 |
| `stops` | 途经标注：`[{ "name": "小吃店", "address": "…" }]` 或带 `lngLat` |

说明：卫星底图不受 `theme` 矢量配色影响；矢量平面 / 楼块段会跟主题色。讲解、区位类片子优先 `headingMode: "north"`，避免观众迷失方位。

## 高德 JS API 接驳对照（不是全部都接）

直播渲只接**素片画面需要**的能力；交互控件、大数据图层、公交检索等不接，避免拖慢录屏与配额。

| 类别 | 已接 | 说明 |
| --- | --- | --- |
| Map 3D / pitch / rotation | ✓ | 跟车镜头 |
| mapStyle 主题色 | ✓ | `theme` / `mapStyle` |
| TileLayer 矢量 | ✓ | `plane` |
| Satellite + RoadNet | ✓ | `satellite` / `satellite3d` |
| Buildings 楼块 | ✓ | `building3d` / `street` |
| Traffic 路况 | ✓ | `traffic: true` 或页面「路况」 |
| Polyline + Marker | ✓ | 路线、起终点、跟车点、`stops` |
| Driving / Walking / Riding | ✓ | `travelMode` |
| Web 服务地理编码 + 路径预取 | ✓ | prepare（Web 服务 Key；驾车 `stops`→waypoints） |
| 指北针 HUD | ✓ | 预览用；`?clean=1` 隐藏 |
| 纯净录屏出口 | ✓ | clean 时浮层「显示控件」，避免控件全藏无法退出 |
| 手动锁皮肤相机 | ✓ | 点皮肤后俯仰/缩放跟皮肤，不被漫游 tick 压回平面 |
| PlaceSearch / Autocomplete | ✗ 不接 | 交互选点；素片用 brief 写死地址 |
| Geocoder（浏览器） | ✗ 不接 | 已用 Web 服务预取 |
| Transfer / Truck / 公交站线 | ✗ 不接 | 叙事少见；要做则走精渲或另开 brief |
| DistrictLayer / 行政区面 | ✗ 不接 | 精渲更合适 |
| IndoorMap 室内 | ✗ 不接 | 场景窄 |
| Heatmap / MassMarks / Cluster | ✗ 不接 | 数据可视化 → 本地精渲 |
| HawkEye / ToolBar / Scale / MapType | ✗ 不接 | 录屏杂质；`?clean=1` 也不要 |
| InfoWindow / 右键菜单 | ✗ 不接 | 交互 |
| Weather | ✗ 不接 | 可旁白说，不必上图 |
| 全景 StreetView | ✗ 无此 API | 见上文厂商对比 |
| MoveAlong 轨迹动画 | 可选未接 | 现用 rAF 跟车已够稳 |

原则：**能写进 brief、自动漫游、干净素片的才接**；点选、搜索框、控件条一律不接。

## 凭证

作品目录 `credentials.json`（gitignore）：`amapWebKey`、`amapSecurityJsCode`；可选 `amapWebServiceKey` 供预取里程与驾车途经点。仓库只留 example。

## 节奏

| `pace` | 秒/公里 | 用途 |
| --- | --- | --- |
| `slow` | 25 | 讲解 |
| `normal` | 12 | 默认 |
| `fast` | 5 | 预览（须 `preview: true`） |

`durationSec >= max(60, round(km × 秒/公里))`；超过 `km × 40` 警告；单段 `shots` ≥ 3 秒。

## 包装

`wrap.json`：`video`、`videoDurationSec`、旁白/配乐路径、`captions`、`markers`、可选片头片尾。  
`npm run check` → `npm run render` → 拷贝到 `out/<主题>.mp4`。字幕与标记相对素片时间轴。

## 验收

`map-live` 与 `map-live-wrap` 的 `npm run check` 通过；素片无 HUD、定幅清晰；终稿旁白/字幕/配乐符合 `design-video` 与 `checklist.md`「地图直播渲」。
