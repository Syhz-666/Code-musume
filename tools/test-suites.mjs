import assert from "node:assert/strict";

// The list is independent of test registration. Missing or skipped cases must fail.
export const cases = {
  settings: ["navigation", "onboarding"],
  work: ["states", "questions", "concurrent"],
  banter: ["summaries", "completion", "missing", "rejected", "transcript", "idle"],
  animation: ["idle", "thinking", "working", "waiting", "codex", "claude", "interrupt"],
  character: ["forms", "rig", "preview"],
  window: ["subscription", "recreate"],
  restart: ["prepare"],
  motion: ["system"],
};
export const suites = Object.keys(cases);
export const standard = suites.filter((s) => !["restart", "motion"].includes(s));
export const coldCases = ["whole-application-restart-preserves-settings-and-clears-work"];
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
  return { cases: ids };
}
export function assertSet(actual, wanted, message) {
  assert.deepEqual([...actual].sort(), [...wanted].sort(), message);
}
export function verifyEvidence(groups, functional, only = "") {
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
}
