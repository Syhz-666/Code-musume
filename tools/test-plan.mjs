import { execFileSync } from "node:child_process";
import { parseCases, parseSuites, suites } from "./test-suites.mjs";

const allChecks = [
  "docs",
  "release",
  "frontend",
  "settings-web",
  "tools",
  "rust",
  "smoke",
  "production",
  "installer",
];
// A full Rust workspace run includes the native, core, hook and replay tests.
const rust = ["core", "native", "hook", "replay"];
const rules = [
  [/^docs\/(releases\/.*\.md|使用说明-2026-10-14\.md)$/, "发布资料", "docs release"],
  [/\.md$/i, "文档", "docs"],
  [
    /^apps\/pet\/(test-settings|tests\/settings-bridge)\.mjs$/,
    "设置页浏览器用例",
    "frontend settings-web",
  ],
  [
    /^apps\/pet\/(src\/settings(-art\.tsx|-layout\.tsx|\.css)|assets\/branding\/(avatar|settings-desk)\.png|settings\.html)$/,
    "设置外观",
    "frontend settings-web",
    "",
    true,
  ],
  [
    /^apps\/pet\/src\/settings\.tsx$/,
    "设置交互",
    "frontend settings-web",
    "settings character window restart",
    true,
  ],
  [
    /^apps\/pet\/src\/settings-preferences\.tsx$/,
    "偏好交互",
    "frontend settings-web",
    "settings window restart motion",
    true,
  ],
  [/^apps\/pet\/src\/update-center\.tsx$/, "版本更新", "frontend settings-web", "settings", true],
  [/^apps\/pet\/src\/settings-guide\.css$/, "引导外观", "frontend settings-web", "", true],
  [/^apps\/pet\/src\/settings-guide\.tsx$/, "接线引导", "frontend settings-web", "settings", true],
  [/^apps\/pet\/src-tauri\/src\/onboarding(\.rs$|\/)/, "首次启动", "native", "settings"],
  [
    /^apps\/pet\/src-tauri\/(src\/(updates\/|maintenance\.rs$)|windows\/(package|update)\.ps1$)|^tools\/update\.test\.mjs$/,
    "更新与维护",
    "native tools installer",
    "settings",
  ],
  [/^apps\/pet\/src\/uninstall\.tsx$/, "卸载确认", "frontend settings-web tools", "settings", true],
  [
    /^apps\/pet\/src-tauri\/(src\/uninstall\.rs|windows\/(uninstall\.ps1|installer-hooks\.nsh))$|^tools\/(test-uninstall\.ps1|uninstall\.test\.mjs)$/,
    "彻底卸载",
    "native hook tools installer",
    "settings",
  ],
  [
    /^apps\/pet\/src\/banter-settings\.tsx$/,
    "碎碎念设置",
    "frontend settings-web",
    "settings banter restart",
    true,
  ],
  [
    /^apps\/pet\/src\/character-portrait\.tsx$/,
    "角色预览",
    "frontend settings-web",
    "settings character",
    true,
  ],
  [
    /^apps\/pet\/(assets\/builtin\/|src\/builtin-character(\.test)?\.ts$)/,
    "角色图集",
    "frontend settings-web",
    "animation character work",
    true,
  ],
  [
    /^apps\/pet\/(src\/(sprite-[\w-]+|waiting-presentation)(\.test)?\.ts|src\/pet\.css|index\.html)$/,
    "动画播放",
    "frontend tools",
    "work animation character motion",
    true,
  ],
  [
    /^apps\/pet\/src\/pet-view\.ts$/,
    "桌宠显示",
    "frontend tools",
    "work animation banter character window motion",
    true,
  ],
  [
    /^apps\/pet\/src\/bridge\.ts$/,
    "订阅与通信",
    "frontend settings-web",
    "settings work window restart banter",
    true,
  ],
  [
    /^apps\/pet\/src-tauri\/src\/(snapshot_subscriptions|platform|render_receipts)\.rs$/,
    "窗口与订阅",
    "native",
    "window restart motion",
  ],
  [
    /^apps\/pet\/src-tauri\/src\/(characters|animation_preview)\.rs$/,
    "角色与预览",
    "native",
    "animation character restart",
  ],
  [
    /^crates\/core\/src\/banter[./]|^apps\/pet\/src-tauri\/src\/banter_/,
    "碎碎念",
    "core native",
    "banter",
  ],
  [
    /^apps\/pet\/src-tauri\/src\/(codex_|claude_)|^fixtures\/codex-sync\//,
    "会话采集",
    "native replay",
    "work banter",
  ],
  [
    /^crates\/core\/(src\/(engine|adapter)\.rs$|tests\/)|^fixtures\/(hooks|scenarios)\//,
    "状态与事件",
    "core smoke",
    "work banter",
  ],
  [
    /^hooks\/cli\/(src\/(installer|main|lib)\.rs|tests\/installer\.rs)$/,
    "接线",
    "hook smoke installer",
  ],
  [/^hooks\/cli\/(src|tests)\//, "Hook CLI", "hook smoke"],
  [
    /^tools\/(package-windows|test-installer|test-upgrade)\.ps1$|^apps\/pet\/src-tauri\/(windows\/|tauri\.release\.conf\.json$|icons\/)/,
    "打包与安装",
    "installer",
  ],
  [/^tools\/smoke\.ps1$/, "事件通路", "smoke"],
  [
    /^tools\/(capture-live-hooks|diagnostic-report|animation-observation)(\.test)?\.mjs$/,
    "诊断工具",
    "tools",
  ],
  [/^tests\/desktop\/baselines\/settings-[\w-]+\.png$/, "设置基准", "frontend", "settings"],
  [/^tests\/desktop\/baselines\/(pixi-|dom-|both-)/, "状态基准", "frontend", "work"],
  [/^tests\/desktop\/baselines\/imported-character\.png$/, "导入基准", "frontend", "character"],
  [/^tools\/desktop-cold-start\.mjs$/, "重启检查", "tools", "restart"],
  ...suites.map((s) => [new RegExp(`^tests/desktop/specs/${s}\\.mjs$`), "桌面用例", "tools", s]),
];
// A shared entry point can require broad CI coverage without justifying a local
// workspace build, an installer check or a desktop run. Keep CI rules intact.
const codexMotion =
  /^art\/code-musume\/animation\/skeletal-lab\/codex\/(fitting|garment|performance|timeline)\.mjs$/;
const codexAssets =
  /^apps\/pet\/assets\/codex-original\/musume\.json$|^art\/code-musume\/animation\/skeletal-lab\/codex\/art\/(gown|armlets|limbs|sleeves|veils)\.png$/;
const claudeMotion =
  /^art\/code-musume\/animation\/skeletal-lab\/claude\/(garment|performance|timeline)\.mjs$/;
const claudeAssets =
  /^apps\/pet\/assets\/claude-original\/musume\.json$|^art\/code-musume\/animation\/skeletal-lab\/claude\/art\/(cape|sleeves|turnaround)\.png$/;
const localRules = [
  [claudeMotion, "Claude Code 礼裙与动作播放", "syntax frontend build", "animation"],
  [claudeAssets, "Claude Code 分层素材与动作时长", "frontend build", "animation"],
  [
    /^apps\/pet\/assets\/claude-original\/claude-[\w-]+\.webp$/,
    "原版 Claude Code 逐帧对照素材",
    "",
  ],
  [codexMotion, "Codex 礼服与动作播放", "syntax frontend build", "animation"],
  [codexAssets, "Codex 分层素材与动作时长", "frontend build", "animation"],
  [/^apps\/pet\/assets\/codex-original\/codex-[\w-]+\.(png|webp)$/, "原版 Codex 逐帧对照素材", ""],
  [/^tools\/build-(codex|claude)-atlas\.py$/, "离线图集重建，按需复核换装素材", ""],
  [
    /^apps\/pet\/assets\/homewear-original\/(musume\.json|[\w-]+\.png)$/,
    "旧睡衣对照素材",
    "homewear",
  ],
  [
    /^art\/code-musume\/animation\/skeletal-lab\/(homewear\/art\/(pink\.png|prompt\.txt)|base\/art\/torso\.png)$/,
    "睡衣分层原画与生成记录，需对照样片复核",
    "homewear",
  ],
  [
    /^art\/code-musume\/animation\/skeletal-lab\/(homewear\/(build|garment|verify)|base\/torso)\.mjs$/,
    "睡衣网格与共用骨架",
    "syntax homewear",
  ],
  [/^tests\/desktop\/specs\/[\w-]+\.mjs$/, "桌面测试脚本", "selection syntax"],
  [/^art\/code-musume\/animation\/skeletal-lab\/.*\.html$/, "离线预览，按需人工复核", ""],
  [
    /^tools\/(check|test-plan(\.test)?|test-suites|desktop)\.mjs$|^tests\/desktop\/wdio\.conf\.mjs$/,
    "选测与桌面调度",
    "selection syntax",
  ],
  [/^apps\/pet\/src-tauri\/src\/lib\.rs$/, "宿主入口", "native"],
  [/^apps\/pet\/vite\.config\.ts$/, "桌宠构建配置", "frontend build"],
  [/^apps\/pet\/src\/rig-(runtime\.ts|player\.d\.ts)$/, "骨骼播放器", "frontend", "character"],
  [
    /^art\/code-musume\/animation\/skeletal-lab\/(build\/player\.js|base\/(motion-player\.mjs|material\.js|versions\.json))$/,
    "桌宠骨架依赖",
    "frontend",
    "character",
  ],
  [
    /^art\/code-musume\/animation\/skeletal-lab\/.*\.(mjs|cjs|js|json)$/,
    "骨架制作脚本与数据",
    "syntax",
  ],
];

// Only a direct feature signal may open a local window. Shared views, test
// files and configuration contribute checks, never a union of desktop suites.
const windowTargets = [
  [
    /^apps\/pet\/src\/rig-runtime\.ts$|^apps\/pet\/assets\/builtin\/base(\.rig|-rig\.png)$|^art\/code-musume\/animation\/skeletal-lab\/(base\/(motion-player\.mjs|material\.js)|build\/player\.js)$/,
    "character/rig",
  ],
  [/^apps\/pet\/assets\/builtin\/(codex-.*\.(png|webp)|costume-change\.webp)$/, "animation/codex"],
  [codexMotion, "animation/codex"],
  [codexAssets, "animation/codex"],
  [claudeMotion, "animation/claude"],
  [claudeAssets, "animation/claude"],
  [/^apps\/pet\/assets\/builtin\/claude-.*\.(png|webp)$/, "animation/claude"],
  [/^apps\/pet\/assets\/builtin\/homewear-rig\.png$/, "animation/idle"],
  [/^apps\/pet\/src\/waiting-presentation\.ts$/, "animation/waiting"],
  [/^apps\/pet\/src\/(sprite-playback|sprite-transition)\.ts$/, "animation/interrupt"],
  [/^apps\/pet\/src\/settings-guide\.tsx$/, "settings/onboarding"],
  [/^apps\/pet\/src\/(settings-preferences|update-center|uninstall)\.tsx$/, "settings/navigation"],
  [/^apps\/pet\/src\/banter-settings\.tsx$/, "banter/summaries"],
];

function localWindows(files, blocked) {
  const targets = new Set();
  for (const file of files) {
    for (const [pattern, target] of windowTargets) {
      if (pattern.test(file)) targets.add(target);
    }
  }
  const candidates = [...targets];
  const groups = new Set(candidates.map((id) => id.split("/")[0]));
  const [group] = groups;
  if (blocked || groups.size !== 1)
    return { localSuites: [], localCases: [], pendingTargets: candidates };
  return {
    localSuites: parseSuites(group),
    localCases: parseCases(candidates.join(",")),
    pendingTargets: [],
  };
}

export function changedFiles({ base, head, pr = false, cwd = process.cwd() } = {}) {
  const git = (...args) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 16 * 1024 * 1024,
    })
      .split("\0")
      .filter(Boolean);
  const commit = (ref) =>
    git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`)[0].trim();
  const diff = (...args) => git("diff", "--no-renames", "--name-only", "-z", ...args, "--");
  const from = commit(base ?? "HEAD");
  if (head) {
    const to = commit(head);
    const start = pr ? git("merge-base", from, to)[0].trim() : from;
    return diff(start, to);
  }
  return [
    ...new Set([
      ...diff("--cached", from),
      ...diff(),
      ...git("ls-files", "--others", "--exclude-standard", "-z"),
    ]),
  ];
}
export function select(files, { full = false, manual, reason, local = false, noUI = false } = {}) {
  const focused = local && !full && !manual;
  const checks = new Set(),
    deferred = new Set(),
    desktop = new Set(),
    reviewFiles = [],
    syntaxFiles = [],
    reasons = [];
  if (reason) reasons.push(reason);
  if (manual) {
    for (const s of parseSuites(manual)) desktop.add(s);
    reasons.push("手动指定桌面组");
  }
  let review = false;
  for (const file of files) {
    if (
      file === "tests/desktop/baselines/review.json" &&
      files.some((path) => /^tests\/desktop\/baselines\/[^/]+\.png$/.test(path))
    ) {
      checks.add("tools");
      reasons.push("审图记录 → 校验全部图片哈希，并按改动的 PNG 选组");
      continue;
    }
    const match =
      (focused ? localRules.find(([pattern]) => pattern.test(file)) : undefined) ??
      rules.find(([pattern]) => pattern.test(file));
    if (!match) {
      if (focused) {
        reviewFiles.push(file);
        reasons.push(`${file} → 未分类，需判断验证范围`);
        continue;
      }
      full = true;
      reasons.push(`${file} → 公共文件或未分类，完整检查`);
      continue;
    }
    const [, label, tasks, groups = "", ui = false] = match;
    reasons.push(`${file} → ${label}`);
    for (const task of tasks.split(" ").filter(Boolean)) {
      if (focused && task === "installer") {
        deferred.add(task);
        continue;
      }
      if (focused && task === "tools" && ui) continue;
      if (task === "syntax") syntaxFiles.push(file);
      checks.add(task);
    }
    if (ui && tasks.includes("settings-web")) review = true;
    if (groups) for (const s of groups.split(" ")) desktop.add(s);
  }
  if (full) {
    for (const task of allChecks) checks.add(task);
    for (const s of suites) desktop.add(s);
  }
  if (checks.has("rust")) for (const item of rust) checks.delete(item);
  if (checks.has("core")) checks.delete("replay");
  if (checks.has("tools")) checks.delete("selection");
  const windows = localWindows(files, noUI || reviewFiles.length > 0);
  if (focused) for (const group of desktop) deferred.add(group);
  const ordered = suites.filter((s) => desktop.has(s));
  const active = focused ? windows.localSuites : ordered;
  return {
    schemaVersion: 1,
    mode: full ? "full" : manual ? "manual" : reviewFiles.length ? "review" : "changed",
    local: focused,
    files,
    reasons,
    checks: [...checks],
    suites: active,
    ...windows,
    reviewFiles,
    syntaxFiles,
    deferred: [...deferred],
    reviewSettings:
      review &&
      (focused
        ? !windows.localCases.includes("settings/navigation")
        : !active.includes("settings")),
    skipped: [
      ...allChecks.filter((c) => !checks.has(c)),
      ...suites.filter((s) => !active.includes(s)),
    ],
  };
}
export function planChanges(options = {}) {
  if (options.full || options.manual) return select([], options);
  let files;
  try {
    if (options.head && !options.base) throw new Error("missing comparison base");
    files = changedFiles(options);
  } catch {
    if (options.local) throw Error("无法确定比较基准，请检查 --base 和 --head，未运行测试");
    return select([], { full: true, reason: "无法确定比较基准，保守执行全套" });
  }
  if (!options.local && options.head && !files.length)
    return select([], { full: true, reason: "提交差异为空，保守执行全套" });
  return select(files, options);
}
