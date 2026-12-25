# 代码娘基础骨架 v1.20.0

本版沿用原 V20 的动作和原画，是三种形态共用的动作基准。[版本表](versions.json)记录原编号与骨架版本的对应关系。`musume-base.bone2d` 和 `checks/character.json` 用 `rigVersion` 标识骨架版本，`project.version` 仍表示文件格式。

打开 `preview.html` 直接切换八个动作。用「头肩」「表情」「右手」镜头和 ¼× 速度观察动作。左右按角色自身区分。这里沿用背心、短裤的基础形象和原睡衣动作的测量值。桌宠手动选择或按 Agent 切换至「基础服装」时使用同一套播放器。

## 先看原片和骨架

打开 `review.html`。左侧逐格读取 `apps/pet/assets/homewear-original/musume.json` 的 `default` 睡衣图集，右侧播放基础骨架。两侧共用时间轴和固定镜头，原片依照各段的实际帧率换图，保留入场、持续和收势。按 1 至 8 选动作，方向键按 PNG 帧定位，空格播放或暂停。图下方给出当前图集、动作段和从零开始的段内帧号。原片单格 192 × 208，放大会比右侧模糊。对比时先看全身姿势，再看头肩和表情。

在 `preview.html` 的「头肩」镜头打开「显示骨架」。金色横线连接两侧眼眶中心，竖线沿头骨指向发顶。「正头基准」显示编辑时的零位，恢复播放后使用原片里的姿势。角度按画面顺时针为正。

| 姿势 | 时刻 | 头部倾角 |
| --- | ---: | ---: |
| 正头基准 | 绑定姿势 | 0° |
| 起始站姿 | 0 秒 | −8.1° |
| 思考中 | 2.30 秒 | −15.7° |
| 干活中 | 1.33 秒 | −8.0° |
| 这轮好了 | 1.44 秒 | −0.7° |

`head-space.mjs` 在绑定时把眼眶中点放在头骨轴上。`posture.mjs` 按原动画恢复起始倾角和相对转动。发顶和后颈共用头骨底部的位置，领口附近的网格逐步过渡到躯干。下巴、眼皮遮罩和两处托腮接触点跟随同一张脸。

`eyes.mjs` 保留双眼各自的轮廓、眨眼和高光，`acting.mjs` 用原片双眼的平均视线驱动两只眼球，避免视线向鼻梁聚拢。`expressions.mjs` 记录原动画中各状态的嘴宽、嘴角、位置和颜色深浅。「这轮好了」用原片的 61 个时刻校准闭嘴微笑、张嘴、合嘴和回正，口型、面颊、下颌和颈部各有自己的曲线。颈部上端随颅底运动，下端仍连接锁骨。

`hair-coverage.mjs` 在原画坐标中记录左右耳上方三处发缝的两侧轮廓。构建时只扣去发缝内部的白底，保留外侧独立发丝与发束高光。`node verify.mjs` 直接解码打包后的前发材质，核对缝内及发丝上的透明度。更换原画时需要重新标定这些位置。

`node capture.cjs face-balance` 另在完整画面里追踪画面左侧的发缝和相邻两束头发。`checks/face-balance.json` 记录各状态的缝内最大不透明度、发丝最小不透明度和颈部中心相对颅底的偏移。

## 切换

在动作室播放中直接点其他状态，或看 `review/handoffs.mp4` 的七组切换。

- 抬手途中改目标时，先根据手势留出 92 至 140 毫秒减速，匹配同一手型的退场轨迹。刚起步时从当前混合姿势回到站姿，距离入场末端不到 80 毫秒时顺势到位再收手。睡眠按眼皮开合程度匹配。
- 持续段切换时，原动作在过渡中继续播放，超出持续段末尾就回到持续段起点。新旧动作的混合权重在两端平缓变化。已经收势时收到连续请求，只更新最后的去向。提醒与完成保留整段。
- 打字保留 16 次交替敲击，按接点两侧的轨迹对齐移动速度。睡眠时垂手在自然转向处减速。干活收势保留双眼不同的开合，出错收势的半眨眼保留 5.242 秒的低点，原片最低点只占一帧，骨架加上进入和恢复共 149 毫秒。

## 手腕与掌根

`carpus.r` 和 `carpus.l` 的方向取前臂与手掌的中间角度。`wrist.mjs` 把接缝两侧的网格沿同一段弧线弯曲。手臂朝向镜头时由前臂中段承担大部分透视缩短，掌根保留宽度。两侧各有 23 个共用接缝位置，手型切换时继续沿用。

`reach.mjs` 中的 `guide` 围绕手上的动作支点计算肘部和腕部位置。托腮时锁定指尖和下巴的接触，肘部绕手腕调整。打字支点在食指和中指之间。举掌、挥手和抚胸时，肘部随掌心方向调整。自然垂手沿用 v0.19.0 的骨骼轨迹，只改变腕部网格。所有手型、手指曲线、动作时长、表情和收势时间表沿用 v0.19.0。

- `node verify.mjs` 在 `checks/validation.json` 的 `wristProfile` 下记录两只手的夹角、接缝方向、宽度、沿手臂的网格间距和折角。帧号从零开始。`node strain.mjs` 会对中途收手的每一帧重复这些检查。
- `node capture.cjs wrist-pixels` 在无窗口 Edge 中只渲染前臂和手，测量腕部透明度、轮廓宽度、尖角和相邻帧变化。结果在 `checks/wrist-pixels.json`。按 60 Hz 向上取整，共 2,537 个姿势，双手合计 5,074 个局部画面。
- 生成历史对照需要同级的 `base-v19/checks/character.json`。`node capture.cjs wrists --film` 输出 `review/wrists.png` 和 `review/wrists.mp4`。左列为 v1.20.0 全身，中列和右列按相同倍率跟随两版腕部。省略 `--film` 只出图。视频与八条单段使用相同的边界时刻，按每段最接近的整数帧数合计 2,536 帧。
- 两版都已运行 `node capture.cjs video` 后，运行 `node lab/compare-frames.mjs`。脚本逐帧解码，比较原画、关键帧时刻、表情、手型和手指轨迹，并以 120 Hz 检查腕部转速、指尖位置和托腮接触。

## 托腮

| 时间 | 观察位置 |
| --- | --- |
| 0.8 至 1.13 秒 | 右肩先带动上臂，肘部弯曲，拇指和食指展开，另外三指向掌心收起。 |
| 1.13 至 1.53 秒 | 指尖贴到下巴，肩膀稍稍落回。手掌的朝向和位置同时受两个接触点约束，肘部根据手腕的位置重新求解。 |
| 1.53 至 4.59 秒 | 视线随偏头向上，虹膜内的明暗边界分别变化，双眼仍保持同向。发尾有短暂的延迟。腕和肘随下巴移动，指尖相对脸的位置稳定。 |
| 4.59 至 5.65 秒 | 目光回落，眨眼后看回前方。两眼分别控制开合、内外眼角、睫毛和高光。 |
| 6.25 至 6.75 秒 | 进入收势，约 6.36 秒离开下巴，手掌逐步放松。持续循环时保留托腮姿势。 |

原图集最后一帧抬手、第一帧托腮和第一帧放手的头部倾角分别约为 −13.08°、−13.24° 和 −15.57°。为使托腮循环首尾相同，骨架在 1.25 秒和 6.25 秒使用同一个 −14.37° 姿势。抬手末段用 0.20 秒逐步接近这一姿势，托腮末段用 0.35 秒接近，眼神和眨眼沿用原来的时间点。

接触检查 `checks/body.json` 从导出的骨架读取指骨末端，把位置转换到随头部转动的坐标系。以各自的接触位置中位数为基准，按 120 Hz 在 1.25 至 6.25 秒取 601 个姿势。食指最大偏移从 v0.13.0 的 1.07 降到 0.05，拇指从 1.64 降到 0.12。同期手腕在画面内的最大移动量为 1.68。肩关节相对颈根先上提 2.63，再回落 2.28。以上单位是 330 × 752 底图像素，3.82 个单位约对应一个图集像素。

这组数字表示接触的稳定程度。v0.14.0 曾另用手指外轮廓 `checks/jaw-profile.json` 比较画面，弯曲三指在 15 条扫描线上的轮廓横向平均误差由 2.73 降至 1.53。原片食指更长，基础骨架仍保留手指的实际骨长。睡衣的宽袖会遮住肘部，基础形象用裸露的手臂表现同一动作，肘部外形和袖口有差别。

## 八态

全片 `motions.mp4` 的起点见下表。单段 `videos/*.mp4` 含精确的动作首尾和持续段首尾。全片和动作室按半开区间播放，接点的共同姿势只出现一次。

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

原图集中的出错保持段只有一张姿势。沿用上一版实验的 3.5 秒演示保持，在这段加轻呼吸。八段时长、顺序和全片 60 帧每秒的导出方式沿用 v0.14.0。逐段四舍五入后是 2,536 帧，共 42.27 秒。

## 复现和核验

从仓库根目录运行 `node art/code-musume/animation/skeletal-lab/build.mjs` 后，在 `artifacts/design/preprocessed/skeletal-lab/base-v20` 中执行下列指令。工程有 112 根骨骼、78 个图层和 2 组逆向运动学约束。可编辑工程为 `musume-base.bone2d`。重建会覆盖同名文件，手工修改的工程请另存。

```sh
node verify.mjs
node interruptions.mjs --holds
node lab/interruption-rates.mjs
node continuity.mjs
node anatomy.mjs
node strain.mjs
```

- `checks/validation.json` 覆盖 2,537 个姿势、三圈循环和 56 个有向切换。检查绑定姿势和每段首尾的眼眶、瞳孔、睫毛和嘴的位置，并逐帧测量双眼连线相对头骨的角度、眼眶中点和瞳孔网格中心的偏差。采样向上取整，视频帧数按最接近的整数计算。
- `checks/interruptions.json` 记录五种进入动作的 326 个中断时点与 7,982 帧收势，还检查出错时半眨眼的低点。统计急折时只看前后都超过每帧 0.65 像素的快速运动，实际转向时允许手在低速下折返。单位换算采用 144 × 156 的显示尺寸。
- `checks/hold-releases.json` 记录六个持续段逐帧切换时的眼皮和手臂。`checks/interrupt-rates.json` 比较 24、30、60、120 Hz 和不均匀帧间隔，并检查连续改目标。
- `checks/continuity.json` 在固定镜头中逐帧比较头部位置和倾角，记录开始托腮时的峰值角速度，并检查 133 次切换和 105 次快速改目标。`checks/anatomy.json` 以 120 Hz 核对手指结构。`checks/strain.json` 检查全片和抬手中断时的可见网格翻转。

下面的导出命令还需要项目内的 Playwright、本机 Edge、FFmpeg 和 FFprobe。浏览器无窗口运行，拦截外部请求。

```sh
node capture.cjs ui
node capture.cjs pair-ui
node capture.cjs png
node capture.cjs png-film
node capture.cjs face-balance
node capture.cjs review
node capture.cjs coverage
node capture.cjs video
node capture.cjs handoffs
node media.mjs motion
```

`checks/video-endpoints.json` 使用解码后的 RGB 核对单段首尾。另在同级 `audit-v20-loop` 运行 `node render.cjs check` 比较 1280 × 1600 和 144 × 156 的实际渲染。看 `pixels.json` 中的 `first`、`last`、`full` 和 `loop`。`exportEnd` 单独模拟半开区间的最后一帧。

`review/atlas-body.png`、`review/atlas-face.png` 和 `review/atlas-blink.png` 分别给出固定镜头的全身、表情和眨眼对照。`review/png-vs-rig.mp4` 同时展示两侧全身和同一帧的脸部放大图。导出时检查全部原图格都已显示，并用 FFprobe 解码核对帧数。

### 高清表情与接触检查

只有高清测量需要 `project-frames.cjs` 引用的本地原始预处理 PNG。以下命令在同一头部坐标系下测量 1,072 个原片时刻。眼口局部特写消除了头部整体移动和转动，检查真实倾角需回到固定镜头。

```sh
node lab/profile-source.mjs
node lab/eye-signals.mjs reference
node capture.cjs profile20
node lab/eye-signals.mjs 20
node lab/eye-audit.mjs
node lab/mouth-audit.mjs
node capture.cjs compare-head
```

`review/expressions.png` 并排显示十二个关键表情。`checks/eyelids.json` 比较上眼睑、瞳孔、高光、闭眼弧度与厚度。思考段另测两眼抬起的幅度、半程时刻和回落幅度，使用随头部转动的局部镜头。`checks/mouth.json` 比较嘴形稳定段的中位数，并逐个时刻检查点头时的嘴部轨迹和张嘴动作。两者测量实际画面，单位为底图像素。

若保留同级 `base-v13`，可依次运行 `node lab/landmarks.mjs 13`、`node lab/landmarks.mjs`、`node lab/reach-check.mjs` 和 `node lab/contact-mixer.mjs` 重测指尖接触。若本机另有 `base-v19` 实验预览与全片，可运行 `node capture.cjs compare-turns` 和 `node lab/compare-frames.mjs` 检查历史版本的切换和动作时长。正式图集对照页与八态对照视频可独立生成。

保留同级 `base-v18/preview.html` 和本地高清原片时，运行 `node capture.cjs portrait --film` 可另行输出 `review/portrait.mp4`。三栏共用镜头，对比打包前的睡衣 PNG、v0.18.0 与 v1.20.0，依次播放思考和完成两个完整动作。去掉 `--film` 可只导出 `checks/temple.png`、`corner.png`、`lift.png` 和 `nod.png`，分别观察发缝换底、外眼角、抬眼和点头。
