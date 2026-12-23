# 代码娘基础骨架 V14

打开八态动作室 `preview.html`　托腮半速对照 `review/thinking.mp4`　八态全身对照 `comparison.mp4`　眼神与闭眼图 `review/eyes.png`　切换与骨骼 `review/handoffs.mp4`　可编辑工程 `musume-base.bone2d`

这次继续用背心、短裤的基础形象复查动作。动作参考项目中已经采用的睡衣动画。保留 V13、正式桌宠及三套服装的序列帧。打开 preview.html 可以离线操作独立骨架，选中「思考中」后使用「头肩」「表情」「右手」和 ¼× 速度，拖动时间轴观察手指、下巴和肩膀。左右按角色自身区分。

## 托腮

半速片 `review/thinking.mp4` 左边是睡衣原动画，右边是 V14。两边固定在同一个镜头上，没有把头部固定在画面中央。片内显示动作原时间，以 30 帧每秒播放完整的 405 帧，播放时长 13.5 秒。下表时间也按动作原时间计。

| 时间 | 观察位置 |
| --- | --- |
| 0.8 至 1.13 秒 | 右肩先带动上臂，肘部弯曲，拇指和食指展开，另外三指向掌心收起。 |
| 1.13 至 1.53 秒 | 指尖贴到下巴，肩膀稍稍落回。手掌的朝向和位置同时受两个接触点约束，肘部根据手腕的位置重新求解。 |
| 1.53 至 4.59 秒 | 视线随偏头向上，发尾有短暂的延迟。腕和肘随下巴移动，指尖相对脸的位置稳定。 |
| 4.59 至 5.65 秒 | 目光回落，眨眼后看回前方。两眼分别控制开合、内外眼角、睫毛和高光。 |
| 6.25 至 6.75 秒 | 进入收势，约 6.36 秒离开下巴，手掌逐步放松。持续循环时保留托腮姿势。 |

接触检查 `checks/body.json` 从导出的骨架读取指骨末端，把位置转换到随头部转动的坐标系。以各自的接触位置中位数为基准，按 120 Hz 在 1.25 至 6.25 秒取 601 个姿势。食指最大偏移从 V13 的 1.07 降到 0.04，拇指从 1.64 降到 0.10。同期手腕在画面内的最大移动量为 1.76。肩关节相对颈根先上提 2.63，再回落 2.28。以上单位是 330 × 752 底图像素，3.82 个单位约对应一个图集像素。

这组数字表示接触的稳定程度。另用手指外轮廓 `checks/jaw-profile.json`比较画面，弯曲三指在 15 条扫描线上的轮廓横向平均误差由 2.73 降至 1.53。原片食指更长，基础骨架仍保留手指的实际骨长。睡衣的宽袖会遮住肘部，基础形象用裸露的手臂表现同一动作，肘部外形和袖口有差别。

## 八态

全身对照 `comparison.mp4` 从左到右是睡衣原动画、V13 和 V14。按原图集片段与播放时刻选择对应的预处理帧。下面是全片的起始秒数。另有单独播放 V14 `motions.mp4`、表情与手部同步演示 `inspection.mp4`、动作细节半速片 `review/slow.mp4`和桌宠尺寸对照 `desktop-size.png`。

| 全片起点 | 状态 | 对照时重点看 |
| ---: | --- | --- |
| 0.00 | 陪着你 `videos/idle.mp4` | 两次呼吸和眨眼，肩线、双手、发束与躯干一起起伏，闭眼时保留上弯的笑意。 |
| 10.13 | 思考中 `videos/thinking.mp4` | 手指和下巴接触、肩膀承重、视线上移及回正。 |
| 16.88 | 干活中 `videos/working.mp4` | 低头看向双手，双手按原片节奏交替，食指和中指敲击错开。 |
| 21.80 | 等你处理 `videos/waiting-permission.mp4` | 手经过胸前再转到掌心朝前，抬掌后眨眼，左右眼有开合时间差。 |
| 26.68 | 有个提醒 `videos/notification.mp4` | 保留两次挥手，检查掌心转向、腕部摆动和身体另一侧的手。 |
| 29.43 | 这轮好了 `videos/done.mp4` | 点头带动肩线和发尾，视线随点头调整，保留张嘴笑的停留。 |
| 31.98 | 这轮遇到问题 `videos/error.mp4` | 手靠近胸口，眼睛短暂收窄，嘴角下压，放手时恢复。 |
| 37.42 | 休息一会儿 `videos/sleeping.mp4` | 眼尾下落、闭眼后轻呼吸，醒来时眼皮逐渐抬起。 |

原图集中的出错保持段只有一张姿势。沿用上一版实验的 3.5 秒演示保持，在这段加轻呼吸。八段时长、顺序和全片 60 帧每秒的导出方式沿用 V13。逐段四舍五入后是 2,536 帧，共 42.27 秒。原动画按原始曝光时刻取样，右侧两栏使用骨架插值。

## 核验范围

- 五官变化 `facial-change.png`保留头部倾斜。眼神图 `review/eyes.png`消除各自的头部偏转，便于观察瞳孔和眼皮相对脸的运动。取样时间来自项目原图集，图像跟踪会受到压缩、刘海遮挡和画风差别影响。
- 眼部测量 `checks/eyelids.json`对照 1,072 个播放时刻的两只眼睛。上眼皮中央位置平均误差由 0.70 降至 0.34，能清晰识别的瞳孔暗部中心由 2.40 降至 0.87，闭眼曲线由 1.28 降至 0.69。单位均为底图像素。高光、瞳孔、闭眼轮廓分别只统计三栏都能识别的样本。眨眼开合和笑容的起止点另见时序检查 `checks/timing.json`。
- 骨骼和循环 `checks/validation.json`按各段向上取整检查 2,537 个姿势、持续段三圈和 56 种有向切换。连续性 `checks/continuity.json`检查 133 次状态变化、105 次快速改目标，以及脊柱、肩颈、膝踝和落脚位置。托腮中断 `checks/finger-interruptions.json`另查 33 次中断，包括连续循环三圈后再改目标。
- 手部结构 `checks/anatomy.json`按 120 Hz 采样 5,070 个全身姿势的 152,100 段指骨。手型衔接 `checks/angles.json`检查 206 次角度切换。网格检查 `checks/strain.json`扫描可见纹理对应的三角形。颈肩覆盖 `checks/neck-coverage.json`检查露底。
- 成片检查 `checks/export.json`核验交付文件和导出时间。托腮抽帧 `checks/encoded-thinking.png`、全片头肩抽帧 `checks/encoded-neck.png`和中途切换抽帧 `checks/handoffs.png`直接取自编码完成的视频。人工目视检查使用关键时刻和片段，数值检查覆盖完整采样范围。

## 复现

工程内含 102 根骨骼、76 个图层、2 组逆向运动学约束。预览页自带运行库和贴图，依赖浏览器 WebGL。编辑器中手工调整的工程建议另存，重建会覆盖导出文件。文件名指向构建或复查后生成的文件。完整包解压后保留同级 build 目录和随附许可。

在 base-v14 目录用 Node.js 和 FFmpeg 运行下列命令。编译读取 source 目录已保存的轨迹。

```sh
node rig.mjs
node package.mjs
node verify.mjs
node continuity.mjs
node anatomy.mjs
node strain.mjs
```

重新做原片对照需要项目内的原始图集、预处理帧、同级 base-v13、项目 Playwright 和本机 Edge。以下均在无窗口浏览器里离线运行，未连接生产桌宠。

1. 用 `node lab/reference.mjs`、`node lab/track-body.mjs`、`node lab/profile-source.mjs` 和 `node lab/key-points.mjs` 重新采样原动画，随后重建工程。
2. `node capture.cjs` 每次接一个模式。metrics 后运行 `node timing.mjs`。profile13、profile14、body13、body14 会生成用于分析的 RGB 缓存。用 `node lab/eye-signals.mjs` 分别传 reference、13 和 14，再运行 `node lab/eye-audit.mjs`。用 `node lab/landmarks.mjs` 分别传 13 和 14，然后运行 lab/reach-check.mjs、lab/contact-mixer.mjs 与 lab/contact-outline.mjs。
3. 其他检查模式包括 ui、coverage、seams、study、history、desktop-size、eye-sheet、posture、match、proof、review、blink、palm。视频模式包括 video、inspection、compare-motion、focus、handoffs。导出后依次运行 media.mjs、mouth-track.mjs、slow-review.mjs、check-film.mjs 和 lab/final-audit.mjs。
4. 临时 RGB 缓存不放进压缩包。正式应用和桌面截图基准保持原样。
