import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  },
});
if (!["plan", "changed", "full", "ci"].includes(action)) throw Error("Unknown check command");
if (args.suite !== undefined && (!args.suite || action !== "plan" || args.full))
  throw Error("Expected a nonempty suite for a manual plan");
const file = ".test-artifacts/test-plan.json";
const plan =
  action === "ci"
    ? JSON.parse(readFileSync(file, "utf8"))
    : planChanges({ ...args, full: args.full || action === "full", manual: args.suite });
const has = (name) => plan.checks.includes(name);
const chosen = action === "changed" ? plan.localSuites : plan.suites;
const deferred = plan.suites.filter((s) => !chosen.includes(s));
const allDocs = () =>
  execFileSync("git", ["ls-files", "-z", "*.md"], { encoding: "utf8" }).split("\0").filter(Boolean);
const tasks = plan.checks.filter((s) => s !== "installer");
if (action === "ci") {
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
  `检查范围 ${plan.mode}`,
  ...plan.reasons,
  `检查项 ${plan.checks.join(", ") || "无"}`,
  `桌面组 ${chosen.join(", ") || "无"}`,
  `跳过 ${plan.skipped.join(", ") || "无"}`,
  ...(plan.reviewSettings ? ["真实桌面截图待复核。发布前必须通过真实比对。"] : []),
  ...(deferred.length ? [`交给 GitHub 的桌面组 ${deferred.join(", ")}`] : []),
  ...(action === "changed" && has("installer") ? ["安装和卸载交给 GitHub 执行"] : []),
  ...(!plan.checks.length && !plan.suites.length ? ["没有发现改动，未执行测试"] : []),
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
    writeFileSync(
      ".test-artifacts/check-results.json",
      JSON.stringify({ tasks: taskLog, deferred }, null, 2),
    );
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `- ${name}  ${entry.passed ? "通过" : "失败"}  ${(entry.durationMs / 1000).toFixed(1)} 秒\n`,
      );
  }
}
if (has("docs"))
  step("文档", () =>
    checkDocs(
      plan.mode === "full" || plan.files.some((f) => f.endsWith(".md"))
        ? [...new Set([...allDocs(), ...plan.files])]
        : plan.files,
    ),
  );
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
if (action !== "ci" && chosen.length)
  step("桌面", () => pm(["test:ui", "--suite", chosen.join(",")]));
if (action === "full")
  step("真实安装与卸载", () => {
    const log = pm(["package:windows"], {}, true);
    const setup = log.match(/^SETUP=(.+)$/m)?.[1].trim();
    if (!setup) throw Error("Missing setup path");
    run("powershell", ["-NoProfile", "-File", "tools/test-installer.ps1", "-Setup", setup]);
    run(process.execPath, ["tools/check-packages.mjs", setup]);
  });
