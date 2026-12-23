import assert from "node:assert/strict";
import { readFileSync as read, writeFileSync as write } from "node:fs";

const original = JSON.parse(read("source/measurements.json"));
const actual = JSON.parse(read("checks/observed.json"));
const stats = (arr) => {
  arr = arr.slice().sort((a, b) => a - b);
  return {
    mean: arr.reduce((a, b) => a + b, 0) / arr.length,
    p95: arr[Math.floor(0.95 * arr.length)],
    max: arr.at(-1),
  };
};
const times = (rows, test, time) => {
  const gaps = [];
  let prev = false;
  for (const [i, f] of rows.entries()) {
    const closed = test(f);
    if (closed && !prev) gaps.push([time[i].t, time[i].t]);
    if (closed) gaps.at(-1)[1] = time[i].t;
    prev = closed;
  }
  return gaps;
};
const delta = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2]);
const checks = {};
const score = (f) => (f.l[0] + f.r[0]) / 2;
const eyeDrop = (f, base, low) => (score(f) - low) / (base - low);
const bounds = (rows) => {
  const ref = score(rows[0]),
    limit = Math.min(score(rows[0]) * 0.26, ...rows.map(score));
  return (q) => eyeDrop(q, ref, limit);
};
const fmt = (a) => JSON.stringify(a, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v));
for (const [id, rows] of Object.entries(original)) {
  const other = actual[id];
  assert.equal(rows.length, other.length);
  const r = bounds(rows),
    o = bounds(other);
  const oldEye = times(rows, (f) => r(f) < 0.5, other),
    newEye = times(other, (f) => o(f) < 0.5, other);
  const oldSmile = times(rows, (f) => f.lip[0] > 1, other),
    newSmile = times(other, (f) => f.lip[0] > 1, other);
  const pair = (a, b) =>
    a.length === b.length ? Math.max(0, ...a.flat().map((t, i) => Math.abs(t - b.flat()[i]))) : 99;
  const pos = [],
    ang = [],
    eyes = [],
    iris = [],
    opening = [],
    mouth = [];
  for (const [i, a] of rows.entries()) {
    const b = other[i];
    pos.push(Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]));
    ang.push((Math.abs(a.q[2] - b.q[2]) * 180) / Math.PI);
    for (const k of ["l", "r"]) eyes.push(delta(a[k], b[k]));
    for (const k of ["i", "j"]) if (a[k][0] > 5 && b[k][0] > 5) iris.push(delta(a[k], b[k]));
    opening.push(Math.abs(r(a) - o(b)));
    if (a.lip[0] > 2 && b.lip[0] > 2) mouth.push(delta(a.lip, b.lip));
  }
  const summary = {
    samples: rows.length,
    oldEye,
    newEye,
    oldSmile,
    newSmile,
    onsetDelta: Math.max(pair(oldSmile, newSmile), pair(oldEye, newEye)),
    centroid: stats(pos),
    rollDeg: stats(ang),
    lid: stats(eyes),
    iris: stats(iris),
    closure: stats(opening),
    smile: mouth.length ? stats(mouth) : null,
  };
  checks[id] = summary;
  console.log(
    id,
    fmt([oldEye, newEye, oldSmile, newSmile]),
    "delta,head,angle,lids,pupils,blink,smile",
    fmt([
      summary.onsetDelta,
      summary.centroid.p95,
      summary.rollDeg.p95,
      summary.lid.mean,
      summary.iris.mean,
      summary.closure.mean,
      summary.smile?.mean,
    ]),
  );
}
write(
  "checks/timing.json",
  JSON.stringify(checks, (k, v) => (typeof v === "number" ? +v.toFixed(6) : v), 2),
);
for (const [id, v] of Object.entries(checks)) {
  assert(v.onsetDelta < 0.04168, id + " blink / smile drifted by more than one 24fps frame");
  assert(v.centroid.p95 < 0.5 && v.centroid.max < 1, id + " head origin moved by a sprite pixel");
  assert(v.rollDeg.p95 < 0.8, id + " the roll missed a head beat");
  assert(v.lid.mean < 1 && v.iris.mean < 1, id + " eye center deviated from the reference");
  assert(v.closure.mean < 0.2, id + " lid shading changed significantly");
  if (id === "done") assert(v.smile && v.smile.mean < 0.7, id + " smile");
  else assert.equal(v.newSmile.length, 0, id + " mouth should stay closed");
}
console.log("Pose timing and measured eye regions OK.");
