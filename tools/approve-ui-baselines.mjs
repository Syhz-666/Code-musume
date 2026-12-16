import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertSet, coldCases, standard, verifyEvidence } from "./test-suites.mjs";

// Test runs only create candidates; review records identify a human or explicitly delegated agent.
const args = process.argv.slice(2);
const directory = resolve(args[args.indexOf("--from") + 1] ?? "");
const reviewer = args[args.indexOf("--reviewer") + 1];
const reviewMode = args.includes("--delegated") ? "user-delegated-agent" : "human";
const authorization = args.includes("--authorization")
  ? args[args.indexOf("--authorization") + 1]
  : null;
try {
  assert(
    args.includes("--reviewed") &&
      args.includes("--from") &&
      args.includes("--reviewer") &&
      reviewer?.trim(),
    "Usage after review: approve-ui-baselines.mjs --from RUN_DIR --reviewer NAME --reviewed [--settings-only] [--delegated --authorization TEXT]",
  );
  if (reviewMode === "user-delegated-agent")
    assert(
      authorization?.trim(),
      "Delegated review requires the user's explicit authorization text",
    );
  const root = fileURLToPath(new URL("..", import.meta.url));
  const functional = JSON.parse(readFileSync(join(directory, "functional-results.json"), "utf8"));
  const report = JSON.parse(readFileSync(join(directory, "acceptance.json"), "utf8"));
  assert(
    report.review && report.visual === "pending-human-review",
    "Require a completed candidate run",
  );
  assertSet(report.completed, report.groups, "Candidate run incomplete");
  const groups = report.groups.filter((group) => standard.includes(group));
  const settingsOnly = args.includes("--settings-only");
  if (settingsOnly) assert(groups.includes("settings"), "No settings evidence");
  else {
    assertSet(groups, standard, "Full approval requires all functional groups");
    const cold = JSON.parse(readFileSync(join(directory, "cold-start-results.json"), "utf8"));
    assertSet(
      cold.map((item) => item.name),
      coldCases,
      "Incomplete restart evidence",
    );
    assert(
      cold.every((item) => item.passed),
      "Cold-start acceptance has failures",
    );
  }
  const visuals = JSON.parse(readFileSync(join(directory, "visual-results.json"), "utf8"));
  verifyEvidence(groups, functional.cases, visuals, true);
  const settings = visuals.filter((item) => item.name.startsWith("settings-"));
  assert.equal(settings.length, 5, "Expected all five settings pages");
  const selected = settingsOnly ? settings : visuals;
  const target = join(root, "tests/desktop/baselines");
  mkdirSync(target, { recursive: true });
  const manifestPath = join(target, "review.json");
  const manifest = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, "utf8"))
    : { schemaVersion: 1, images: {} };
  const verified = selected.map((item) => {
    assert(/^[a-z0-9-]+$/.test(item.name));
    const source = realpathSync(join(directory, `${item.name}.png`));
    const withinRun = relative(realpathSync(directory), source);
    assert(
      !isAbsolute(withinRun) && !withinRun.startsWith(".."),
      "Screenshot escapes its test run",
    );
    const sha256 = createHash("sha256").update(readFileSync(source)).digest("hex");
    assert.equal(sha256, item.sha256, "Candidate image changed after capture");
    return { item, source, sha256 };
  });
  for (const { item, source, sha256 } of verified) {
    copyFileSync(source, join(target, `${item.name}.png`));
    manifest.images[item.name] = {
      sha256,
      reviewer,
      reviewMode,
      authorization,
      reviewedAt: new Date().toISOString(),
      sourceRun: basename(directory),
      environment: item.environment,
    };
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `Recorded ${selected.length} reviewed baselines. Rerun pnpm test:ui to compare them.`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
