import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  assertSet,
  coldCases,
  expected,
  parseCases,
  parseSuites,
  standard,
  verifyEvidence,
} from "./test-suites.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pnpm =
  process.env.npm_execpath ?? join(process.env.APPDATA ?? "", "npm/node_modules/pnpm/bin/pnpm.cjs");
function run(command, args, env = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status ?? result.signal})`);
}
const pm = (args, env) => run(process.execPath, [pnpm, ...args], env);
const action = process.argv[2];
try {
  if (action === "replay")
    run("cargo", [
      "test",
      "-p",
      "code-musume-core",
      "--test",
      "fixture_replay",
      "--",
      "--nocapture",
    ]);
  if (action === "verify") {
    pm(["verify"]);
    pm(["test:tools"]);
    pm(["build"], { VITE_E2E: "0" });
    const verificationTarget = join(root, "target/verification");
    run("cargo", ["build", "--workspace"], { CARGO_TARGET_DIR: verificationTarget });
    run("powershell", [
      "-NoProfile",
      "-File",
      "tools/smoke.ps1",
      "-BinDir",
      join(verificationTarget, "debug"),
    ]);
  }
  if (action === "verify" || action === "isolation") {
    for (const file of readdirSync(join(root, "apps/pet/dist/assets"))) {
      if (
        file.endsWith(".js") &&
        /wdioTauri|WDIO Tauri Plugin|e2e_advance_clock|e2e_set_clock_paused|e2e_banter_fixture|e2e_idle_dice|data-e2e-poster|code-musume:e2e-frame/.test(
          readFileSync(join(root, "apps/pet/dist/assets", file), "utf8"),
        )
      )
        throw new Error("Production frontend contains test bootstrap");
    }
    const tree = spawnSync("cargo", ["tree", "-p", "pet", "--edges", "normal"], {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
    });
    if (tree.status !== 0 || tree.stdout.includes("tauri-plugin-wdio"))
      throw new Error("Production build contains desktop-test plugins");
  }
  if (action === "ui" || action === "verify") {
    const { values: flags } = parseArgs({
      args: process.argv.slice(3).filter((v) => v !== "--"),
      options: {
        suite: { type: "string" },
        case: { type: "string" },
        "skip-build": { type: "boolean" },
        "system-reduced-motion": { type: "boolean" },
        "review-candidates": { type: "boolean" },
      },
    });
    if (flags["system-reduced-motion"] && flags.suite !== undefined)
      throw Error("Use --suite motion or --system-reduced-motion");
    const review = !!flags["review-candidates"];
    if (
      flags.case !== undefined &&
      (flags.suite !== undefined || flags["system-reduced-motion"] || review)
    )
      throw Error("--case cannot be combined with suite, system motion or baseline review");
    const only = flags.case === undefined ? "" : parseCases(flags.case).join(",");
    const groups = only
      ? [only.split("/")[0]]
      : parseSuites(
          flags.suite ??
            (flags["system-reduced-motion"] ? "motion" : [...standard, "restart"].join(",")),
        );
    const main = groups.filter((s) => standard.includes(s));
    const plan = expected(groups, only);
    if (review && !plan.screenshots.length) throw Error("No screenshots in selected suites");
    console.log("Desktop suites:", groups.join(", "), plan);
    if (process.platform !== "win32")
      throw new Error("Desktop UI acceptance requires Windows and WebView2");
    if (!existsSync(join(root, "tests/desktop/node_modules/@wdio/cli")))
      pm([
        "--dir",
        "tests/desktop",
        "install",
        "--frozen-lockfile",
        "--registry=https://registry.npmjs.org",
      ]);
    const runDir = resolve(
      process.env.CODE_MUSUME_UI_RUN_DIR ??
        join(root, ".test-artifacts", `ui-${new Date().toISOString().replaceAll(/[:.]/g, "-")}`),
    );
    if (existsSync(runDir) && readdirSync(runDir).length)
      throw Error("Choose a fresh, empty UI run directory");
    mkdirSync(runDir, { recursive: true });
    console.log("Evidence:", runDir);
    const env = {
      CODE_MUSUME_UI_REVIEW: review ? "1" : "0",
      CARGO_TARGET_DIR: join(root, "target/e2e"),
      VITE_E2E: "1",
    };
    const revision = spawnSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
    });
    const dirty = spawnSync("git", ["diff", "--quiet", "HEAD"], { cwd: root, windowsHide: true });
    env.CODE_MUSUME_SOURCE_REVISION =
      revision.status === 0 ? revision.stdout.trim() : "unavailable";
    env.CODE_MUSUME_SOURCE_DIRTY = String(dirty.status === 1);
    if (!flags["skip-build"]) {
      // e2e feature 放宽 hook 的投递预算上限；生产构建（package-windows.ps1）不传它。
      run("cargo", ["build", "-p", "code-musume-hook", "--features", "e2e"], env);
      pm(
        [
          "--filter",
          "@code-musume/pet",
          "tauri",
          "build",
          "--debug",
          "--no-bundle",
          "--features",
          "e2e",
          "--config",
          join(root, "apps/pet/src-tauri/tauri.e2e.conf.json"),
        ],
        env,
      );
    }
    const load = (dir, name) => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
    const report = {
      synthetic: true,
      groups,
      expected: plan,
      revision: env.CODE_MUSUME_SOURCE_REVISION,
      review,
      completed: [],
      ...(only ? { completedCases: [] } : {}),
      screenshots: Object.fromEntries(
        groups.map((group) => [
          group,
          expected([group], only).screenshots.map((name) => ({ name, status: "not-run" })),
        ]),
      ),
      visual: "not-run",
      manual: ["tray", "native-file-picker", "focus", "click-through"],
      realAgents: "not-exercised-by-this-suite",
    };
    function save() {
      writeFileSync(join(runDir, "acceptance.json"), JSON.stringify(report, null, 2));
    }
    save();
    function batch(selected, dir) {
      const started = Date.now();
      mkdirSync(join(dir, "config"), { recursive: true });
      // The settings suite starts with a genuinely empty profile. Apply its
      // normal screenshot preferences after checking the first-run welcome.
      if (!selected.includes("settings"))
        writeFileSync(
          join(dir, "config/config.json"),
          JSON.stringify({
            schemaVersion: 1,
            // Exercise a real legacy profile in the system-motion case.
            ...(selected.includes("motion") && { reducedMotion: true, renderer: "dom" }),
            fullscreenHide: false,
            autostart: false,
          }),
        );
      const batchEnv = {
        ...env,
        CODE_MUSUME_UI_SUITES: selected.join(","),
        CODE_MUSUME_UI_CASES: only,
        CODE_MUSUME_UI_RUN_DIR: dir,
        CODE_MUSUME_UI_SYSTEM_MOTION: selected.includes("motion") ? "reduce" : "no-preference",
      };
      let visuals = [];
      try {
        pm(["--dir", "tests/desktop", "test"], batchEnv);
      } finally {
        if (selected === main && existsSync(join(dir, "visual-results.json"))) {
          visuals = load(dir, "visual-results");
          for (const group of selected) {
            for (const entry of report.screenshots[group]) {
              const match = visuals.find((v) => v.name === entry.name);
              if (match) entry.status = match.status;
              const actual = `${entry.name}.png`;
              const diff = `${entry.name}.diff.png`;
              if (existsSync(join(dir, actual))) entry.actual = actual;
              if (existsSync(join(dir, diff))) entry.diff = diff;
            }
          }
          if (plan.screenshots.length) report.visual = "incomplete-or-failed";
          save();
        }
      }
      const cases = load(dir, "functional-results").cases;
      verifyEvidence(selected, cases, visuals, review, only);
      for (const group of selected) {
        for (const item of report.screenshots[group]) {
          assert(item.actual && (review || item.diff), `Missing image evidence: ${item.name}`);
        }
      }
      if (selected.includes("restart")) {
        run(process.execPath, ["tools/desktop-cold-start.mjs"], batchEnv);
        const cold = load(dir, "cold-start-results");
        assertSet(
          cold.map((c) => c.name),
          coldCases,
          "Missing restart scenario",
        );
        assert(cold.every((c) => c.passed));
        if (dir !== runDir)
          writeFileSync(join(runDir, "cold-start-results.json"), JSON.stringify(cold, null, 2));
      }
      if (selected.includes("motion")) {
        const motion = load(dir, "system-motion-results");
        assertSet(
          motion.map((c) => c.renderer),
          ["pixi", "dom"],
          "Missing renderer motion evidence",
        );
        assert(motion.every((c) => c.animationAdvanced && c.costumePlayed));
      }
      if (visuals.length) report.visual = review ? "pending-human-review" : "passed";
      if (only) report.completedCases.push(...plan.cases);
      else report.completed.push(...selected);
      console.log(only || selected.join(","), "passed in", Date.now() - started, "ms");
      save();
    }
    if (main.length) batch(main, runDir);
    for (const group of ["restart", "motion"])
      if (groups.includes(group)) {
        batch([group], groups.length === 1 ? runDir : join(runDir, group));
      }
    if (only) assertSet(report.completedCases, plan.cases, "Incomplete desktop cases");
    else assertSet(report.completed, groups, "Incomplete desktop run");
    if (review) throw Error(`Candidates await review: ${runDir}`);
  }
  if (!["replay", "ui", "verify", "isolation"].includes(action))
    throw new Error(
      "Usage: desktop.mjs replay|ui|verify|isolation [--suite settings,work,... | --case character/rig] [--skip-build] [--review-candidates] [--system-reduced-motion]",
    );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
