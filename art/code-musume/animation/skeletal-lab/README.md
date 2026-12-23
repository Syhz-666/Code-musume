# 代码娘基础骨架实验

这是 PNG 序列迁移分支的基础角色工程。正式桌宠继续从原图集读取服装和动作。这里的 `base/` 是可编辑源文件，`base/art/` 保存原画，`base/source/` 保存动作采样。导出物统一放在工作区的 `artifacts/design/preprocessed/skeletal-lab/`。

## 本地重建

从仓库根目录运行下列命令。需要 Node.js 和 PATH 中的 FFmpeg。单独打开导出的 `preview.html` 即可离线播放。

```sh
node art/code-musume/animation/skeletal-lab/build.mjs
```

生成 `base-v15/musume-base.bone2d`、`base-v15/preview.html` 和检查数据。加 `--verify` 使用独立的 `base-v15-verify` 目录，额外检查中途切换和不同帧率下的动作。重建会刷新输出目录的脚本和同名导出物，自行修改的编辑器工程请另存。

[动作说明和扩展测试](base/README.md)里的路径相对于导出目录。对照旧版本、重建审片视频、跟踪原片等扩展任务还需要历史实验或原始预处理帧和项目的 Playwright。仓库保留了重建骨架及独立预览所需的输入，未收录历史版本和中间帧缓存。

## V15 衔接复查

在导出的 `base-v15` 中执行 `node interruptions.mjs --holds`，按每秒 60 帧在入场和持续动作中分别发出切换请求，检查指尖与眼皮。执行 `node capture.cjs video` 导出八段首尾相同的审片视频及全片。动作室 `preview.html` 只在接点显示一次共同姿势。

构建同时将五个 V14 检查脚本复制到与 `base-v15` 同级的 `audit-v15-loop`，只调整待测目录。在那里运行 `node dynamics.mjs`、`node runtime.mjs`、`node arbitrary.mjs` 和 `node render.cjs check`，可在同一尺寸和采样规则下重测 V15。

如果还保留同级 `base-v14`，在 `base-v15` 运行 `node capture.cjs compare-turns` 后打开 `review.html`，用方向键逐帧看两版相同切换时点。历史输入可由提交 `cb476e7` 重建。详见[复现方法](base/README.md)。

## V14 复查记录

[逐帧复查页](audit-v14-loop/review.html)记录原版的六段循环、八态换段和中途打断问题。完整构建也会把复查材料放入导出目录的 `audit-v14-loop`，若本地另有同级 `base-v14`，可在那里跳到原动作室。运行该目录的 `node dynamics.mjs`、`node runtime.mjs`、`node arbitrary.mjs` 可重测接点和切换，`node render.cjs check` 在无窗口 Edge 中核对像素。视频分析还需先在原动作目录执行 `node capture.cjs video`。

## 运行库

`build/helpers.mjs` 和 `build/player.js` 包含来自 [Bone 2D](https://github.com/iamgatz/Bone-2D/tree/5be9e6bab6c288893ba881ef8e574829a929df7f) 的引擎代码，附 [MIT 许可](build/LICENSE) 和 [声明](build/NOTICE)。网格工具包含 [delaunator 5.1.0](build/LICENSE.delaunator) 和 [robust-predicates 3.0.3](build/LICENSE.robust-predicates)。角色使用项目自己的原画。根目录的 Biome 配置跳过两个生成的引擎包，原始轨迹和历史测量 JSON 保留采集时的排版。
