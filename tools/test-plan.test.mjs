import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { changedFiles, planChanges, select } from "./test-plan.mjs";
import { expected, parseSuites, standard, suites, verifyEvidence } from "./test-suites.mjs";

test("docs and appearance don't pull in Rust or a real window", () => {
  assert.deepEqual(select(["README.md"]).checks, ["docs"]);
  const p = select(["apps/pet/src/settings.css", "apps/pet/assets/branding/avatar.png"]);
  assert.deepEqual(p.checks, ["frontend", "settings-web"]);
  assert.deepEqual(p.suites, []);
  assert(p.reviewSettings);
  assert.deepEqual(select(["docs/releases/v0.2.0.md"]).checks, ["docs", "release"]);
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
});
test("desktop manifest requires all cases and the exact selected screenshot names", () => {
  assert.equal(expected(standard).cases.length, 22);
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
