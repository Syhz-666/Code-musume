const mix = (a, b, t) => a + (b - a) * t;
const round = (t) => +t.toFixed(9);
const tangent = (a, i, j, loop) => {
  const q = a[i];
  let p = a[i - 1],
    r = a[i + 1],
    t = q[0];
  if (loop && (round(t) === round(loop.enter) || round(t) === round(loop.enter + loop.hold))) {
    // Both ends of a held gesture must see the same two neighbours.
    // A sleeping wrist reaches the bottom of its swing at this seam.
    if (loop.id === "sleeping") return 0;
    const first = a.findIndex((v) => round(v[0]) === round(loop.enter));
    const last = a.findIndex((v) => round(v[0]) === round(loop.enter + loop.hold));
    p = a[last - 1];
    r = a[first + 1];
    t = loop.enter;
    p = [p[0] - loop.hold, ...p.slice(1)];
  }
  if (!p || !r) return 0;
  const left = (q[j] - p[j]) / (t - p[0]),
    right = (r[j] - q[j]) / (r[0] - t);
  return left * right <= 0 ? 0 : (2 * left * right) / (left + right);
};
export function smooth(a, t, loop) {
  const i = a.findIndex((p) => p[0] >= t);
  if (i < 1) return (i < 0 ? a.at(-1) : a[0]).slice(1);
  const p = a[i - 1],
    q = a[i],
    dt = q[0] - p[0],
    u = (t - p[0]) / dt;
  return q.slice(1).map((_, j) => {
    const m = j + 1;
    return (
      mix(p[m], q[m], u * u * (3 - 2 * u)) +
      dt * u * (1 - u) * ((1 - u) * tangent(a, i - 1, m, loop) - u * tangent(a, i, m, loop))
    );
  });
}
export function motion(a, id, prop, points, loop) {
  const dedup = new Map(points.map(([t, ...v]) => [round(t), [round(t), ...v]]));
  const arr = [...dedup.values()].sort((l, r) => l[0] - r[0]);
  // The runtime samples each cubic with ten straight edges. Split off
  // a short segment next to a loop boundary, keeping the same polynomial.
  // Otherwise the first edge of a long relaxed swing is visibly too fast.
  const edge = (t) => loop && (t === round(loop.enter) || t === round(loop.enter + loop.hold));
  const knots = [];
  for (let i = 0; i < arr.length; i++) {
    const [time, ...value] = arr[i],
      q = arr[i + 1];
    const slope = value.map((_, j) => tangent(arr, i, j + 1, loop));
    knots.push({ time, value, slope });
    if (!q || (!edge(time) && !edge(q[0]))) continue;
    const dt = q[0] - time,
      pad = Math.min(dt / 3, 1 / 60);
    const split = round(edge(time) ? time + pad : q[0] - pad),
      u = (split - time) / dt;
    const velocity = value.map(
      (v, j) =>
        (6 * u * (1 - u) * (q[j + 1] - v)) / dt +
        (1 - u) * (1 - 3 * u) * slope[j] +
        u * (3 * u - 2) * tangent(arr, i + 1, j + 1, loop),
    );
    knots.push({ time: split, value: smooth(arr, split, loop), slope: velocity });
  }
  const keys = knots.map(({ time, value, slope }, i) => {
    const q = knots[i + 1];
    if (!q) return { time, value };
    const curve = value.flatMap((v, j) => {
      const d = q.value[j] - v,
        f = d === 0 ? 0 : (q.time - time) / (3 * d);
      return [1 / 3, slope[j] * f, 2 / 3, 1 - q.slope[j] * f];
    });
    return { time, value, curve };
  });
  a.bones[id] ??= {};
  a.bones[id][prop] = keys;
}
