# 代码娘 · code-musume

Windows 桌面伴侣，接收 Claude Code 与本机 Codex 桌面应用的工作事件。同一角色可以随主导 agent 切换形态；轻量陪伴、默认静音、无遥测。

**[下载 v0.3.0 预发布版](https://github.com/Syhz-666/Code-musume/releases/tag/v0.3.0)** · [本次更新](docs/releases/v0.3.0.md) · [功能介绍](#使用) · [使用说明](docs/使用说明-2026-10-14.md)

需要 Windows x64 和 WebView2。从 v0.2.2 起只发布安装包和 `checksums.json` 校验清单，旧版下载保留。安装包未签名，可用校验清单核对 SHA-256。

**首次使用**　代码娘会主动和你打招呼。右键角色，选择「设置与接入」，跟着[首次启动引导](docs/使用说明-2026-10-14.md#首次启动引导)连接常用助手。只想让她待在桌面上也可以跳过。

**从旧版升级**　v0.2.2 至 v0.2.4 安装版可在设置左下角点击「检查更新」。v0.2.0 和 v0.2.1 用户请先退出桌宠，再用同一个 Windows 用户运行 v0.3.0 安装包。默认沿用原目录，保留接线，无需先卸载。新版仅支持内置角色，外部角色与动画偏好的变化见[升级说明](docs/releases/v0.3.0.md#升级前请留意)。旧便携版用户请看[迁移说明](docs/使用说明-2026-10-14.md#升级与迁移)。

## 使用

右键角色或托盘图标，打开「设置与接入」→「工作联动」。默认查看「所有项目」，也可以选「指定项目」。选择 Claude Code 或 Codex 桌面，预览接线并确认写入。Codex 需在原应用内审阅和信任 hook 定义。接好后在受信任项目中新开会话即可，平时不用重复接线。

Codex 普通启动即可使用。hooks 提供工作状态和当前会话记录的位置。代码娘从校验过的本地记录中识别同步和异步问题卡。只要还有问题没答完，就显示「等你处理」，期间 Codex 可以继续执行命令。答完、轮次结束或中断后，桌宠恢复相应状态。此功能无需开启碎碎念，不调用模型。问题与答案不进入总结请求或诊断。

旧版桌面同步默认关闭，不再反复连接缺失的本地管道。普通权限 hook 无法确认命令是否需要人工批准，因此不会单独触发等待。仍提供协议 11 或 13 的旧版 Codex 如需同步人工审批和备用进度，可在启动代码娘的进程环境中设置 `CODE_MUSUME_LEGACY_CODEX_SYNC=1`。当前 Codex 没有该管道时，命令审批状态未知。

在设置的「诊断」页刷新事件记录，或运行 `pnpm diagnostics --dev`（开发版）、`pnpm diagnostics`（发布版）。`codexApprovalSync.enabled` 表示旧通道开关，`transport.connectAttempts` 表示连接尝试次数，`sessions` 中的 `questions.blocking` 和 `questions.asynchronous` 分别统计本地同步和异步待答卡片。没有可靠的会话路径或轮次身份时无法识别本地提问。

「角色与形态」提供代码娘的基础服装、居家睡衣、Claude 和 Codex 四种形态，共用八个骨架动作。可以锁定形态，也可以为每个助手指定服装。睡衣、Claude 和 Codex 两两之间保留六段换装动画。详见[内置角色素材](apps/pet/assets/builtin/README.md)。

升级时，曾使用外部角色的配置会恢复代码娘的自动切换，保留其他偏好和磁盘上的旧文件。程序只加载随应用打包的素材。

设置 →「角色与形态」提供可开关的 [手动状态预览](docs/手动状态预览-2026-10-26.md)：选择八态、返回最新真实状态；真实工作信息继续更新，重启后保留开关并回到真实状态。

工作碎碎念和空闲碎碎念可以独立开启，默认均关闭。两者共用你配置的 OpenAI 或 Anthropic 兼容服务。工作模式可发送选取的进度、最终回复、工作状态和昵称，用于生成进度、陪伴和完成小结。空闲闲聊只使用角色设定、昵称和近期闲聊。模型调用可能产生费用。

托盘提供显示、隐藏、穿透、设置和退出。全屏自动让位，位置按物理坐标与显示器保存。桌宠优先使用标准渲染，失败时自动切换到兼容模式。Windows 关闭动画效果后，角色动作和换装仍会播放。首版 Codex 验收仅本机桌面任务，CLI/IDE/远程后置。

右键角色，选择「设置与接入」。左侧可以切换工作联动、角色与形态、碎碎念、使用偏好和诊断。关闭设置窗口后桌宠会继续运行。要退出应用，请点击左下角的「退出代码娘」或使用托盘菜单。

从 v0.2.1 起，可在「使用偏好 → 卸载代码娘」二次确认后清理程序和当前用户的数据。范围与保留项见[移除说明](docs/使用说明-2026-10-14.md#移除)。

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

`pnpm package:windows` 先构建 CLI，再构建 Tauri/NSIS。发布目录包含 Windows x64 安装包和单项数组格式的 `checksums.json`。

## 验证与接线 CLI

```powershell
target/debug/code-musume-hook.exe emit-fixture --agent codex --event PreToolUse --runtime dev
target/debug/code-musume-hook.exe install --agent codex --scope project --cwd D:/sandbox --runtime dev
```

install/uninstall 默认只预览；真正写入需要 --confirm 和此前 --expected-digest。支持两家独立接线。hook 模式安静 exit 0；显示子命令可输出人读结果。测试目录可通过 --state-dir 隔离回执。

tools/smoke.ps1 验证真实 CLI→HTTP→native 通路，输入为合成样本；tools/measure-runtime.ps1 采集进程树资源；tools/test-installer.ps1 在隔离目录验证当前用户安装卸载。真实脱敏 Claude 记录在 fixtures/hooks/captured-claude-2.1.295.json。Codex 信任、窗口细项和一天使用按验证清单人工完成。

## 自动验收

先用 `pnpm test:plan` 查看范围，再用 `pnpm test:changed` 执行相关检查。纯设置页样式修改默认使用无窗口浏览器。详见[按改动测试](docs/按改动测试.md)和[测试与验收](docs/测试与验收-2026-10-15.md)。

- `pnpm test:replay` 回放工作事件和虚拟时间，失败报告在 .test-artifacts/replay/result.json。
- `pnpm test:tools`：采集脱敏、关联与转发失败检查。
- `pnpm test:ui` 在隔离的实际桌宠和设置窗口检查操作、布局和状态联动。截图仅供查看。
- `pnpm verify:desktop`：现有检查、事件通路、生产依赖隔离与桌面界面验收。

## 发布 Windows 版本

1. 同步更新 Tauri 配置、`pet` 和 `code-musume-hook` 的版本与 Cargo.lock，更新随包指南。在 `docs/releases/vX.Y.Z.md` 写好带版本号的发布说明。
2. 推送分支，给同一个提交打 `vX.Y.Z` 标签并推送。
3. 在 GitHub Actions 手动运行 `release`，输入标签，默认勾选预发布。流程对标签指向的提交强制执行完整验收，直接使用通过安装测试的产物。发布前再次核对标签和安装包的 SHA-256。

## 结构与资料

- crates/contracts：共享 Rust 类型和 TS 生成。
- crates/core：唯一工作语义；纯函数与场景测试。
- hooks/cli：转发、截止、独立安装与回滚。
- apps/pet：Tauri 系统宿主与 TS 表现/设置。
- packages/protocol：生成的前端接口与修订过滤。

当前文档见 docs/README.md，接手入口 HANDOFF.md；2026-10-14 方案为现行，旧方案为历史。代码 MIT，第三方素材保持原授权，原创正式素材另行确认。
