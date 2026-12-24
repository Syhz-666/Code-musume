// Smooth the two painted sides of the joint together, in bone space.
// W is the wrist pivot, F the unit forearm axis, H the hand axis.
// A quadratic through W-R*F, W, W+R*H rounds the turn without a bulge
// on the opposite side. Its centre at the cut is W + R/4 * (H-F).
// The cross section rotates through the bisector at its full width.
// Both sides use exactly the same weights there, for every hand drawing.
const radius = 14;
const bevel = 40; // Last forearm section controlled by the elbow.
const start = 0.108;
const clamp = (x) => Math.min(1, Math.max(0, x));
const clean = (list) => list.filter(([, , , w]) => w > 1e-10);

// Ease in over the elbow's rim, then maintain a straight slope through
// the shaft. The two sides of the bevel must agree even in perspective.
export function shaftShare(d, length) {
  const t = clamp(d / length);
  return (t < start ? (t * t) / (2 * start) : t - start / 2) / (1 - start / 2);
}
export function foreBand(k, length, d, u) {
  if (d < bevel) return;
  const v = Math.min(0, d - length);
  // Distance v is negative on the forearm. Ease the axial shortening
  // into the shaft, leaving the carpal bend room when typing in depth.
  const t = clamp(1 + v / radius);
  const ease = clamp(1 + v / (length - bevel));
  const elbow = (1 - shaftShare(d, length)) * (1 - ease * ease);
  const shaft = 1 - elbow - 0.75 * t;
  const arc = (radius * t * t) / 4;
  return clean([
    ["elbowRim" + k, 0, 0, elbow],
    ["depth" + k, (v + elbow * length - arc) / shaft, (u * (1 - t)) / shaft, shaft],
    ["wrist" + k, radius * t, 0, 0.25 * t],
    ["carpus" + k, 0, 2 * u, 0.5 * t],
  ]);
}

export function palmBand(k, v, u, original) {
  if (v >= radius) return original;
  // Keep the common tangent independent of the projected palm scale.
  // Start that contribution with zero slope at the cut.
  const a = v / radius,
    t = 1 - a;
  const palm = a * a,
    hand = 0.25 * t + (a - palm);
  const arc = (radius * t * t) / 4;
  const ring = clean([
    ["depth" + k, -radius * t, 0, 0.25 * t],
    ["wrist" + k, (v * (1 - palm) + arc) / hand, (u * (a - palm)) / hand, hand],
    ["carpus" + k, 0, 2 * u, 0.5 * t],
    ["palm" + k, v - 7, u, palm],
  ]);
  if (v <= 6) return ring;
  // Fade the finger roots in where they already influence the palm.
  const q = (v - 6) / (radius - 6),
    fade = q * q * (3 - 2 * q);
  const merge = new Map();
  for (const [rows, gain] of [
    [ring, 1 - fade],
    [original, fade],
  ]) {
    for (const [bone, x, y, w] of rows) {
      const a = merge.get(bone) ?? [0, 0, 0],
        p = gain * w;
      if (p === 0) continue;
      merge.set(bone, [a[0] + x * p, a[1] + y * p, a[2] + p]);
    }
  }
  return Array.from(merge, ([bone, [x, y, w]]) => [bone, x / w, y / w, w]);
}
