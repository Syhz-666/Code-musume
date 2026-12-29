// Independent checks on rendered pixels, not on values of the control bones.
// Matched exposures only. Compare both rigs against the SAME painted eye.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

const load = (v) => JSON.parse(readFileSync("lab/features-" + v + ".json"));
// Older runs can still be compared with --prior=13 --current=14.
const version = (key, fallback) =>
  Number(process.argv.find((s) => s.startsWith("--" + key + "="))?.split("=")[1] ?? fallback);
const currentVersion = version("current", 20),
  priorVersion = version("prior", 0);
const ref = load("reference"),
  now = load(currentVersion),
  was = priorVersion ? load(priorVersion) : now;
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
  priorVersion: priorVersion || null,
  currentVersion,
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
    if (!priorVersion) delete item.prior;
  }
const print = (g) =>
  Object.entries(g)
    .map(
      ([n, p]) =>
        n + " " + (priorVersion ? p.prior.mean.toFixed(2) + " → " : "") + p.current.mean.toFixed(2),
    )
    .join(" | ");
console.log("All:", print(result.all));
if (process.argv.includes("--detail"))
  result.byState.forEach((g, i) => {
    console.log(i, print(g));
  });
if (currentVersion >= 19) {
  // The head tilts throughout the take. All these distances are therefore
  // measured in the registered face camera, independently for each eye.
  function track(frames, side) {
    const level = (state, from, to, key) => {
      const samples = frames.filter(({ i, t }) => i === state && t >= from && t <= to);
      const values = samples.map((q) => q[side][key]).filter(Number.isFinite);
      assert(
        values.length >= 0.95 * samples.length && values.length > 0,
        "missing " + key + " samples",
      );
      return med(values);
    };
    const rest = level(1, 1.18, 1.37, "darkEdge");
    const apex = level(1, 2.29, 4.54, "darkEdge");
    const settle = level(1, 5.58, 6.25, "darkEdge");
    const cross = frames.find(
      (f) =>
        f.i === 1 &&
        f.t >= 1.37 &&
        f.t <= 2.5 &&
        Number.isFinite(f[side].darkEdge) &&
        f[side].darkEdge <= (rest + apex) / 2,
    );
    assert(cross, "no upward eye turn");
    return {
      rise: rest - apex,
      settle: settle - apex,
      half: cross.t,
      lower: level(1, 2.29, 4.54, "lowerRim"),
      smile: level(5, 0.55, 1.62, "lowerRim"),
      release: level(5, 2.18, 2.38, "lowerRim"),
    };
  }
  result.gaze = {};
  for (const side of ["r", "l"]) {
    const source = track(ref, side),
      rendered = track(now, side);
    result.gaze[side] = { source, rendered };
    console.log(side, "rise, PNG / rig", source.rise.toFixed(2), rendered.rise.toFixed(2));
    for (const [key, limit] of Object.entries({
      rise: 0.5,
      settle: 0.6,
      half: 1 / 24 + 0.0001, // one source exposure, allowing rounded timestamps
      lower: 1,
      smile: 1,
      release: 1.2,
    })) {
      assert(
        Math.abs(source[key] - rendered[key]) < limit,
        side + " " + key + " deviates from PNG",
      );
    }
  }
}
writeFileSync(
  "checks/eyelids.json",
  JSON.stringify(result, (k, v) => (typeof v === "number" ? +v.toFixed(5) : v), 2),
);
assert.equal(result.all.upperCrest.count, 2144);
if (currentVersion >= 18) {
  // A mean can hide a blink that recovers several frames late. One cut
  // exposure can differ; after two 60 Hz steps the lids must be close.
  assert(result.all.upperCrest.current.max < 16, "blink held across a source cut");
  for (const [i, t] of [
    [2, 4.56667],
    [6, 5.20833],
    [6, 5.275],
  ]) {
    const at = ref.findIndex((s) => s.i === i && Math.abs(s.t - t) < 0.0001);
    assert(at >= 0, "missing blink recovery exposure");
    for (const side of ["r", "l"]) {
      const crest = (frame) => med(frame[side].upper.slice(5, 8));
      // Typing should be open to within one atlas pixel. For the
      // isolated half-blink the PNG jumps in and out in a single frame.
      // Each eye must cover more than half its own measured excursion
      // within two frames of the low point, on both sides of that point.
      const distance = Math.abs(crest(ref[at]) - crest(now[at]));
      if (i === 2) assert(distance < 3.82, side + " typing blink at " + t);
      else {
        const low = ref.findIndex((s) => s.i === i && Math.abs(s.t - 5.24167) < 0.0001);
        assert(low >= 0);
        assert(Math.abs(crest(ref[low]) - crest(now[low])) < 1, side + " half-blink depth");
        const amplitude = Math.abs(crest(ref[low]) - crest(ref[at]));
        assert(distance < amplitude / 2, side + " half-blink timing at " + t);
      }
    }
  }
}
for (const name of ["upperCrest", "catchlight", "pupilInk", "closedCurve", "closedThickness"]) {
  const { prior, current } = result.all[name];
  if (priorVersion)
    assert(current.mean < prior.mean, name + " did not improve versus V" + priorVersion);
  if (currentVersion >= 18)
    assert(
      current.mean <
        { upperCrest: 0.7, catchlight: 1.6, pupilInk: 1.8, closedCurve: 1, closedThickness: 1.6 }[
          name
        ],
      name + " drifted from source",
    );
}
for (const r of result.byState) {
  assert(r.upperCrest.current.mean < 1);
  if (priorVersion) assert(r.upperCrest.current.mean < r.upperCrest.prior.mean);
}
console.log("Both rendered eyes checked in all states.");
