// Measured extremes of the two cuffs and the smaller intervening presses.
// Use one phase clock for the finger curls, wrist and shoulder. Durations of
// the beats differ in the original. Keep the long pair at ~2.3 and ~2.7 s.
const accents = [
  0.852, 1.018, 1.166, 1.349, 1.672, 1.849, 1.992, 2.146, 2.346, 2.681, 2.965, 3.127, 3.289, 3.478,
  3.783, 4.093,
];
export function keyBeats({ enter: E, hold: H }) {
  const edges = [E, ...accents, E + H];
  return edges.flatMap((t, i) => {
    if (i === 0) return [[t, 0]];
    if (i === edges.length - 1) return [[t, 1]];
    const f = (2 * i - 1) / 32;
    if (i === 1) return [[t, f]];
    return [
      [(t + edges[i - 1]) * 0.5, f - 1 / 32],
      [t, f],
    ];
  });
}
export function keyPhase(spec, t) {
  const E = spec.enter,
    F = E + spec.hold;
  if (t <= E) return 0;
  if (t >= F) return 1;
  const a = keyBeats(spec);
  const i = a.findIndex((k) => k[0] >= t),
    [l, x] = a[i - 1],
    [r, y] = a[i];
  // Monotone Hermite over adjacent half-beats, including the wrap.
  const f = (t - l) / (r - l),
    g = 1 - f;
  const slope = (i) => {
    if (!i || i === a.length - 1) return 1 / spec.hold;
    return (a[i + 1][1] - a[i - 1][1]) / (a[i + 1][0] - a[i - 1][0]);
  };
  return x + (y - x) * f * f * (3 - 2 * f) + (r - l) * g * f * (g * slope(i - 1) - f * slope(i));
}
