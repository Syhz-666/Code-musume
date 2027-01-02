import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkDocs } from "./check-docs.mjs";
import { changedFiles, planChanges, select } from "./test-plan.mjs";
import {
  casePattern,
  expected,
  parseCases,
  parseSuites,
  suites,
  verifyEvidence,
} from "./test-suites.mjs";

test("docs and appearance don't pull in Rust or a real window", () => {
  assert.deepEqual(select(["README.md"]).checks, ["docs"]);
  const p = select(["apps/pet/src/settings.css", "apps/pet/assets/branding/avatar.png"]);
  assert.deepEqual(p.checks, ["frontend", "settings-web"]);
  assert.deepEqual(p.suites, []);
  const tooling = select(["apps/pet/tests/settings-bridge.mjs"]);
  assert.deepEqual(tooling.checks, p.checks);
  assert.deepEqual(tooling.suites, []);
  const interaction = select(["apps/pet/src/banter-settings.tsx"]);
  assert.deepEqual(interaction.suites, ["settings", "banter", "restart"]);
  assert.deepEqual(interaction.localCases, ["banter/summaries"]);
  assert.deepEqual(select(["docs/releases/v0.2.0.md"]).checks, ["docs", "release"]);
});

test("local selection isolates a rig change across settings, renderer, host and art", () => {
  const shared = ["apps/pet/src/settings.tsx", "apps/pet/src/pet-view.ts"];
  assert.deepEqual(select(shared).suites, suites);
  const common = select(shared, { local: true });
  assert.deepEqual(common.checks, ["frontend", "settings-web"]);
  assert.deepEqual(common.suites, []);
  assert.deepEqual(common.localCases, []);
  const files = [
    ...shared,
    "apps/pet/src/character-portrait.tsx",
    "apps/pet/src/builtin-character.ts",
    "apps/pet/assets/builtin/musume.json",
    "apps/pet/assets/builtin/base.rig",
    "apps/pet/src/rig-runtime.ts",
    "apps/pet/src-tauri/src/lib.rs",
    "apps/pet/vite.config.ts",
    "art/code-musume/animation/skeletal-lab/base/motion-player.mjs",
    "art/code-musume/animation/skeletal-lab/base/verify.mjs",
    "tests/desktop/specs/character.mjs",
  ];
  const local = select(files, { local: true });
  assert.equal(local.mode, "changed");
  assert.deepEqual(local.suites, ["character"]);
  assert.deepEqual(local.localCases, ["character/rig"]);
  assert.deepEqual(local.checks, [
    "frontend",
    "settings-web",
    "native",
    "build",
    "syntax",
    "selection",
  ]);
  assert(local.deferred.includes("character"));
  assert.deepEqual(select(files, { local: true, noUI: true }).suites, []);
  assert.deepEqual(select(files, { local: true, noUI: true }).pendingTargets, ["character/rig"]);
  const ci = select(files);
  assert.equal(ci.mode, "full");
  assert.deepEqual(ci.suites, suites);
  assert(ci.checks.includes("rust") && ci.checks.includes("installer"));
});

test("offline homewear sources select the rig check without launching the desktop", () => {
  const dir = "art/code-musume/animation/skeletal-lab/homewear/";
  const paths = ["art/pink.png", "art/prompt.txt", "garment.mjs"].map((f) => dir + f);
  const plan = select(paths, { local: true });
  assert.equal(plan.mode, "changed");
  assert.deepEqual(plan.suites, []);
  assert.deepEqual(plan.checks, ["homewear", "syntax"]);
  assert.deepEqual(plan.syntaxFiles, [dir + "garment.mjs"]);
  const base = "art/code-musume/animation/skeletal-lab/base/";
  assert.deepEqual(select([base + "art/torso.png"], { local: true }).checks, ["homewear"]);
  assert.deepEqual(select([base + "torso.mjs"], { local: true }).checks, ["syntax", "homewear"]);
  const archive = select(["apps/pet/assets/homewear-original/spritesheet.png"], { local: true });
  assert.deepEqual(archive.checks, ["homewear"]);
  assert.deepEqual(archive.localCases, []);
  assert.deepEqual(
    select(["apps/pet/assets/builtin/homewear-rig.png"], { local: true }).localCases,
    ["animation/idle"],
  );
  assert.equal(select([dir + "art/unknown.png"], { local: true }).mode, "review");
  assert.equal(select(paths).mode, "full");
});

for (const [outfit, code, art, still] of [
  ["codex", "fitting.mjs", "gown.png", "codex-idle.png"],
  ["claude", "garment.mjs", "sleeves.png", "claude-idle.webp"],
]) {
  test(`only live ${outfit} assets and timing select the desktop animation case`, () => {
    const dir = `art/code-musume/animation/skeletal-lab/${outfit}/`;
    const archive = `apps/pet/assets/${outfit}-original/`;
    const references = select([archive + still, archive + outfit + "-work.webp"], { local: true });
    assert.deepEqual(references.checks, []);
    assert.deepEqual(references.localCases, []);
    for (const file of [dir + code, dir + "art/" + art, archive + "musume.json"]) {
      const live = select([file], { local: true });
      assert(live.checks.includes("build"));
      assert.deepEqual(live.localCases, [`animation/${outfit}`]);
    }
  });
}

test("local selection keeps non-UI work headless and refuses uncertain expansions", () => {
  for (const file of [
    "AGENTS.md",
    "tools/check.mjs",
    "tools/test-plan.mjs",
    "tools/test-suites.mjs",
    "tests/desktop/wdio.conf.mjs",
    "tests/desktop/attempt.mjs",
    "tests/desktop/diagnostics.mjs",
    "tests/desktop/helpers.mjs",
    "tests/desktop/specs/animation.mjs",
    "apps/pet/src-tauri/src/lib.rs",
    "apps/pet/vite.config.ts",
    "apps/pet/src/rig-player.d.ts",
    "apps/pet/src/sprite-layout.test.ts",
    "apps/pet/src/settings.css",
    "art/code-musume/animation/skeletal-lab/base/verify.mjs",
  ]) {
    const plan = select([file], { local: true });
    assert.equal(plan.mode, "changed", file);
    assert.deepEqual(plan.suites, [], file);
    assert.deepEqual(plan.localCases, [], file);
    assert(!plan.checks.includes("rust") && !plan.checks.includes("installer"), file);
  }
  const tools = select(["tools/test-plan.mjs", "AGENTS.md"], { local: true });
  assert.deepEqual(tools.checks, ["selection", "syntax", "docs"]);
  const images = ["codex-rig.png", "claude-rig.png"].map(
    (name) => `apps/pet/assets/builtin/${name}`,
  );
  const stage = "art/code-musume/animation/skeletal-lab/costume/stage.mjs";
  assert.deepEqual(select([stage], { local: true }).localCases, ["animation/codex"]);
  const claude = stage.replace("/stage.mjs", "/claude/stage.mjs");
  assert.deepEqual(select([claude], { local: true }).localCases, ["animation/claude"]);
  const old = select(["apps/pet/assets/codex-original/costume-change.webp"], { local: true });
  assert.deepEqual(old.checks, []);
  assert.deepEqual(old.reviewFiles, []);
  assert.deepEqual(select(images, { local: true }).localCases, [
    "animation/codex",
    "animation/claude",
  ]);
  const mixed = select([...images, "apps/pet/src/rig-runtime.ts"], { local: true });
  assert.deepEqual(mixed.suites, []);
  assert.deepEqual(mixed.pendingTargets, ["animation/codex", "animation/claude", "character/rig"]);
  const unknown = select([...images, "unknown-path"], { local: true });
  assert.equal(unknown.mode, "review");
  assert.deepEqual(unknown.reviewFiles, ["unknown-path"]);
  assert.deepEqual(unknown.suites, []);
  assert.throws(() => planChanges({ base: "unresolvable-ref", local: true }), /比较基准/);
});

test("case selection matches literal Mocha IDs and verifies only the matching evidence", () => {
  for (const bad of [
    "",
    "character/rig,",
    "character/.*",
    "unknown/rig",
    "work/states,character/rig",
    "restart/prepare",
    "motion/system",
  ])
    assert.throws(() => parseCases(bad));
  assert.deepEqual(parseCases("character/rig,character/rig"), ["character/rig"]);
  assert.deepEqual(parseCases("banter/rejected,banter/completion,banter/missing"), [
    "banter/completion",
    "banter/missing",
    "banter/rejected",
  ]);
  const match = new RegExp(casePattern("character/rig"));
  assert(match.test("Actual desktop [character/rig] plays the rig"));
  assert(!match.test("[character/rig-extra] other"));
  assert(!match.test("[character/forms] other"));
  const one = [{ id: "character/rig", passed: true }];
  verifyEvidence(["character"], one, "character/rig");
  assert.throws(() => verifyEvidence(["character"], one));
  assert.throws(() => verifyEvidence(["character"], [], "character/rig"));
  assert.throws(() => verifyEvidence(["character"], [...one, ...one], "character/rig"));
  assert.throws(() => expected(["animation"], "character/rig"));
});
test("union without duplicate tasks, backend does not open local UI", () => {
  const p = select(["crates/core/src/banter/idle.rs", "apps/pet/src-tauri/src/banter_api.rs"]);
  assert.deepEqual(p.checks, ["core", "native"]);
  assert.deepEqual(p.suites, ["banter"]);
  assert.deepEqual(p.localSuites, []);
  const both = select([
    ...p.files,
    "apps/pet/src/sprite-transition.ts",
    "apps/pet/src-tauri/src/codex_transcript.rs",
  ]);
  assert(!both.checks.includes("replay"));
  assert.deepEqual(both.suites, ["work", "banter", "animation", "character", "motion"]);
  assert(!both.localSuites.includes("banter"));
  assert(select(["hooks/cli/src/installer.rs"]).checks.includes("installer"));
  const removal = select(["apps/pet/src-tauri/windows/uninstall.ps1"]);
  assert.deepEqual(removal.suites, ["settings"]);
  assert.deepEqual(removal.localSuites, []);
  assert(removal.checks.includes("installer") && removal.checks.includes("tools"));
  assert(select(["apps/pet/src-tauri/src/updates/feed.rs"]).checks.includes("native"));
  assert(select(["apps/pet/src/update-center.tsx"]).checks.includes("settings-web"));
  assert.deepEqual(select(["apps/pet/src/settings-guide.css"]).suites, []);
  assert.deepEqual(select(["apps/pet/src/settings-guide.tsx"]).localSuites, ["settings"]);
  for (const file of ["onboarding.rs", "onboarding/tests.rs"]) {
    const guide = select([`apps/pet/src-tauri/src/${file}`]);
    assert.deepEqual(guide.checks, ["native"]);
    assert.deepEqual(guide.suites, ["settings"]);
    assert.deepEqual(guide.localSuites, []);
  }
  assert(select(["tools/test-upgrade.ps1"]).checks.includes("installer"));
  assert.deepEqual(select(["tests/desktop/specs/animation.mjs"]).suites, ["animation"]);
});
test("fallback and requested suites cannot silently produce a partial pass", () => {
  for (const path of [
    "crates/contracts/src/lib.rs",
    "packages/protocol/src/generated.ts",
    "unclear",
    "tools/test-plan.mjs",
    "Cargo.lock",
  ]) {
    const p = select([path]);
    assert.equal(p.mode, "full");
    assert.deepEqual(p.suites, suites);
    assert(p.checks.includes("installer"));
    assert.deepEqual(p.localSuites, []);
  }
  assert.equal(planChanges({ base: "missing-impossible-base" }).mode, "full");
  for (const value of ["", "unknown", "settings,", "work,,banter"])
    assert.throws(() => parseSuites(value));
  assert.deepEqual(parseSuites("work,animation,work"), ["work", "animation"]);
});
test("local plan and runner agree on the exact command without opening a desktop", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "musume-test-commands-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const runner = join(process.cwd(), "tools", "check.mjs");
  const stub = join(cwd, "record.cjs");
  const env = {
    ...process.env,
    npm_execpath: stub,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    GITHUB_STEP_SUMMARY: join(cwd, ".test-artifacts", "summary"),
    GITHUB_OUTPUT: join(cwd, ".test-artifacts", "output"),
  };
  const git = (...args) => execFileSync("git", args, { cwd, env, stdio: "pipe" });
  git("init", "-b", "main");
  writeFileSync(
    stub,
    'require("node:fs").appendFileSync("calls", JSON.stringify(process.argv.slice(2)) + "\\n");',
  );
  writeFileSync(join(cwd, ".gitignore"), ".test-artifacts/\ncalls\n");
  git("add", ".");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "fixture");
  mkdirSync(join(cwd, "apps/pet/src"), { recursive: true });
  writeFileSync(join(cwd, "apps/pet/src/rig-runtime.ts"), "fixture");
  const run = (...args) =>
    execFileSync(process.execPath, [runner, ...args], {
      cwd,
      env,
      encoding: "utf8",
      stdio: "pipe",
    });
  const calls = () =>
    readFileSync(join(cwd, "calls"), "utf8")
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row));
  const plan = JSON.parse(run("plan", "--json"));
  assert.deepEqual(plan.localCases, ["character/rig"]);
  run("changed");
  assert.deepEqual(
    calls().filter(([name]) => name === "test:ui"),
    [["test:ui", "--case", "character/rig"]],
  );
  writeFileSync(join(cwd, "calls"), "");
  run("changed", "--no-ui");
  assert.deepEqual(calls(), [["typecheck"], ["test"], ["lint"]]);
  assert.throws(() => run("ci"), /local selection/);
  assert.throws(() => run("changed", "--full"));
  assert.throws(() => run("changed", "--ci"));
  assert.throws(() => run("changed", "--base", "missing"));
  assert.deepEqual(calls(), [["typecheck"], ["test"], ["lint"]]);
  writeFileSync(join(cwd, "calls"), "");
  writeFileSync(join(cwd, "unknown-path"), "fixture");
  assert.throws(() => run("changed"), /未分类/);
  assert.deepEqual(calls(), [["typecheck"], ["test"], ["lint"]]);
  const ci = JSON.parse(run("plan", "--ci", "--json"));
  assert.equal(ci.mode, "full");
  assert.deepEqual(ci.suites, suites);
  assert(readFileSync(env.GITHUB_OUTPUT, "utf8").includes("installer=true"));
});

test("Git includes both names, staged and unstaged edits, deletions and untracked paths", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "musume-selection-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd,
      stdio: "pipe",
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
      },
    })
      .toString()
      .trim();
  const put = (name, value = "test") => writeFileSync(join(cwd, name), value);
  git("init", "-b", "main");
  for (const file of ["old.ts", "remove.md", "edit.md"]) put(file);
  git("add", ".");
  const commit = () =>
    git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "fixture");
  commit();
  const base = git("rev-parse", "HEAD");
  renameSync(join(cwd, "old.ts"), join(cwd, "新 路径.md"));
  git("rm", "remove.md");
  git("add", ".");
  put("edit.md", "later");
  put("new.md");
  assert.deepEqual(changedFiles({ cwd }).sort(), [
    "edit.md",
    "new.md",
    "old.ts",
    "remove.md",
    "新 路径.md",
  ]);
  commit();
  git("add", ".");
  commit();
  const head = git("rev-parse", "HEAD");
  assert.equal(changedFiles({ base, head, cwd }).length, 5);
  git("checkout", "-b", "target", base);
  put("unrelated.md");
  git("add", ".");
  commit();
  assert(!changedFiles({ base: "target", head, pr: true, cwd }).includes("unrelated.md"));
  put(".gitignore", "ignored.md\n");
  put("ignored.md");
  const root = process.cwd();
  try {
    process.chdir(cwd);
    put("guide.md", "[draft](ignored.md)");
    assert.throws(() => checkDocs(), /ignored.md/);
    put("guide.md", "[published](edit.md)");
    checkDocs();
  } finally {
    process.chdir(root);
  }
});
test("desktop manifest rejects skipped, duplicate and failed cases", () => {
  for (const suite of suites) {
    const groups = [suite];
    const cases = expected(groups).cases.map((id) => ({ id, passed: true }));
    verifyEvidence(groups, cases);
    assert.throws(() => verifyEvidence(groups, cases.slice(1)));
    assert.throws(() => verifyEvidence(groups, cases.concat(cases[0])));
    cases[0].passed = false;
    assert.throws(() => verifyEvidence(groups, cases));
  }
});
