# 代码娘基础骨架实验

这是 PNG 序列迁移分支的基础角色工程。正式桌宠继续从原图集读取服装和动作。这里的 `base/` 是可编辑源文件，`base/art/` 保存原画，`base/source/` 保存动作采样。导出物统一放在工作区的 `artifacts/design/preprocessed/skeletal-lab/`。

## 本地重建

从仓库根目录运行下列命令。需要 Node.js 和 PATH 中的 FFmpeg。单独打开导出的 `preview.html` 即可离线播放。

```sh
node art/code-musume/animation/skeletal-lab/build.mjs
```

生成 `base-v20/musume-base.bone2d`、`base-v20/preview.html`、`base-v20/review.html` 和检查数据。加 `--verify` 使用独立的 `base-v20-verify` 目录，额外检查中途切换和不同帧率下的动作。重建会刷新输出目录的脚本和同名导出物，自行修改的编辑器工程请另存。

[动作说明和扩展测试](base/README.md)里的路径相对于导出目录。对照旧版本、重建审片视频、跟踪原片等扩展任务还需要历史实验或原始预处理帧和项目的 Playwright。仓库保留了重建骨架及独立预览所需的输入，未收录历史版本和中间帧缓存。

## V20 手腕与掌根

打开 `base-v20/preview.html`，选择「右手」或「左手」，用慢速查看抬手、持续和收手。左右按角色自身区分。两只手的掌根和前臂共用腕部控制骨。八个状态沿用原有手型、表情和动作时长。正式桌宠仍使用原图集。

在导出目录运行 `node capture.cjs wrist-pixels`，可以逐帧检查双手轮廓。若同级保留 V19 工程，`node capture.cjs wrists --film` 还会生成 `review/wrists.png` 和 `review/wrists.mp4`，并排显示修正前后的手腕和当前全身动作。

## 原片与骨架

先打开 `base-v20/review.html`，左侧直接读取正式桌宠的睡衣 PNG，右侧用同一时刻的基础骨架。对照页打包了两者，离线可用。方向键按原图集帧前后移动，数字键 1 至 8 选状态，空格播放。全身、头肩和表情镜头都固定在同一位置，可以观察头部倾角、视线和手势。生成原片对照无需旧版骨架。

打开 `preview.html`，选「头肩」→「显示骨架」→「正头基准」，可检查双眼连线水平的编辑姿势。点「定格姿势」或播放，恢复原片的实际倾角。原片起始时头部约为 −8.1°，点头微笑时接近水平。颈部连接头骨底部与锁骨，托腮的两个接触点随下巴转动。

「思考中」可定位到托腮、开始抬眼、目光停留和眨眼。「这轮好了」可对照闭嘴微笑、张嘴笑、合嘴和回正。前发间隙随前发网格移动，可在深色背景中检查白色发束内的透明区域。

## 衔接复查

在导出的 `base-v20` 中执行 `node interruptions.mjs --holds`，按每秒 60 帧在入场和持续动作中分别发出切换请求，检查指尖与眼皮。执行 `node capture.cjs video` 导出八段首尾相同的审片视频及全片。动作室 `preview.html` 只在接点显示一次共同姿势。

构建同时将五个 V14 检查脚本复制到与 `base-v20` 同级的 `audit-v20-loop`，只调整待测目录。在那里运行 `node dynamics.mjs`、`node runtime.mjs`、`node arbitrary.mjs` 和 `node render.cjs check`，可在同一尺寸和采样规则下重测 V20。

在 `base-v20` 执行 `node capture.cjs png` 导出同帧对照图，执行 `node capture.cjs png-film` 生成同步全片 `review/png-vs-rig.mp4`。高清眼口测量和历史版本比较见[复现方法](base/README.md)。

## V14 复查记录

[逐帧复查页](audit-v14-loop/review.html)记录原版的六段循环、八态换段和中途打断问题。完整构建也会把复查材料放入导出目录的 `audit-v14-loop`，若本地另有同级 `base-v14`，可在那里跳到原动作室。运行该目录的 `node dynamics.mjs`、`node runtime.mjs`、`node arbitrary.mjs` 可重测接点和切换，`node render.cjs check` 在无窗口 Edge 中核对像素。视频分析还需先在原动作目录执行 `node capture.cjs video`。

## 运行库

`build/helpers.mjs` 和 `build/player.js` 包含来自 [Bone 2D](https://github.com/iamgatz/Bone-2D/tree/5be9e6bab6c288893ba881ef8e574829a929df7f) 的引擎代码，附 [MIT 许可](build/LICENSE) 和 [声明](build/NOTICE)。网格工具包含 [delaunator 5.1.0](build/LICENSE.delaunator) 和 [robust-predicates 3.0.3](build/LICENSE.robust-predicates)。角色使用项目自己的原画。根目录的 Biome 配置跳过两个生成的引擎包，原始轨迹和历史测量 JSON 保留采集时的排版。
