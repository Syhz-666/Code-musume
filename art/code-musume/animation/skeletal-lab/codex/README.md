# Codex 白紫礼服

桌宠内置的 `codex` 形态使用第二轮礼服和共用动作骨架 v1.20.0。运行时与试穿页共用分件装配、八态动作、时间映射和画面取景。构建时从[原版清单](../../../../../apps/pet/assets/codex-original/musume.json)提取各段的帧数和帧率。与[睡衣](../costume/README.md)、[Claude Code](../costume/claude/README.md)之间都使用双向骨架换装，五张八态原图集和一张睡衣换装图集只供离线对照。

更新礼服或动作后，在仓库根目录依次运行以下命令，刷新设置页及无 WebGL 2 时使用的八态静帧。第二条命令会写入 `apps/pet/assets/builtin/codex-rig.png`。

```sh
node art/code-musume/animation/skeletal-lab/codex/build.mjs --full
node art/code-musume/animation/skeletal-lab/codex/capture.mjs --full --stills
```

## 第二轮八态试穿

在仓库根目录执行第一条命令，打开 `artifacts/design/preprocessed/skeletal-lab/codex-round2/preview.html` 试穿。第二条命令用本地无窗口 Edge、Playwright 和 FFmpeg 导出逐帧对照，需预留数 GB 空间。

```sh
node art/code-musume/animation/skeletal-lab/codex/build.mjs --full
node art/code-musume/animation/skeletal-lab/codex/capture.mjs --full --film
```

这一版保留第一轮的思考、工作和等待，补齐另外五个动作。按 1–8 选状态，用「八态连播」连续看，或开启「分层试穿与切换」在动作中途换状态。普通对照的左侧是原版 Codex PNG，右侧由共用骨架、礼服分件和本轮的动作适配实时绘制。

| 动作 | 对照时留意 |
| --- | --- |
| 陪着你 | 两次呼吸中，肩膀抬起时手臂略微打开。第一次眨眼闭合，第二次只垂下部分眼皮。 |
| 有个提醒 | 画面左手抬起，按原片做四次小幅摆动。手腕已经换向时，袖尖仍沿原方向摆一小段。 |
| 这轮好了 | 点头后抬眼，笑容保留到收势。上身和胯部分担起伏，膝盖跟随新的高度，鞋底保持落地。 |
| 这轮遇到问题 | 笑意先收，随后手掌移向胸前，宽袖从腕带下方垂下。放手时褶线与内衬重新展开。 |
| 休息一会儿 | 眼皮逐渐落下，手臂贴近身侧。呼吸时袖摆跟随，醒来后回到共同站姿。 |

完整导出后打开同目录的 `review.html`。按空格播放或暂停，用方向键按 1/60 秒查看无损对照帧。两侧按播放时间对齐，左侧保留原片的帧率。切换时各自使用对应的播放器收势，允许两侧到达下一姿势的时点有小幅差异。

- 「本轮五态」打开 `remaining.mp4`，按顺序播放本轮新增的五个动作。「完整动作」提供站姿和八个完整动作。点时间标记可跳到眨眼、转腕、点头、收袖等时刻。
- 「中途切换」提供八段对照，包括挥手时连续改两次目标、笑容未结束时请求休息。原速 `compare.mp4` 和半速 `compare-half.mp4` 先播放八态，再播放这八段切换。
- 「连续三圈」与 `loops.mp4` 包含六个持续动作。提醒和完成各播一次，收势后才进入下一个动作。
- 只重看单段可运行 `node art/code-musume/animation/skeletal-lab/codex/capture.mjs --full --take error`，片名可换为 `error-loop` 或 `error-to-waiting` 等。单段导出仅更新该段视频和无损帧。需要刷新图板、合并视频和验收页时，再运行完整导出。

## 第一轮试穿

在仓库根目录执行下面的第一条命令，打开 `artifacts/design/preprocessed/skeletal-lab/codex-round1/preview.html`。页面内嵌全部素材，浏览器需支持 WebGL 2。第二条命令按需导出对照，使用本地无窗口 Edge、Playwright 和 FFmpeg，保留无损帧会占用数 GB 空间。

```sh
node art/code-musume/animation/skeletal-lab/codex/build.mjs --first
node art/code-musume/animation/skeletal-lab/codex/capture.mjs --first --film
```

- 本轮包括标准站姿、思考中、干活中和等你处理。站姿只看定格。按数字键 1–4 选动作，空格播放或暂停，用方向键按 1/60 秒前后查看。可切换半速、持续循环、衣袖特写、深色底和桌宠尺寸。
- 左侧默认显示原版 Codex PNG。右侧「本轮礼服 · 按原版校准」使用[试穿专用的动作适配](performance.mjs)，校准头部大小、举掌、打字和眨眼节奏。托腮直接复用居家睡衣的手指动作。每种试穿单独载入骨架副本，不改共用动作文件。
- 点「对照睡衣」可在左侧看居家睡衣的原动作，再点「手部特写」放大。睡衣按同一动作进度取样，右侧时间轴使用 Codex 原片秒数。切到「本轮礼服 · 共用动作」可单独比较换衣效果。另可查看基础服装和早期礼服。
- `thinking-grip.png` 对照两件服装的托腮手势，`wrist-detail.png` 对照原版 PNG 与本轮的腕带、袖口。
- [第一轮分件](fitting.mjs)复用原画，重新裁出裙衩、裙衬、拖尾和衣袖的正反面。短腕带贴着前臂，靠掌根的一侧跟随手掌转动。袖口前后两面共用两个端点，白色翻边在前，手臂穿过开口，紫色衬里在后。袖根跟随臂环，袖子中段、袖尖及裙摆使用少量随时间变化的偏移。收手和中断时跟随共用播放器的混合进度。原版图集只画在左侧。
- 「分层试穿与切换」可在动作中点选另一个动作。左边只画衣料和配件，右边显示试穿。切换过程可暂停并向前单步。点「返回动作对照」恢复时间轴。
- `capture.mjs --first` 导出站姿、局部和分层对照图。`--first --film` 另存原速 `compare.mp4`、半速 `compare-half.mp4`、各持续段三圈的 `loops.mp4` 和 `frames/` 中的逐帧对照。片中两次切换分别在托腮第 0.95 秒和举手第 2.25 秒请求工作。两侧共用同一时钟，左边由桌宠的原版序列播放器收手，右边由骨架播放器收手。
- 完整导出后，在同一目录打开 `review.html`。右侧可选片段或跳到具体动作，空格播放或暂停，左右键逐帧。暂停时页面从 `frames/` 读取对应的无损 PNG。帧号从 0 开始，循环片上方的时间对应原动作，进度条下方显示连播片内的时间。
- 如只复看一条，可用 `capture.mjs --first --take working`。其他片段用 `thinking`、`waiting-permission`，中途切换在后两者名称末尾加 `-to-work`，持续段加 `-loop`。单段导出不合并视频，不刷新验收页。导出图板和视频仅供逐帧目检。

## 上轮八态试穿稿

在仓库根目录运行 `node art/code-musume/animation/skeletal-lab/codex/build.mjs`，用支持 WebGL 2 的浏览器打开输出目录中的 `preview.html`。页面包含全部图集，可以离线打开。

- 默认左侧是原 Codex 序列，右侧是新版试穿。两侧都使用原片的秒数。[时间映射](timeline.mjs)从角色包读取每个片段的帧数和帧率，对齐进入、持续、收势和关键动作的时点。
- 用「八态连播」依次看完整动作，数字键 1–8 选状态，空格播放或暂停，方向键按 1/60 秒步进。「持续循环」单独重复持续段。提醒、完成各自播放整个动作。
- 在「分层试穿与切换」中，左边显示独立服装，右边显示完整角色。切换动作会使用共用播放器的收势逻辑。试着在托腮半途切换到工作，检查袖口有没有脱离手腕。过渡期间可向前单步。
- 「衣袖特写」便于看领口、鬓发、手指和袖口的前后关系。「深色底」便于找浅色轮廓残留。

## 上轮服装结构

使用内置 ImageGen 参考已确认的 Codex 正面基准和服装设定补画透明分件，见[提示词和参考路径](art/prompt.txt)。

| 原画 | 绑定方式 |
| --- | --- |
| [主裙和配饰](art/gown.png) | 主裙使用统一比例。立领、菱纹、双盘结腰链和裙边各自保持原画比例，素色布面承担呼吸时的微小位移差。裙衩有独立斜衬，鞋、腿饰和后摆分层。 |
| [四种袖形](art/sleeves.png) | 从左到右为垂手、托腮和收手至胸口、打字、抬手。弯肘角度、腕部方向和前臂投影长度控制各角度的切换。打字时前臂夹在垂布与上方的翻边之间。 |
| [腕饰](art/armlets.png)及[袖口](art/veils.png) | 复用腕饰、流苏与窄滚边。袖口随前臂转向，袖摆受肘腕牵引并延迟回落。缓存的摆动数据只有左右各两个偏移量。 |
| [肩臂和腿](art/limbs.png) | 肩线从领口连续过渡到臂环，移除叠在肩下的旧上臂图层。大腿、小腿、脚背连续取样同一幅原画，保留关节权重。鞋后跟沿鞋口曲线裁开，盘结只在前鞋面上。 |

[构建脚本](build.mjs)沿用睡衣的[独立躯干绑定](../base/torso.mjs)保留颈部。[服装脚本](garment.mjs)在试穿时隐藏上衣、短裤和脚趾层，调整肩臂、裙身和鞋的遮挡顺序。原片图集只用于左侧对照。

[动作适配](performance.mjs)在预览载入时对私有的骨架副本应用一次。提醒时只镜像手臂轨道，画面左手挥动两次。等待时画面右手在肩外举起。托腮、敲击、点头和闭眼复用已有的动作，按原片调整肩高、头部角度、眨眼与笑容停留。其他形态的动作文件保持不变。

## 逐帧对照原版 PNG

按 [AGENTS.md](../../../../../AGENTS.md) 的动画验收要求，先在 `preview.html` 正常播放，再暂停并用方向键逐帧看完受影响的动作。左侧看原版 PNG，右侧看相同时间、相同比例的试穿效果。循环接缝要跨过去看，切换动作时要看清收势和下一段起手。记录出现差异的动作、时间点和同帧画面，修改后重看。

例如检查「思考中」时，从抬手一直看到放手，对照指尖和下巴的接触、抬眼时机、肩膀与袖口的联动，留意中间帧有没有两套袖子重叠。切换到分层视图检查遮挡后，回到原片对照确认整体效果。

## 按需导出上轮对照素材

构建预览页后，可用本地 Playwright 和无窗口 Edge 导出图板，视频还需要 FFmpeg。图板只抽取部分时刻，供定位问题，不能代替逐帧目检。

```sh
node art/code-musume/animation/skeletal-lab/codex/capture.mjs --motion thinking
node art/code-musume/animation/skeletal-lab/codex/capture.mjs
node art/code-musume/animation/skeletal-lab/codex/capture.mjs --film --compare
```

- `--motion thinking` 输出全身和上身对照图 `paired-thinking.png`、`detail-thinking.png`。换成 `--motion all` 可导出八态图板。
- 不加参数时导出定姿、局部和分层图。用 `fit.png`、`arm-fit.png` 看肩臂和袖口，用 `slit.png`、`legs.png` 看裙衬与腿饰。`shoe-layers.png` 从左到右为后跟、脚背、前鞋面和合成效果。对照 `shoe-fit.png` 检查穿戴和遮挡。
- `--film --compare` 另存 60 fps 无声试穿视频 `codex.mp4`、同步左右对照 `compare.mp4` 和每个动作保留全部帧的半速视频 `<id>-half.mp4`。
