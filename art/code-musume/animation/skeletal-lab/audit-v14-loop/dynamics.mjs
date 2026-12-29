import assert from "node:assert/strict";
import {
  data,
  delta,
  diff,
  dist,
  fullPose,
  gap,
  integrity,
  meshgap,
  player,
  pose,
  sample,
  screen,
  spec,
  vmax,
  whole,
  write,
} from "./common.mjs";

integrity();
const rest = whole(spec[0], 0);
function take(s, t) {
  player.seek(s.id, t);
  return fullPose();
}
const step = (a, b, c, d) => diff(delta(b, a), delta(d, c));
function derivatives(s, start, end, dt) {
  const a = take(s, end - dt),
    b = take(s, end),
    c = take(s, start),
    d = take(s, start + dt);
  const v = step(a, b, c, d),
    m = diff(a, b),
    n = diff(c, d);
  const index = v.part;
  const before = delta(b, a)[index] || [0, 0],
    after = delta(d, c)[index] || [0, 0];
  return { dt, in: m, out: n, change: v, extreme: [before, after], perSec: v.d / dt };
}
function section(s, start, end) {
  const left = whole(s, end),
    right = whole(s, start),
    join = gap(left, right);
  const frame = 1 / 60;
  const pre = whole(s, end - frame),
    post = whole(s, start + frame);
  const tri = { enter: meshgap(pre, left, true), leave: meshgap(right, post, true) };
  const ds = [1 / 60, 1 / 120, 1 / 600, 1 / 3000].map((dt) => derivatives(s, start, end, dt));
  const nearby = [];
  const span = Math.min(0.4, (end - start) * 0.44);
  const count = Math.floor(span / frame);
  for (let j = -count; j <= count; j++)
    nearby.push(take(s, j < 0 ? end + j * frame : start + j * frame));
  const steps = nearby.slice(1).map((x, i) => diff(nearby[i], x));
  const acc = nearby.slice(2).map((x, i) => step(nearby[i], nearby[i + 1], nearby[i + 1], x));
  const crossed = [];
  for (const rate of [24, 30, 60, 90, 120, 144]) {
    const at = [];
    for (let i = 0; i <= 16; i++) {
      const a = take(s, end - i / (16 * rate)),
        b = take(s, start + (16 - i) / (16 * rate));
      at.push({ ...diff(a, b), phase: i / 16 });
    }
    crossed.push({ rate, ...vmax(at) });
  }
  const repeat = !s.once && start === s.enter && end === s.enter + s.hold ? "hold" : "full";
  console.log(
    s.id,
    repeat,
    "mesh",
    join.mesh.d,
    "step",
    ...ds
      .slice(0, 1)
      .flatMap((q) => [q.in.d, q.out.d])
      .map((x) => +x.toFixed(3)),
    "dV/s",
    ds.map((q) => +q.perSec.toFixed(2)),
    ds.at(-1).change.part,
    "cross60",
    crossed[2].px.toFixed(4),
    "px",
  );
  assert(join.bones < 1e-5 && join.slots < 1e-5 && join.mesh.d < 0.0001);
  return {
    start,
    end,
    join,
    tri,
    derivatives: ds,
    steps,
    acc,
    crossed,
    maximumNeighbour: vmax(steps),
    nearbyAcceleration: vmax(acc),
  };
}
const result = {};
for (const s of spec) {
  const first = gap(rest, whole(s, 0)),
    last = gap(rest, whole(s, s.total));
  const full = section(s, 0, s.total);
  const loop = s.once ? null : s.enter ? section(s, s.enter, s.enter + s.hold) : full;
  const boundaries = {};
  if (s.enter)
    for (const p of [s.enter, s.enter + s.hold])
      boundaries[p] = [1 / 60, 1 / 120, 1 / 600].map((dt) => derivatives(s, p, p, dt));
  result[s.id] = { first, last, full, loop, boundaries };
}
write("dynamics.json", result);
