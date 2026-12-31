# 代码娘 · 居家睡衣与 Codex 双向换装

桌宠和独立预览共用这两段换装。桌宠按需读取动作代码，复用两套服装已加载的分件和绘制画布。[旧 WebP 和取帧信息](../../../../../apps/pet/assets/codex-original/)只供离线预览对照。预览输出放在 `artifacts/design/preprocessed/skeletal-lab/costume-homewear-codex/`，不会改写桌宠资源或设置。

## 打开预览

在仓库根目录安装好工作区依赖后运行以下命令。

```powershell
node art/code-musume/animation/skeletal-lab/costume/build.mjs
```

用支持 WebGL 2 的 Edge 或 Chrome 打开输出目录的 `preview.html`，无需启动开发服务器。左侧按原图集的 30 fps 取帧，右侧在同一时刻计算骨架和布料。两边的画幅和缩放保持一致。

- 空格播放或暂停。左右方向键按 1/60 秒步进，动作节点按钮可以定位到指定姿势。
- 播放中点击方向会保留最后一次选择，当前动作收完再处理。暂停时可以直接查看任一方向的起点。
- “新版光效”可以单独关闭，方便在深色或白色背景检查袖口、裙边和鞋面。“桌宠尺寸”按 144 × 156 CSS 像素显示。
- 查看回程交握的双手时，选择“Codex → 睡衣”和“衣袖与双手”。从“袖口”看到“松手”，可以看到袖子压住门襟、手指交叠再分开。

## 动作与合成

两段共用 v1.20.0 骨架，各自编排表情、手指、重心和衣料的运动。

| 方向 | 原版时长 | 动作 |
| --- | --- | --- |
| 睡衣 → Codex | 74/30 秒 | 侧倾摊掌，胸前亮起星光。垂袖展开，裙摆落下，收手站稳。 |
| Codex → 睡衣 | 76/30 秒 | 闭眼拢袖，双手在身前交叠。拖尾向内收，轻呼气后睁眼松手。 |

两段都保留原版的动作时长，把衣料变化分散到更长的时间里。换入礼服时，光带从领口向双袖和裙摆展开。换回睡衣时，领口和袖口先成形，光带再从鞋边向上收拢。因此同一时刻的服装进度会与左侧原版有意错开。

`performance.mjs` 在独立的骨架副本中加入两段单次动作。`wardrobe.mjs` 处理两套服装的图层顺序、穿戴和惯性。`stage.mjs` 在同一个姿势上渲染两套服装，用 `magic.mjs` 的局部遮罩交接。时长从[内置清单](../../../../../apps/pet/assets/builtin/musume.json)读取，起点和终点都占一个采样点。

桌宠沿用现有的中断规则。换装中撤回到出发形态时，从实际显示的进度退回。选择第三套服装时，先收完当前动作，再切到最新目标。正常换回睡衣会播放独立的拢袖动作。换装结束并画出目标状态后才确认显示。

## 同帧检查

需要本机 Edge 和工作区的 Playwright。加 `--film` 输出视频时还需要 PATH 中的 FFmpeg，或通过环境变量 `FFMPEG_PATH` 指定可执行文件。更改动作后先重新构建，再运行以下命令。

```powershell
node art/code-musume/animation/skeletal-lab/costume/review.mjs --film
node art/code-musume/animation/skeletal-lab/costume/review.mjs --unlit --film
```

`costume.mp4` 只显示新版，`compare.mp4` 并排播放原版和新版，`unlit.mp4` 关闭新版光效。视频在每段末尾保留 19/60 秒的站姿，便于观察两段衔接。逐帧图在 `review/` 下，`codex` 和 `default` 分别对应换入礼服和换回睡衣，带 `-unlit` 的目录用于检查关光效后的穿戴。包含终点姿势时，两段依次为第 0–148 帧和第 0–152 帧。
