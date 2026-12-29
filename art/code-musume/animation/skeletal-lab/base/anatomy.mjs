import { toDrawing } from "./head-space.mjs";
// Independent anatomical checks on the ACTUAL exported skeleton. Coordinates
// in 330x752 drawing units unless a metric is explicitly in atlas pixels.

import assert from "node:assert/strict";
import { readFileSync as read, writeFileSync as write } from "node:fs";
import { createCharacter } from "../build/helpers.mjs";
import { between, clamp, delta, digits, dot, lengths, rad, skeleton } from "./hand-model.mjs";
import { gesture } from "./hands.mjs";

const data = JSON.parse(read("checks/character.json")),
  a = createCharacter(data);
const bones = new Map(a.skeleton.bones.map((b) => [b.data.name, b]));
const actors = {
  thinking: ["chin", "rest"],
  working: ["keys", "keys"],
  "waiting-permission": ["rest", "open"],
  notification: ["rest", "wave"],
  error: ["heart", "rest"],
};
const precision = (x) => +x.toFixed(4);
const range = (arr) => [Math.min(...arr), Math.max(...arr)].map(precision);
const max = (arr) => +Math.max(...arr).toFixed(4);
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const stats = (arr) => {
  arr = arr.slice().sort((a, b) => a - b);
  return {
    mean: precision(sum(arr) / arr.length),
    p95: precision(arr[Math.floor(0.95 * arr.length)]),
    max: max(arr),
  };
};
const actions = {};
const dist = (p, q) => Math.hypot(...p.map((v, i) => v - q[i]));
const toScreen = (b, x, y) => [b.worldX + b.a * x + b.b * y, b.worldY + b.c * x + b.d * y];
const curve = (x, t) => {
  let k = 1;
  while (k < t.length - 1 && t[k][0] < x) k++;
  const [u, p] = t[k - 1],
    [v, q] = t[k];
  return p + ((q - p) * (x - u)) / (v - u);
};
// Closest points on two finite segments. Test a solid core for all
// digits beyond the webbing. The softer outer pads may touch, while
// projectively overlapping fingers must remain separate in depth.
function gap(a, b, c, d) {
  const v = delta(b, a),
    w = delta(d, c),
    z = delta(a, c);
  const vv = dot(v, v),
    vw = dot(v, w),
    ww = dot(w, w),
    vz = dot(v, z),
    wz = dot(w, z);
  const det = vv * ww - vw * vw;
  let s = det > 1e-9 ? clamp((vw * wz - ww * vz) / det) : 0;
  const t = clamp((vw * s + wz) / ww);
  s = clamp((vw * t - vz) / vv);
  return dist(between(a, b, s), between(c, d, t));
}
function clearance(chains) {
  let min = Infinity;
  for (const [i, a] of chains.entries())
    for (let j = 0; j < i; j++) {
      const b = chains[j];
      // From the PIP to the fingertip. The thumb starts at the MCP here.
      for (let p = 1; p < 3; p++)
        for (let q = 1; q < 3; q++) {
          min = Math.min(min, gap(a.pts[p], a.pts[p + 1], b.pts[q], b.pts[q + 1]) / (a.r + b.r));
        }
    }
  return min;
}
function inspect(spec) {
  const { id, total: T, enter: E, hold: H } = spec;
  const pose = actors[id] || ["rest", "rest"];
  const err = [],
    joined = [],
    lengthErr = [],
    speed = [],
    extent = [],
    xs = [],
    thumb = [],
    index = [],
    taps = [[], []];
  let n = 0,
    prev = null,
    coreGap = Infinity;
  const worst = { e: 0 };
  a.play(id, { loop: false, mix: 0 });
  // play() sets the clock. Pose the rig before sampling the first fingertip.
  a.update(0);
  const sampleRate = 120;
  for (let step = 0; step < Math.ceil(T * sampleRate); step++) {
    const t = step / sampleRate;
    if (step) a.update(1 / sampleRate);
    const h = a.bone("expression"),
      th = h.rotation * rad;
    const head = ([x, y]) => [
      166 + Math.cos(th) * (x - h.x) + Math.sin(th) * (y - h.y),
      213 + Math.sin(th) * (x - h.x) - Math.cos(th) * (y - h.y),
    ];
    const points = [];
    for (const [l, k] of [".r", ".l"].entries()) {
      const s = l ? 1 : -1,
        parent = bones.get("palm" + k);
      const ideal = skeleton(gesture(spec, pose[l], s, t));
      coreGap = Math.min(coreGap, clearance(ideal.chains));
      const tips = [];
      for (const [i, { pts }] of ideal.chains.entries()) {
        for (let j = 0; j < 3; j++) {
          const name = digits[i] + (j + 1) + k,
            b = bones.get(name);
          const start = [b.worldX, b.worldY],
            end = toScreen(b, b.data.length, 0);
          const project = ([x, y]) => toScreen(parent, y - 7, x * s);
          const d = Math.max(dist(start, project(pts[j])), dist(end, project(pts[j + 1])));
          if (d > worst.e) Object.assign(worst, { name, t, e: d });
          err.push(d);
          n++;
          if (j !== 2) {
            const next = bones.get(digits[i] + (j + 2) + k);
            joined.push(dist(end, toScreen(next, 0, 0)));
          }
          lengthErr.push(Math.abs(dist(pts[j + 1], pts[j]) - lengths[i][j]));
          if (j === 2) {
            tips.push(end);
            points.push(end);
          }
        }
      }
      if (id === "working" && t >= E && t <= E + H) {
        // Presses have to alternate at the fingers even after factoring
        // out the wrist translation and rotation.
        const height = ([x, y]) => (x - parent.worldX) * parent.a + (y - parent.worldY) * parent.c;
        taps[l].push(height(tips[3]) - height(tips[2]));
      }
      if (id === "thinking" && !l && t >= E && t <= E + H) {
        const chin = [
          [94, 268],
          [102, 268],
          [111, 280],
          [126, 285],
          [155, 290],
          [173, 291],
          [184, 290],
          [202, 283],
          [222, 273],
          [235, 265],
          [245, 252],
        ];
        for (const i of [3, 4]) {
          const [x, y] = toDrawing(...head(tips[i]));
          (i === 3 ? index : thumb).push(curve(x, chin) - y);
          if (i === 3) extent.push(dist(tips[3], tips[4]));
        }
      }
      if (
        ((id === "waiting-permission" && t >= E && t <= E + H) ||
          (id === "notification" && t > 0.79 && t < 2.0)) &&
        l
      ) {
        // Measure the digit order in the projected palm axes,
        // independent of which way the wrist is waving.
        const u = tips.map(
          ([x, y]) => (x - parent.worldX) * parent.b + (y - parent.worldY) * parent.d,
        );
        for (let j = 1; j < u.length; j++) xs.push(u[j] - u[j - 1]);
      }
    }
    if (prev) for (let j = 0; j < points.length; j++) speed.push(dist(points[j], prev[j]));
    prev = points;
  }
  const clip = {
    samples: Math.ceil(T * sampleRate),
    segments: n,
    minFingerSeparation: precision(coreGap),
    linkError: max(joined),
    spaceLengthError: max(lengthErr),
    projection: stats(err),
    peak: worst,
    tipStep: max(speed),
  };
  if (thumb.length)
    Object.assign(clip, { thumb: range(thumb), index: range(index), span: range(extent) });
  if (xs.length) clip.minPalmGap = Math.min(...xs);
  if (taps[0].length) clip.differential = taps.map((v) => max(v) - Math.min(...v));
  actions[id] = clip;
  console.log(
    id,
    JSON.stringify(clip, (k, v) => (typeof v === "number" ? precision(v) : v)),
  );
}
for (const s of data.catalog) inspect(s);
write(
  "checks/anatomy.json",
  JSON.stringify(actions, (k, v) => (typeof v === "number" ? +v.toFixed(6) : v), 2),
);
for (const [id, r] of Object.entries(actions)) {
  if (id === "idle") assert(r.tipStep < 1, "resting fingers jumped between samples");
  assert(r.minFingerSeparation > 0.65, id + " finger cores interpenetrate");
  assert(r.linkError < 0.0001 && r.spaceLengthError < 0.0001, id + " finger joint disconnected");
  assert(r.projection.max < 0.04, id + " projection failed to follow the articulated finger");
  if (r.minPalmGap !== undefined)
    assert(r.minPalmGap > 6, id + " finger ordering changed in a palm-forward gesture");
  if (r.thumb) {
    for (const bounds of [r.thumb, r.index])
      assert(bounds[0] > 11 && bounds[1] < 20, "thinking fingertip misses lower chin band");
    assert(r.span[0] > 30 && r.span[1] < 42, "thumb and index placement");
  }
  if (r.differential)
    assert(
      r.differential.every((v) => v > 1.2),
      "typing is moving the wrist alone",
    );
}
console.log(
  Object.values(actions).reduce((n, q) => n + q.segments, 0),
  "articulated phalanges sampled",
);
