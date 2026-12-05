# map-live-wrap · 素片包装

把 `map-live` 录下的地图素片当作底轨，叠加片头/片尾、字幕、到站标记、旁白与配乐，导出终稿。旁白制作遵循主技能 `design-video.md` §5 / §7。

## 作品目录约定

```text
works/<日期>-<主题>/
  raw/map-live.mp4      # 素片（map-live 录制，无 HUD）
  audio/narration.mp3   # TTS 旁白母版
  audio/music.mp3       # 可选配乐
  map-live/             # 漫游工程
  map-live-wrap/        # 本包装工程
  out/<主题>.mp4        # 终稿
```

## 用法

```bash
cp -r <geo-viz>/templates/map-live-wrap <作品目录>/map-live-wrap
cd <作品目录>/map-live-wrap
cp wrap.example.json wrap.json
# 改 videoDurationSec、captions、markers；旁白/配乐路径
npm install
npm run check
npm run render
cp out/wrap.mp4 ../out/<主题>.mp4
```

`npm run prepare-public` 会把素片/音频拷进 `public/`（已 gitignore）。`videoDurationSec` 必须与素片真实时长一致（可用播放器或 `ffprobe` 读取后写入）。

## 中文字体

Linux/WSL 渲染前请安装 `fonts-noto-cjk`（或文泉驿），否则片头/字幕会变成方框。
