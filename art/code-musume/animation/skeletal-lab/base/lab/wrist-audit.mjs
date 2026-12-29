// Inspect the deformed skin as well as the bone angles. A perfectly
// welded seam can still hide an S bend or an almost folded inner edge.
import assert from "node:assert/strict";

const rad = Math.PI / 180;
const delta = (a, b) => ((a - b + 540) % 360) - 180;
const length = Math.hypot(27, 69);
const cache = new WeakMap();

// Resolve the same three material lines on the forearm and on every
// interchangeable palm. The UV grid fans out from the narrow wrist, so
// walking a fixed vertex column would report the fan itself as a twist.
function stations(m, palm) {
  if (cache.has(m)) return cache.get(m);
  const levels = [...new Set(m.uvs.filter((_, i) => i % 2))].sort((a, b) => (palm ? b - a : a - b));
  const last = levels.length - 1;
  const rows = new Map();
  for (const [i, weights] of m.weights.entries()) {
    const j = levels.indexOf(m.uvs[2 * i + 1]);
    const v = palm ? j * 2 : ((j - last) * length) / last;
    if (palm ? j < 1 || j > 3 : v < -21) continue;
    // In a straight, unit scale bind all contributing bones share
    // their transverse axis. The weighted lateral offset is material u.
    const u = weights.reduce((r, [, , y, w]) => r + y * w, 0);
    if (!rows.has(v)) rows.set(v, []);
    rows.get(v).push({ idx: 2 * i, u });
  }
  const result = Array.from(rows, ([v, cols]) => {
    cols.sort((a, b) => a.u - b.u);
    assert.equal(cols.length, 23);
    return {
      v,
      lines: [-8, 0, 8].map((u) => {
        const j = cols.findIndex((p) => p.u >= u);
        assert(j > 0, m.name + " narrow section");
        const a = cols[j - 1],
          b = cols[j];
        return [a.idx, b.idx, (u - a.u) / (b.u - a.u)];
      }),
    };
  }).sort((a, b) => a.v - b.v);
  assert.equal(result.length, palm ? 3 : 15);
  cache.set(m, result);
  return result;
}

export function inspectWrist(actor, k, fore, hand, view) {
  const defs = actor.data.skeleton.skins[0].attachments;
  const F = actor.bone("forearm" + k),
    H = actor.bone("palm" + k);
  const bend = delta(H.rotation, F.rotation);
  const result = { bend, widthError: 0, crease: 0, shear: 0, minStep: Infinity, maxStep: 0 };
  let last, previous;
  for (const [mesh, positions, palm] of [
    [defs["fore" + k]["fore" + k], fore, false],
    [defs["hand" + k][view], hand, true],
  ]) {
    for (const { v, lines } of stations(mesh, palm)) {
      const points = lines.map(([a, b, t]) =>
        [0, 1].map((d) => positions[a + d] * (1 - t) + positions[b + d] * t),
      );
      const dx = points[2][0] - points[0][0],
        dy = points[2][1] - points[0][1];
      const width = Math.hypot(dx, dy);
      const axis = Math.atan2(-dx, dy) / rad;
      result.widthError = Math.max(result.widthError, Math.abs(width / 16 - 1));
      if (v === 0) result.rollError = Math.abs(delta(axis, F.rotation + bend / 2));
      if (last) {
        const mean = last.axis + delta(axis, last.axis) / 2;
        for (const [i, [x, y]] of points.entries()) {
          const a = x - last.points[i][0],
            b = y - last.points[i][1];
          const step = (a * Math.cos(mean * rad) + b * Math.sin(mean * rad)) / (v - last.v);
          result.minStep = Math.min(result.minStep, step);
          result.maxStep = Math.max(result.maxStep, step);
          if (i !== 1) continue;
          const heading = Math.atan2(b, a) / rad;
          result.shear = Math.max(result.shear, Math.abs(delta(heading, mean)));
          if (previous != null)
            result.crease = Math.max(result.crease, Math.abs(delta(heading, previous)));
          previous = heading;
        }
      }
      last = { v, points, axis };
    }
  }
  return result;
}

export function recordWrist(report, k, sample, frame) {
  report[k] ??= {};
  const stats = report[k];
  for (const [metric, value] of Object.entries(sample)) {
    assert(Number.isFinite(value), k + " invalid " + metric);
    const current = stats[metric]?.value;
    if (
      current == null ||
      (metric === "minStep" ? value < current : Math.abs(value) > Math.abs(current))
    )
      stats[metric] = { value, frame };
  }
}

// Limits apply to this character in drawing units, with angles in degrees.
// They also apply when entering one gesture is interrupted by another.
export function checkWrists(label, profile) {
  for (const k of [".l", ".r"]) {
    const w = profile[k],
      name = label + k;
    assert(Math.abs(w.bend.value) < 25, name + " wrist overbend");
    assert(w.rollError.value < 0.05, name + " misaligned carpus");
    assert(w.widthError.value < 0.06, name + " wrist width");
    assert(w.minStep.value > 0.34 && w.maxStep.value < 1.2, name + " compressed or stretched skin");
    assert(w.crease.value < 3 && w.shear.value < 3, name + " crooked wrist tangent");
  }
}
