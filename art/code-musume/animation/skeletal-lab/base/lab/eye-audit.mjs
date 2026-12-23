// Independent checks on rendered pixels, not on values of the control bones.
// Matched exposures only. Compare both rigs against the SAME painted eye.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

const load = (v) => JSON.parse(readFileSync("lab/features-" + v + ".json"));
const ref = load("reference"),
  was = load(13),
  now = load(14);
assert.equal(ref.length, 1072);
assert.equal(was.length, ref.length);
assert.equal(now.length, ref.length);
const med = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];
const stats = (v) => {
  if (!v.length) return null;
  const a = v.toSorted((a, b) => a - b);
  return {
    mean: a.reduce((n, x) => n + x, 0) / a.length,
    p95: a[Math.floor(a.length * 0.95)],
    max: a.at(-1),
  };
};
const result = {
  samples: ref.length,
  units: "head-local drawing pixels; 3.82 per sprite pixel. Same exposures, both eyes.",
  byState: [],
  all: {},
};
function record(i, name, x, u, v) {
  result.byState[i] ??= {};
  const row = result.byState[i];
  for (const r of [row, result.all]) {
    r[name] ??= { count: 0, prior: [], current: [] };
    const item = r[name];
    item.count++;
    for (const [k, p] of [
      ["prior", u],
      ["current", v],
    ])
      item[k].push(Math.hypot(...x.map((f, j) => f - p[j])));
  }
}
function covered(y) {
  return y.upper[6] != null && y.upper[5] != null && y.upper[7] != null;
}
for (let n = 0; n < ref.length; n++) {
  const { i, t } = ref[n];
  assert.equal(was[n].t, t);
  assert.equal(now[n].t, t);
  for (const k of ["r", "l"]) {
    const triple = [ref[n][k], was[n][k], now[n][k]];
    if (triple.every(covered))
      record(i, "upperCrest", ...triple.map((m) => [med(m.upper.slice(5, 8))]));
    // Estimate iris position and white highlight only in open, readable eyes.
    // Color moments are proxies. They are sensitive to the source's compression.
    if (triple.every((x) => x.blueArea > 315)) {
      if (triple.every((x) => x.shine)) record(i, "catchlight", ...triple.map((x) => x.shine));
      if (triple.every((x) => x.pupil)) record(i, "pupilInk", ...triple.map((x) => x.pupil));
      if (triple.every((x) => x.centre != null))
        record(i, "irisX", ...triple.map((x) => [x.centre]));
    }
    // Upper and lower eyelid envelope at seven positions after contact.
    // Discard any column obscured by bangs in any of the three images.
    if (triple[0].blueArea < 52 && triple[0].centerThickness < 11.8) {
      for (const j of [3, 4, 5, 6, 7, 8, 9]) {
        const lines = triple.map((m) => [m.upper[j], m.lower[j]]);
        if (
          lines.some(
            ([a, b]) => a === null || b === null || b - a > 14 || a < (k === "r" ? 210 : 194),
          )
        )
          continue;
        record(i, "closedCurve", ...lines.map(([a, b]) => [(a + b) / 2]));
        record(i, "closedThickness", ...lines.map(([a, b]) => [b - a]));
      }
    }
  }
}
for (const group of [result.all, ...result.byState])
  for (const item of Object.values(group)) {
    for (const p of ["prior", "current"]) item[p] = stats(item[p]);
  }
const print = (g) =>
  Object.entries(g)
    .map(([n, p]) => n + " " + p.prior.mean.toFixed(2) + " → " + p.current.mean.toFixed(2))
    .join(" | ");
console.log("All:", print(result.all));
if (process.argv.includes("--detail"))
  result.byState.forEach((g, i) => {
    console.log(i, print(g));
  });
writeFileSync(
  "checks/eyelids.json",
  JSON.stringify(result, (k, v) => (typeof v === "number" ? +v.toFixed(5) : v), 2),
);
assert.equal(result.all.upperCrest.count, 2144);
for (const name of ["upperCrest", "catchlight", "pupilInk", "closedCurve", "closedThickness"]) {
  const { prior, current } = result.all[name];
  assert(current.mean < prior.mean, name + " did not improve versus V13");
}
for (const r of result.byState) {
  assert(r.upperCrest.current.mean < 1);
  assert(r.upperCrest.current.mean < r.upperCrest.prior.mean);
}
console.log("Both rendered eyes checked in all states.");
