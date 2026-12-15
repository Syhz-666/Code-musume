# 代码娘 · code-musume

Windows 桌面伴侣，接收 Claude Code 与本机 Codex 桌面应用的工作事件。同一角色可以随主导 agent 切换形态；轻量陪伴、默认静音、无遥测。

当前为 0.1.0 工程试用版。构建产物在 artifacts：Windows x64 安装包与便携 ZIP。Claude 正常流程已真实接入；Codex 桌面信任、真实双来源并发与完整日用仍待验收，详见 docs/验证记录-2026-10-14.md。

## 使用

启动代码娘，从托盘打开「设置与接入」。分别预览并写入 Claude / Codex 接线；在各自受信任项目中新开会话验证。Codex 定义需在 Codex 中审阅和信任，升级后重新检查；安装器不代替信任确认。

Codex 普通启动即可使用。hooks 提供工作状态和当前会话记录的位置。代码娘从校验过的本地记录中识别同步和异步问题卡。只要还有问题没答完，就显示「等你处理」，期间 Codex 可以继续执行命令。答完、轮次结束或中断后，桌宠恢复相应状态。此功能无需开启碎碎念，不调用模型。问题与答案不进入总结请求或诊断。

旧版桌面同步默认关闭，不再反复连接缺失的本地管道。普通权限 hook 无法确认命令是否需要人工批准，因此不会单独触发等待。仍提供协议 11 或 13 的旧版 Codex 如需同步人工审批和备用进度，可在启动代码娘的进程环境中设置 `CODE_MUSUME_LEGACY_CODEX_SYNC=1`。当前 Codex 没有该管道时，命令审批状态未知。

在设置的「诊断」页刷新事件记录，或运行 `pnpm diagnostics --dev`（开发版）、`pnpm diagnostics`（发布版）。`codexApprovalSync.enabled` 表示旧通道开关，`transport.connectAttempts` 表示连接尝试次数，`sessions` 中的 `questions.blocking` 和 `questions.asynchronous` 分别统计本地同步和异步待答卡片。没有可靠的会话路径或轮次身份时无法识别本地提问。

角色页可选择内置「代码娘 · 居家睡衣」、设置自动形态、导入角色文件夹或 Codex PNG/WebP 图集。兼容 1536×1872(v1) / 1536×2288(v2)；图片 ≤20MiB，导入结构验证不等于对美术语义的认可。

内置角色已接入待机循环，以及思考、工作的“进入—持续—退出”三段动画，其余五态保留单帧美术；开启“减少动画”时显示对应状态的代表帧。资源与映射见 [内置角色素材](apps/pet/assets/builtin/README.md)。三种 agent 形态暂时共用睡衣；原团子保留作加载失败时的回退。旧安装包不会自动更新，需重新构建后使用。

设置 →「角色与形态」提供可开关的 [手动状态预览](docs/手动状态预览-2026-10-26.md)：选择八态、返回最新真实状态；真实工作信息继续更新，重启后保留开关并回到真实状态。

2026-10-26 已改用原始绿幕图的确定性色键抠像，保留人物主体像素；本轮测试与修复记录见 [验证记录](docs/验证记录-2026-10-26.md)。

托盘提供显示、隐藏、穿透、设置和退出。全屏自动让位，位置按物理坐标与显示器保存；减少动画尊重系统偏好。首版 Codex 验收仅本机桌面任务，CLI/IDE/远程后置。

当前源码通过右键角色打开系统菜单，提供显示、隐藏、点击穿透、设置和退出；桌宠不再常驻显示退出与齿轮按钮。设置页右上角仍提供「退出代码娘」，关闭设置窗口仅关闭设置。旧安装包需重新构建才包含这些交互。

## 开发

需要 Windows 11、WebView2、Rust MSVC（本机 1.99）、Node 和 pnpm（packageManager 锁定）。

```powershell
pnpm install
cargo build -p code-musume-hook
pnpm --filter @code-musume/pet tauri dev
```

先构建 CLI，保证它与 pet.exe 相邻。dev 使用 runtime.dev.json，release 使用 runtime.json，接线模式对应构建。

```powershell
pnpm contracts:generate
pnpm typecheck
pnpm test
pnpm lint
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
pnpm build
pnpm package:windows
```

package:windows 先构建 CLI，再构建 Tauri/NSIS；另输出双可执行文件便携 ZIP。安装器构建受 NSIS 工具与网络可用性影响，验证记录标注实际结果。

## 验证与接线 CLI

```powershell
target/debug/code-musume-hook.exe emit-fixture --agent codex --event PreToolUse --runtime dev
target/debug/code-musume-hook.exe install --agent codex --scope project --cwd D:/sandbox --runtime dev
```

install/uninstall 默认只预览；真正写入需要 --confirm 和此前 --expected-digest。支持两家独立接线。hook 模式安静 exit 0；显示子命令可输出人读结果。测试目录可通过 --state-dir 隔离回执。

tools/smoke.ps1 验证真实 CLI→HTTP→native 通路，输入为合成样本；tools/measure-runtime.ps1 采集进程树资源；tools/test-installer.ps1 在隔离目录验证当前用户安装卸载。真实脱敏 Claude 记录在 fixtures/hooks/captured-claude-2.1.295.json。Codex 信任、窗口细项和一天使用按验证清单人工完成。

## 自动验收

2026-10-15 新增固定场景回放、实际桌面界面自动化与渲染回执，见 [测试与验收](docs/测试与验收-2026-10-15.md)。现有安装包来自 10-14，本轮修改需要重新构建。

- `pnpm test:replay`：22 个场景、116 个检查点，含真实 Codex 审批说明关联回归；失败报告在 .test-artifacts/replay/result.json。
- `pnpm test:tools`：采集脱敏、关联与转发失败检查。
- `pnpm test:ui`：独立构建并操作实际桌宠与设置；缺少已审阅截图基准会返回失败，不会自动接受截图。
- `pnpm verify:desktop`：现有检查、事件通路、生产依赖隔离与桌面界面验收。

## 结构与资料

- crates/contracts：共享 Rust 类型和 TS 生成。
- crates/core：唯一工作语义；纯函数与场景测试。
- hooks/cli：转发、截止、独立安装与回滚。
- apps/pet：Tauri 系统宿主与 TS 表现/设置。
- packages/protocol：生成的前端接口与修订过滤。

当前文档见 docs/README.md，接手入口 HANDOFF.md；2026-10-14 方案为现行，旧方案为历史。代码 MIT，导入素材保持原授权，原创正式素材另行确认。
