# 居家睡衣首轮试穿

只在离线动作室制作「陪着你」「思考中」「干活中」。桌宠、内置角色清单和原有八态均保持原样。

## 本地预览

在仓库根目录执行下列命令。预览构建只需 Node.js 及仓库内已有的角色资源。

```sh
node art/code-musume/animation/skeletal-lab/homewear/build.mjs
```

打开 `artifacts/design/preprocessed/skeletal-lab/homewear-v1/preview.html`。左边是按各段实际帧率取样的睡衣原片，右边为实时骨架。默认暂停在共同起始姿势。空格播放或暂停，数字键 1–3 选择动作，方向键步进 1/60 秒。点击「衣袖特写」可核对肩袖和腕部。「持续循环」只重复入场之后的持续段。

点击「试穿与连续切换」后，左边只显示服装，右边显示完整人物。两侧读取同一姿势。此时切换动作会走共用播放器的减速、收势和进入逻辑。可以在抬手时按 3，观察托腮途中改为打字的过程。「返回原片对照」恢复整段时间轴。对照模式切换动作时直接定位到开头。

## 服装绑定

- `art/pink.png` 由内置 image_gen 参考已确认的睡衣待机图补画。原始提示词见 [art/prompt.txt](art/prompt.txt)。图中有前襟、长裤以及自然垂下、轻度屈肘、深度屈肘和向前伸出的四种衣袖。双袖分别采样，左右按角色自身区分。
- `garment.mjs` 在内存中给 `base.rig` 添加衣物网格。上衣随锁骨、胸、腰和髋关节变化，裤腿随膝盖和脚踝变化。领口保留共用人物原有的颈部和内搭。衣袖按弯肘角及前臂透视在同一网格上混合，袖口外沿和内衬分别位于手的前后。衣物不修改骨骼、手型、表情或动作时序。
- 原始睡衣 PNG 只供左侧对照。本轮读取现有 `default` 形态。未来正式替换睡衣前，需把原始图集和对应的取帧清单移交独立的离线对照工具，避免正式版继续打包旧八态。

## 复核

先按项目规则运行 `pnpm test:plan` 和 `pnpm test:changed`。以下为首轮专项检查。审片导出依赖项目安装的 Playwright、无窗口 Edge、FFmpeg 和 FFprobe，不启动桌宠。

```sh
node art/code-musume/animation/skeletal-lab/homewear/verify.mjs
node art/code-musume/animation/skeletal-lab/homewear/capture.mjs --film
```

输出位于预览同目录。省略 `--film` 只导出图片并检查交互切换。

| 文件 | 用途 |
| --- | --- |
| `homewear.mp4` | 60 fps 同步全片，左边是原图集，右边是实时渲染 |
| `poses.png`、`compare.png` | 代表姿势、与原片的全身对照 |
| `angles.png`、`lifts.png` | 服装独立视图、抬手和放手过程 |
| `close.png`、`detail.png` | 领口、袖口和肘弯放大检查 |
| `geometry.json` | 骨骼和原始动作一致性、循环三圈、六组中途切换 |
| `film.json` | 实际编码帧数、原片取样覆盖、渲染接点像素差和衣物在各关节中心的最低不透明度 |

接点检查在编码前比较完整姿势。播放时相同的首尾姿势只占一次，持续段按原时长循环。关节中心覆盖只能检查采样点，袖口边缘、衣纹和遮挡顺序需要结合放大图与视频复核。
