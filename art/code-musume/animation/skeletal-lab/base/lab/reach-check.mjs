// Compare measured output (not the input animation landmarks) on the
// registered canvas. Metrics are expressed in original 330 x 752 units.

import assert from "node:assert/strict";
import { readFileSync as read, writeFileSync as write } from "node:fs";

const val = (name) => JSON.parse(read(name));
const src = Object.values(val("source/body-tracks.json"));
const names = Object.keys(val("source/body-tracks.json"));
const trials = { prior: val("lab/joints-13.json"), current: val("lab/joints-19.json") };
const typing = val("source/typing.json");
const dist = (a, b) => Math.hypot(...a.map((v, j) => v - b[j]));
const closest = (a, t) => a[Math.min(a.length - 1, Math.round(t * 120))];
const stats = (a) => {
  const q = a.toSorted((u, v) => u - v);
  return {
    n: a.length,
    rms: Math.sqrt(a.reduce((n, v) => n + v * v, 0) / a.length),
    p95: q[Math.floor(q.length * 0.95)],
    max: q.at(-1),
  };
};
const midpoint = (q) =>
  [0, 1].map((j) => q.map((p) => p[j]).toSorted((u, v) => u - v)[q.length >> 1]);
const fmt = (x) => JSON.stringify(x, (k, v) => (typeof v === "number" ? +v.toFixed(4) : v), 2);
// The reference can move by a few pixels between separately registered
// clips. This is not an instruction to drag the bare feet off their pins.
function balance(rows, reference, i) {
  const first = rows[0],
    steps = [],
    pin = [],
    knee = [],
    passive = [],
    hem = [],
    collar = [],
    hair = [];
  for (const [n, p] of rows.entries()) {
    for (const k of ["r", "l"]) {
      pin.push(dist(p[k].ankle, first[k].ankle));
      knee.push(dist(p[k].knee, first[k].knee));
      if (n) steps.push(dist(p[k].palm, rows[n - 1][k].palm));
      hair.push(dist(p[k].hair, first[k].hair));
    }
  }
  for (const { t, wrists, hem: h, collar: c } of reference) {
    const p = closest(rows, t);
    hem.push(dist([p.hip[0] - 166, p.hip[1] - 474], h));
    collar.push(dist([p.neck[0] - 166, p.neck[1] - 312], c));
    for (const [j, k] of ["r", "l"].entries()) {
      if (!wrists[j] || (j ? [2, 3, 4] : [1, 2, 6]).includes(i)) continue;
      // Reference: median of the lowest 14 visible finger pixels below a
      // textile cuff. Rig: middle fingertip and its soft distal pad.
      const [x, y] = wrists[j],
        tip = p[k].tips[2];
      const goal = [
        166 + (x - 200) * ((3.82 * 105) / 400),
        213 + (y - (56.5 * 768) / 201) * ((3.82 * 201) / 768),
      ];
      passive.push(dist([tip[0], tip[1] + 3.77], goal));
    }
  }
  return {
    frames: rows.length,
    ankleMax: Math.max(...pin),
    knee: stats(knee),
    handStep: stats(steps),
    hair: stats(hair),
    collar: stats(collar),
    hem: stats(hem),
    restFingers: passive.length ? stats(passive) : null,
  };
}
function contact(rows) {
  const take = (a, b) => rows.filter((p) => p.t >= a - 1e-6 && p.t <= b + 1e-6);
  const plateau = take(1.25, 6.25);
  const summary = {};
  for (const [k, i] of [
    ["thumb", 4],
    ["index", 3],
  ]) {
    const m = midpoint(plateau.map((q) => q.r.local[i]));
    const drift = (a, b) => stats(take(a, b).map((q) => dist(q.r.local[i], m)));
    const near = rows.filter((p) => dist(p.r.local[i], m) < 1);
    summary[k] = {
      median: m,
      firstNear: near[0].t,
      lastNear: near.at(-1).t,
      load: drift(1.134, 1.25),
      hold: drift(1.25, 6.25),
      unload: drift(6.25, 6.355),
      all: drift(1.134, 6.355),
    };
  }
  const down = rows[0].r.wrist;
  const above = rows.filter((p) => dist(p.r.wrist, down) > 15);
  const shoulder = (a, b) => take(a, b).map((p) => p.r.shoulder[1] - p.neck[1]);
  const travel = plateau.map((p) => dist(p.r.wrist, plateau[0].r.wrist));
  summary.wrist = { firstLift: above[0].t, endLift: above.at(-1).t, whileHolding: stats(travel) };
  summary.shoulderAboveNeckOrigin = {
    rest: shoulder(0, 0)[0],
    lead: Math.min(...shoulder(0.812, 1.13)),
    loaded: midpoint(plateau.map((p) => [p.r.shoulder[1] - p.neck[1], 0]))[0],
  };
  summary.elbowWhileHolding = midpoint(plateau.map((q) => q.r.elbow));
  return summary;
}
function work(a) {
  const dx = [],
    dy = [];
  for (const [t, xr, yr, , , xl, yl] of typing.filter((p) => p[0] >= 0.75 && p[0] < 4.417)) {
    const q = closest(a, t);
    for (const [k, x, y] of [
      ["r", xr, yr],
      ["l", xl, yl],
    ]) {
      const z = q[k];
      // A visible hand centroid lies between the MCP and fingertip region.
      const ctr = [0, 1].map(
        (j) => (z.tips.slice(0, 4).reduce((v, p) => v + p[j], 0) / 4) * 0.61 + 0.39 * z.palm[j],
      );
      dx.push(Math.abs(ctr[0] - x));
      dy.push(Math.abs(ctr[1] - y));
    }
  }
  return { x: stats(dx), y: stats(dy) };
}
function wave(rows) {
  const xp = ([a, b], dir) =>
    rows
      .filter((p) => p.t >= a && p.t <= b)
      .toSorted((x, y) => dir * (x.l.tips[2][0] - y.l.tips[2][0]))[0];
  return [
    [0.58, 1.07],
    [1.08, 1.4],
    [1.42, 1.78],
  ].map((range, i) => {
    const p = xp(range, i === 1 ? -1 : 1);
    return { t: p.t, x: p.l.tips[2][0], y: p.l.tips[2][1] };
  });
}
const report = {};
for (const [key, clips] of Object.entries(trials)) {
  const body = Object.fromEntries(clips.map((a, i) => [names[i], balance(a, src[i], i)]));
  const chin = contact(clips[1]);
  const typing = work(clips[2]);
  const turns = wave(clips[4]);
  report[key] = { body, chin, typing, turns };
  console.log(
    key,
    "chin/hold",
    chin.thumb.hold.max,
    chin.index.hold.max,
    "loaded",
    chin.thumb.all.max,
    chin.index.all.max,
    "keyboard",
    typing.x.rms,
    typing.y.rms,
  );
}
write("checks/body.json", fmt(report));
const { prior, current: c } = report;
for (const [id, s] of Object.entries(c.body)) {
  assert(s.ankleMax < 1e-4 && s.knee.max < 9, id + " floating or buckling leg");
  assert(s.handStep.max < 13, id + " hand discontinuity");
  if (s.restFingers)
    assert(s.restFingers.rms < prior.body[id].restFingers.rms, id + " resting hand drift");
}
for (const k of ["thumb", "index"]) {
  const v = c.chin[k];
  assert(v.hold.max < 0.22 && v.all.max < 0.35, "jaw contact drift");
  assert(
    Math.abs(v.firstNear - 1.134) < 1 / 24 && Math.abs(v.lastNear - 6.355) < 1 / 24,
    "chin timing",
  );
}
assert(c.chin.wrist.whileHolding.max > 1, "wrist did not follow head");
const lift = c.chin.shoulderAboveNeckOrigin;
assert(lift.lead + 1 < lift.loaded && lift.loaded <= lift.rest, "failure to settle on support");
assert(
  c.turns.every((q, i) => Math.abs(q.t - [0.819, 1.228, 1.609][i]) < 0.08),
  "reminder timing",
);
assert(c.turns[1].x > 50 + Math.max(c.turns[0].x, c.turns[2].x), "wave too small");
console.log("Eight-state contact and balance checks OK");
