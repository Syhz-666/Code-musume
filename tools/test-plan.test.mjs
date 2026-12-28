import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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
  standard,
  suites,
  verifyEvidence,
} from "./test-suites.mjs";

test("docs and appearance don't pull in Rust or a real window", () => {
  assert.deepEqual(select(["README.md"]).checks, ["docs"]);
  const p = select(["apps/pet/src/settings.css", "apps/pet/assets/branding/avatar.png"]);
  assert.deepEqual(p.checks, ["frontend", "settings-web"]);
  assert.deepEqual(p.suites, []);
  assert(p.reviewSettings);
  const tooling = select(["apps/pet/tests/settings-bridge.mjs"]);
  assert.deepEqual(tooling.checks, p.checks);
  assert.deepEqual(tooling.suites, []);
  assert(!tooling.reviewSettings);
  const interaction = select(["apps/pet/src/banter-settings.tsx"]);
  assert.deepEqual(interaction.suites, ["settings", "banter", "restart"]);
  assert.deepEqual(interaction.localCases, ["banter/summaries"]);
  assert(!interaction.reviewSettings);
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
    "apps/pet/src-tauri/src/characters.rs",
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
    "tests/desktop/specs/animation.mjs",
    "apps/pet/src-tauri/src/lib.rs",
    "apps/pet/vite.config.ts",
    "apps/pet/src/rig-player.d.ts",
    "apps/pet/src/sprite-playback.test.ts",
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
  const images = ["costume-change.webp", "codex-rig.png", "claude-rig.png"].map(
    (name) => `apps/pet/assets/builtin/${name}`,
  );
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
    "work/dom,character/rig",
    "restart/prepare",
    "motion/system",
  ])
    assert.throws(() => parseCases(bad));
  assert.deepEqual(parseCases("character/rig,character/rig"), ["character/rig"]);
  const match = new RegExp(casePattern("character/rig"));
  assert(match.test("Actual desktop [character/rig] plays the rig"));
  assert(!match.test("[character/rig-extra] other"));
  assert(!match.test("[character/forms] other"));
  for (const group of standard) {
    const full = expected([group]);
    const shots = full.cases.flatMap((id) => expected([group], id).screenshots);
    assert.deepEqual(shots, full.screenshots);
  }
  const one = [{ id: "character/rig", passed: true }];
  verifyEvidence(["character"], one, [], false, "character/rig");
  assert.throws(() => verifyEvidence(["character"], one, []));
  assert.throws(() => verifyEvidence(["character"], one, [], true, "character/rig"));
  assert.throws(() => verifyEvidence(["character"], [], [], false, "character/rig"));
  assert.throws(() => verifyEvidence(["character"], [...one, ...one], [], false, "character/rig"));
  assert.throws(() =>
    verifyEvidence(
      ["character"],
      [{ id: "character/import", passed: true }],
      [],
      false,
      "character/import",
    ),
  );
  assert.throws(() => expected(["animation"], "character/rig"));
});
test("union without duplicate tasks, backend does not open local UI", () => {
  const p = select(["crates/core/src/banter/idle.rs", "apps/pet/src-tauri/src/banter_api.rs"]);
  assert.deepEqual(p.checks, ["core", "native"]);
  assert.deepEqual(p.suites, ["banter"]);
  assert.deepEqual(p.localSuites, []);
  const both = select([
    ...p.files,
    "apps/pet/src/sprite-playback.ts",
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
test("desktop manifest requires all cases and the exact selected screenshot names", () => {
  assert.equal(expected(standard).cases.length, 24);
  assert.equal(expected(standard).screenshots.length, 23);
  for (const suite of suites) {
    const groups = [suite],
      manifest = expected(groups);
    const cases = manifest.cases.map((id) => ({ id, passed: true }));
    const shots = manifest.screenshots.map((name) => ({ name, status: "passed" }));
    verifyEvidence(groups, cases, shots);
    assert.throws(() => verifyEvidence(groups, cases.slice(1), shots));
    assert.throws(() => verifyEvidence(groups, cases.concat(cases[0]), shots));
    if (shots.length) {
      assert.throws(() => verifyEvidence(groups, cases, shots.slice(1)));
      assert.throws(() => verifyEvidence(groups, cases, shots.concat(shots[0])));
      const review = shots.map((v) => ({ ...v, status: "pending-review" }));
      assert.throws(() => verifyEvidence(groups, cases, review));
      verifyEvidence(groups, cases, review, true);
    }
  }
});
test("all approved PNGs match the group manifest and recorded digests", () => {
  const dir = "tests/desktop/baselines/";
  const { images } = JSON.parse(readFileSync(`${dir}review.json`, "utf8"));
  assert.deepEqual(Object.keys(images).sort(), expected(standard).screenshots.sort());
  for (const [name, entry] of Object.entries(images)) {
    assert(entry.reviewer && entry.reviewedAt);
    assert.equal(
      createHash("sha256")
        .update(readFileSync(`${dir + name}.png`))
        .digest("hex"),
      entry.sha256,
      name,
    );
  }
  assert.deepEqual(select([`${dir}review.json`, `${dir}settings-connect.png`]).suites, [
    "settings",
  ]);
});

test("settings review in a scratch repo rejects changed candidates and preserves other groups", (t) => {
  const root = mkdtempSync(join(tmpdir(), "musume-review-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const target = join(root, "tests/desktop/baselines");
  const run = join(root, "candidate");
  for (const dir of [target, run, join(root, "tools")]) mkdirSync(dir, { recursive: true });
  for (const name of ["approve-ui-baselines.mjs", "test-suites.mjs"])
    copyFileSync(`tools/${name}`, join(root, "tools", name));
  const groups = ["settings"];
  const { cases, screenshots } = expected(groups);
  const manifest = join(target, "review.json");
  const unrelated = { "dom-idle": { reviewer: "fixture" } };
  writeFileSync(manifest, JSON.stringify({ schemaVersion: 1, images: unrelated }));
  writeFileSync(join(target, "dom-idle.png"), "unchanged");
  const save = (name, value) => writeFileSync(join(run, name), JSON.stringify(value));
  save("functional-results.json", { cases: cases.map((id) => ({ id, passed: true })) });
  save("acceptance.json", {
    groups,
    completed: groups,
    review: true,
    visual: "pending-human-review",
  });
  save(
    "visual-results.json",
    screenshots.map((name) => {
      writeFileSync(join(run, `${name}.png`), name);
      return {
        name,
        status: "pending-review",
        sha256: createHash("sha256").update(name).digest("hex"),
      };
    }),
  );
  const approve = () =>
    execFileSync(
      process.execPath,
      [
        join(root, "tools/approve-ui-baselines.mjs"),
        "--from",
        run,
        "--reviewer",
        "fixture",
        "--reviewed",
        "--settings-only",
      ],
      { cwd: root, stdio: "pipe" },
    );
  const last = screenshots.at(-1);
  writeFileSync(join(run, `${last}.png`), "tampered");
  assert.throws(approve, /changed after capture/);
  assert.deepEqual(JSON.parse(readFileSync(manifest)).images, unrelated);
  writeFileSync(join(run, `${last}.png`), last);
  approve();
  const { images } = JSON.parse(readFileSync(manifest));
  assert.deepEqual(Object.keys(images).sort(), ["dom-idle", ...screenshots].sort());
  assert.deepEqual(images["dom-idle"], unrelated["dom-idle"]);
  assert.equal(readFileSync(join(target, "dom-idle.png"), "utf8"), "unchanged");
  for (const name of screenshots)
    assert.equal(readFileSync(join(target, `${name}.png`), "utf8"), name);
});
