import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkDocs, checkRelease } from "./check-docs.mjs";
import { planChanges } from "./test-plan.mjs";

const action = process.argv[2];
const { values: args } = parseArgs({
  args: process.argv.slice(3).filter((v) => v !== "--"),
  options: {
    base: { type: "string" },
    head: { type: "string" },
    pr: { type: "boolean" },
    suite: { type: "string" },
    full: { type: "boolean" },
    json: { type: "boolean" },
    ci: { type: "boolean" },
    "no-ui": { type: "boolean" },
  },
});
if (!["plan", "changed", "full", "ci"].includes(action)) throw Error("Unknown check command");
if ((args.ci || args.full) && action !== "plan") throw Error("--ci and --full are plan flags");
const local = action === "changed" || (action === "plan" && !args.ci && !args.full && !args.suite);
if (args["no-ui"] && !local) throw Error("--no-ui is only available for local selection");
if (args.suite !== undefined && (!args.suite || action !== "plan" || args.full))
  throw Error("Expected a nonempty suite for a manual plan");
const file = ".test-artifacts/test-plan.json";
const plan =
  action === "ci"
    ? JSON.parse(readFileSync(file, "utf8"))
    : planChanges({
        ...args,
        full: args.full || action === "full",
        manual: args.suite,
        local,
        noUI: args["no-ui"],
      });
const has = (name) => plan.checks.includes(name);
const chosen = plan.suites;
const only = local ? plan.localCases : [];
const deferred = plan.deferred ?? [];
if (local) {
  assert(
    plan.local && chosen.length <= 1 && Boolean(chosen.length) === Boolean(only.length),
    "本地选测只能运行一个组中明确选中的用例",
  );
}
const tasks = plan.checks.filter((s) => s !== "installer");
if (action === "ci") {
  assert(!plan.local, "A local selection cannot be used as a CI plan");
  assert(tasks.length > 0, "Empty CI check list");
  if (plan.mode === "full") {
    const required = planChanges({ full: true });
    for (const check of required.checks) assert(has(check), `Missing full check: ${check}`);
    assert.deepEqual(plan.suites, required.suites);
  }
}
const rust = tasks.some((s) =>
  ["rust", "native", "hook", "replay", "core", "production", "smoke"].includes(s),
);
const details = [
  `检查范围 ${local ? "本地选测" : plan.mode}`,
  ...plan.reasons,
  `检查项 ${plan.checks.join(", ") || "无"}`,
  only.length ? `只运行桌面用例 ${only.join(", ")}` : `桌面组 ${chosen.join(", ") || "无"}`,
  ...(local && plan.pendingTargets.length
    ? [`暂缓开窗，按需选取 ${plan.pendingTargets.join(", ")}`]
    : []),
  `跳过 ${plan.skipped.filter((s) => !deferred.includes(s)).join(", ") || "无"}`,
  ...(plan.reviewSettings ? ["真实桌面截图待复核。发布前必须通过真实比对。"] : []),
  ...(deferred.length ? [`由 CI 验证完整范围 ${deferred.join(", ")}`] : []),
  ...(!plan.files.length && !plan.checks.length && !plan.suites.length
    ? ["没有发现改动，未执行测试"]
    : []),
];
if (action !== "ci") {
  mkdirSync(".test-artifacts", { recursive: true });
  writeFileSync(file, JSON.stringify(plan, null, 2));
}
if (args.json) console.log(JSON.stringify(plan));
else for (const line of details) console.log(`  ${line.replaceAll(/\p{Cc}/gu, " ")}`);
if (args.ci) {
  const output = {
    checks: tasks.length > 0,
    rust,
    ui: plan.suites.length > 0,
    suites: plan.suites.join(","),
    installer: has("installer"),
    mode: plan.mode,
    dependencies: tasks.some(
      (s) => !["docs", "release", "core", "hook", "replay", "native"].includes(s),
    ),
  };
  for (const [k, v] of Object.entries(output))
    appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  const summary = details.map((line) => line.replaceAll(/[<>~\r\n`]/g, " ")).join("\n");
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `## 本次测试范围\n\n~~~text\n${summary.slice(0, 45000)}\n~~~\n`,
  );
}
if (action === "plan") process.exit(0);

function run(exe, params, env = {}, capture = false) {
  const out = spawnSync(exe, params, {
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, ...env },
  });
  if (capture) process.stdout.write(out.stdout ?? "");
  if (out.error) throw out.error;
  if (out.status !== 0) throw Error(`${exe} ${params.join(" ")} failed (${out.status})`);
  return out.stdout;
}
const pm = (params, env, capture) =>
  run(process.execPath, [process.env.npm_execpath, ...params], env, capture);
const cargo = (...params) => run("cargo", params);
const taskLog = [];
function saveReport() {
  writeFileSync(
    ".test-artifacts/check-results.json",
    JSON.stringify(
      { tasks: taskLog, deferred, plannedCases: only, reviewFiles: plan.reviewFiles },
      null,
      2,
    ),
  );
}
// An empty or CI-only selection must never leave an old passing report behind.
saveReport();
function step(name, perform) {
  const start = Date.now();
  const entry = { name, passed: false };
  taskLog.push(entry);
  console.log(`\n→ ${name}`);
  try {
    perform();
    entry.passed = true;
  } finally {
    entry.durationMs = Date.now() - start;
    saveReport();
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `- ${name}  ${entry.passed ? "通过" : "失败"}  ${(entry.durationMs / 1000).toFixed(1)} 秒\n`,
      );
  }
}
if (has("docs")) step("文档", checkDocs);
if (has("release")) step("发布资料", () => checkRelease());
if (has("rust"))
  step("格式和协议", () => {
    cargo("fmt", "--all", "--check");
    const generated = ".test-artifacts/generated.ts";
    cargo(
      "run",
      "--locked",
      "-p",
      "code-musume-contracts",
      "--features",
      "bindings",
      "--bin",
      "export-bindings",
      "--",
      generated,
    );
    if (!readFileSync(generated).equals(readFileSync("packages/protocol/src/generated.ts")))
      throw Error("Protocol drift: run pnpm contracts:generate");
  });
if (has("frontend"))
  step("前端", () => {
    pm(["typecheck"]);
    pm(["test"]);
    pm(["lint"]);
  });
if (has("tools")) step("测试工具", () => pm(["test:tools"]));
if (has("selection"))
  step("选测规则", () => run(process.execPath, ["--test", "tools/test-plan.test.mjs"]));
if (has("syntax"))
  step("改动脚本语法", () => {
    for (const path of plan.syntaxFiles) {
      if (!existsSync(path)) continue;
      if (path.endsWith(".json")) JSON.parse(readFileSync(path, "utf8"));
      else run(process.execPath, ["--check", path]);
    }
  });
if (has("homewear"))
  step("睡衣骨架与衔接", () =>
    run(process.execPath, ["art/code-musume/animation/skeletal-lab/homewear/verify.mjs"]),
  );
if (has("build") && !has("production") && !has("smoke"))
  step("前端构建", () => pm(["build"], { VITE_E2E: "0" }));
if (has("settings-web")) step("无窗口设置页", () => pm(["test:settings"]));
if (has("rust"))
  step("Rust 全量（含固定回放）", () => {
    cargo("test", "--workspace", "--locked");
    cargo("clippy", "--workspace", "--all-targets", "--locked", "--", "-D", "warnings");
  });
else {
  const packages = [
    ["core", "code-musume-core"],
    ["native", "pet"],
    ["hook", "code-musume-hook"],
  ]
    .filter(([id]) => has(id))
    .flatMap(([, name]) => ["-p", name]);
  if (packages.length) step("Rust 相关模块", () => cargo("test", "--locked", ...packages));
  if (has("replay")) step("固定回放", () => pm(["test:replay"]));
}
if (has("smoke") || has("production"))
  step("生产构建与事件通路", () => {
    const target = action === "ci" ? "target" : "target/verification";
    pm(["build"], { VITE_E2E: "0" });
    run("cargo", ["build", "--workspace", "--locked"], { CARGO_TARGET_DIR: target });
    run(process.execPath, ["tools/desktop.mjs", "isolation"]);
    run("powershell", ["-NoProfile", "-File", "tools/smoke.ps1", "-BinDir", join(target, "debug")]);
    run("powershell", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `[Console]::InputEncoding=[Text.Encoding]::UTF8; & './tools/smoke.ps1' -BinDir '${target}/debug'`,
    ]);
  });
if (action !== "ci" && only.length)
  step(`桌面用例 ${only.join(", ")}`, () => pm(["test:ui", "--case", only.join(",")]));
else if (action === "full" && chosen.length)
  step("桌面", () => pm(["test:ui", "--suite", chosen.join(",")]));
if (local && plan.reviewFiles.length) {
  console.error("存在未分类的改动，需单独复核，未自动扩大为全量测试");
  process.exitCode = 1;
}
if (action === "full")
  step("真实安装与卸载", () => {
    const log = pm(["package:windows"], {}, true);
    const setup = log.match(/^SETUP=(.+)$/m)?.[1].trim();
    if (!setup) throw Error("Missing setup path");
    run("powershell", ["-NoProfile", "-File", "tools/test-installer.ps1", "-Setup", setup]);
    run(process.execPath, ["tools/check-packages.mjs", setup]);
  });
