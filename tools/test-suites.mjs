import assert from "node:assert/strict";

// The list is independent of test registration. A missing spec, screenshot or skipped case must fail.
export const cases = {
  settings: ["navigation", "onboarding"],
  work: ["pixi", "dom", "questions", "concurrent"],
  banter: ["summaries", "transcript", "idle"],
  animation: ["idle", "thinking", "working", "waiting", "codex", "claude", "interrupt"],
  character: ["forms", "preview", "missing", "atlas", "import"],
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
export const screenshots = {
  settings: ["connect", "character", "banter", "preferences", "diagnostics"].map(
    (s) => `settings-${s}`,
  ),
  work: [...["pixi", "dom"].flatMap((r) => states.map((s) => `${r}-${s}`)), "both-restore-codex"],
  character: ["imported-character"],
};
export function parseSuites(value) {
  const groups = value.split(",").map((s) => s.trim());
  for (const group of groups)
    assert(suites.includes(group), `Unknown or empty desktop suite: '${group}'`);
  return suites.filter((s) => groups.includes(s));
}
export function expected(groups) {
  const selected = parseSuites(groups.join(","));
  return {
    cases: selected.flatMap((s) => cases[s].map((id) => `${s}/${id}`)),
    screenshots: selected.flatMap((s) => screenshots[s] ?? []),
  };
}
export function assertSet(actual, wanted, message) {
  assert.deepEqual([...actual].sort(), [...wanted].sort(), message);
}
export function verifyEvidence(groups, functional, visuals, review = false) {
  const plan = expected(groups);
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
