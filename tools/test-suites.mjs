import assert from "node:assert/strict";

// The list is independent of test registration. A missing spec, screenshot or skipped case must fail.
export const cases = {
  settings: ["navigation", "onboarding"],
  work: ["pixi", "dom", "questions", "concurrent"],
  banter: ["summaries", "transcript", "idle"],
  animation: ["idle", "thinking", "working", "waiting", "codex", "claude", "interrupt"],
  character: ["forms", "rig", "preview", "missing", "atlas", "import"],
  window: ["subscription", "recreate"],
  restart: ["prepare"],
  motion: ["system"],
};
export const suites = Object.keys(cases);
export const standard = suites.filter((s) => !["restart", "motion"].includes(s));
export const coldCases = [
  "whole-application-restart-preserves-settings-and-clears-work",
  "damaged-character-falls-back-to-builtin-with-valid-preferences",
];
const states = [
  "idle",
  "thinking",
  "working",
  "waiting",
  "notification",
  "error",
  "done",
  "sleeping",
];
// Keep case-level evidence separate from the full suite's requirements.
const caseScreenshots = {
  "settings/navigation": ["connect", "character", "banter", "preferences", "diagnostics"].map(
    (s) => `settings-${s}`,
  ),
  "work/pixi": states.map((s) => `pixi-${s}`),
  "work/dom": states.map((s) => `dom-${s}`),
  "work/concurrent": ["both-restore-codex"],
  "character/import": ["imported-character"],
};
export function parseSuites(value) {
  const groups = value.split(",").map((s) => s.trim());
  for (const group of groups)
    assert(suites.includes(group), `Unknown or empty desktop suite: '${group}'`);
  return suites.filter((s) => groups.includes(s));
}
export function parseCases(value) {
  const ids = value.split(",").map((s) => s.trim());
  const group = ids[0].split("/")[0];
  assert(standard.includes(group), "Case selection requires a standard desktop suite");
  const allowed = cases[group].map((id) => `${group}/${id}`);
  for (const id of ids) assert(allowed.includes(id), `Unknown or mixed desktop case: '${id}'`);
  return allowed.filter((id) => ids.includes(id));
}
export function casePattern(value) {
  // Only IDs from the manifest reach Mocha, never a user-supplied regexp.
  return `\\[(?:${parseCases(value).join("|")})\\]`;
}
export function expected(groups, only = "") {
  const selected = parseSuites(groups.join(","));
  const ids = only ? parseCases(only) : selected.flatMap((s) => cases[s].map((id) => `${s}/${id}`));
  if (only) assert.deepEqual(selected, [ids[0].split("/")[0]], "Wrong suite for case selection");
  return {
    cases: ids,
    screenshots: ids.flatMap((id) => caseScreenshots[id] ?? []),
  };
}
export function assertSet(actual, wanted, message) {
  assert.deepEqual([...actual].sort(), [...wanted].sort(), message);
}
export function verifyEvidence(groups, functional, visuals, review = false, only = "") {
  assert(!(only && review), "A case run cannot register screenshot candidates");
  const plan = expected(groups, only);
  assertSet(
    functional.map((c) => c.id),
    plan.cases,
    "Missing, duplicate or unexpected desktop case",
  );
  assert(
    functional.every((c) => c.passed === true),
    "Desktop case failed",
  );
  assertSet(
    visuals.map((v) => v.name),
    plan.screenshots,
    "Missing, duplicate or unexpected screenshot",
  );
  assert(
    visuals.every((v) => v.status === (review ? "pending-review" : "passed")),
    "Screenshots failed or need review",
  );
}
