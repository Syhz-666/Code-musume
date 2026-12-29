import { animateGrin, mouthPose } from "./expressions.mjs";
import { eyeActing } from "./eyes.mjs";
import { animatePosture } from "./posture.mjs";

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
export function animateFace(spec, a, rig) {
  const { id, total: T, enter: E, hold: H, exit: X } = spec,
    F = E + H;
  const work = id === "working",
    sleep = id === "sleeping",
    oops = id === "error",
    ask = id === "waiting-permission",
    think = id === "thinking",
    wave = id === "notification",
    happy = id === "done",
    idle = id === "idle";
  const { sides, doc } = rig;
  const line = (name, prop, arr) => motion(a, name, prop, arr);
  const move = (name, arr) => line(name, "translate", arr);
  const turn = (name, arr) => line(name, "rotate", arr);
  const posture = animatePosture(spec, a, rig, { motion, smooth });
  // The problem gesture has a very short hesitation before the hand
  // reaches its final position. Its 33 entry samples run backwards at
  // 60 Hz on exit. Do not stretch the smile change across the whole arm lift.
  const worry = (keys) => [
    ...keys,
    [E, 1],
    [F, 1],
    ...keys
      .slice()
      .reverse()
      .map(([t, v]) => [F + (32 - t * 24) / 60, v]),
    [T, 0],
  ];
  const emotion = (full, zero = 0) =>
    happy
      ? [
          [0, zero],
          [0.35, mix(zero, full, 0.5)],
          [0.732, full],
          [1.556, full],
          [2.18, zero],
          [T, zero],
        ]
      : wave
        ? [
            [0, zero],
            [0.54, full],
            [1.93, full],
            [2.56, zero],
            [T, zero],
          ]
        : idle
          ? [
              [0, zero],
              [T, zero],
            ]
          : oops
            ? worry([
                [0, 0],
                [0.19, 0.07],
                [0.335, 0.46],
                [0.543, 0.72],
                [1.05, 0.92],
              ]).map(([t, v]) => [t, mix(zero, full, v)])
            : [
                [0, zero],
                [E * 0.19, zero],
                [E, full],
                [F, full],
                [F + X * 0.91, zero],
                [T, zero],
              ];
  const add = (a, fn) => a.map(([t, v]) => [t, ...fn(v, t)]);
  const sights = [];
  for (const [k, s] of sides) {
    const opacity = (name, shut, fn) => {
      doc.slots.find((s) => s.id === name + k).color = [1, 1, 1, fn(0)];
      a.slots[name + k] = { rgba: shut.map(([time, v]) => ({ time, value: [1, 1, 1, fn(v)] })) };
    };
    const { shut, gaze } = eyeActing(spec, { s, k, move, add, smooth, opacity });
    sights.push(gaze);
    // Register the coloured bounce against the eye turn, not the head
    // angle. Blank endpoints keep a shared neutral palette across clips.
    const bounce = think
      ? [
          [0, 0],
          [E, 0],
          [1.52, 0.03],
          [1.83, 0.36],
          [2.28, 0.78],
          [2.85, 0.94],
          [3.55, 1],
          [4.54, 0.89],
          [4.83, 0.28],
          [5.3, 0],
          [F, 0],
          [T, 0],
        ]
      : happy
        ? [
            [0, 0],
            [0.25, 0.25],
            [0.62, 0.73],
            [0.91, 1],
            [1.46, 0.98],
            [1.73, 0.84],
            [2.22, 0.16],
            [T, 0],
          ]
        : [
            [0, 0],
            [T, 0],
          ];
    const rgb = think ? [1, 0.53, 0.73] : [0.61, 0.91, 0.86];
    a.slots["reflection" + k] = {
      rgba: bounce.map(([time, v]) => ({
        time,
        value: [...rgb.map((c) => mix(1, c, Math.min(1, v * 4))), v * (think ? 0.423 : 0.331)],
      })),
    };
    doc.slots.find((slot) => slot.id === "reflection" + k).color = [1, 1, 1, 0];
    const natural = emotion(
      happy
        ? 0.172
        : think
          ? 0.128
          : work
            ? 0.068
            : wave
              ? 0.11
              : oops
                ? 0.083
                : ask
                  ? 0.091
                  : sleep
                    ? 0.024
                    : 0.08,
      0.08,
    );
    const toneKeys = [...new Set([...shut, ...natural].map((x) => x[0]))].sort((a, b) => a - b);
    a.slots["cheek" + k] = {
      rgba: toneKeys.map((time) => ({
        time,
        value: [
          1,
          1,
          1,
          smooth(natural, time)[0] + (idle ? 0.105 : think ? 0.033 : 0.012) * smooth(shut, time)[0],
        ],
      })),
    };
    const focus = happy
        ? [
            [0, 0],
            [0.23, 0.5],
            [0.51, 1.14],
            [0.71, 0.93],
            [0.91, 0.74],
            [1.39, 0.77],
            [1.69, 0.89],
            [1.95, 0.46],
            [2.28, 0.02],
            [T, 0],
          ]
        : emotion(1),
      isR = s < 0;
    const brow = oops
      ? 3.1
      : think
        ? isR
          ? 1.4
          : 2.8
        : work
          ? -1.3
          : ask
            ? 1.44
            : happy
              ? -1.33
              : wave
                ? 2.08
                : sleep
                  ? -1.5
                  : 0.2;
    const rotate = oops ? -s * 7.4 : think ? -s * 2 : work ? s * 1.55 : happy ? -s * 2.14 : 0;
    move(
      "brow" + k,
      add(focus, (v) => [0, brow * v]),
    );
    turn(
      "brow" + k,
      focus.map(([t, v]) => [t, v * rotate]),
    );
  }
  // Extract the common direction from the two PNG tracks. The fringe,
  // asymmetrical lids and highlights still follow their own drawings.
  const gaze = sights[0].map(([t, x, y], n) => {
    const [time, u, v] = sights[1][n];
    if (time !== t) throw Error("Unpaired gaze keys in " + id);
    return [t, (x + u) / 2, (y + v) / 2];
  });
  for (const [k] of sides) motion(a, "iris" + k, "translate", gaze, spec.exit ? spec : undefined);
  if (think) {
    // Measured from the two lower iris reflections, relative to the
    // common line of sight. The nearer eye catches the change first.
    const projection = [
      [0, 1, 1],
      [0.72, 1, 1],
      [E, 1, 1.09],
      [E + 0.12, 1, 1.09],
      [1.52, 0.96, 1.073],
      [1.65, 0.887, 1.12],
      [1.77, 0.887, 1.097],
      [1.91, 0.98, 1.12],
      [2.02, 0.967, 1],
      [2.22, 0.978, 0.974],
      [2.8, 1.12, 1],
      [3.12, 1.08, 1],
      [3.55, 1.14, 0.96],
      [4.12, 1.1, 1],
      [4.54, 1.053, 1],
      [4.79, 1, 1],
      [5.43, 0.98, 1.12],
      [5.68, 0.975, 1.138],
      [5.87, 0.99, 1.16],
      [F - 0.12, 1, 1.09],
      [F, 1, 1.09],
      [T, 1, 1],
    ];
    for (const [k, s] of sides)
      motion(
        a,
        "pigment" + k,
        "scaley",
        projection.map(([t, r, l]) => [t, s < 0 ? r : l]),
        spec,
      );
  }
  const lip = happy
    ? [
        [0, 0],
        // A little opening is already visible at 15/24 s in the PNG.
        // Keep the full smile and the last partially open frame at 42/24 s.
        [0.56, 0],
        [0.633, 0.282],
        [0.672, 0.325],
        [0.709, 0.59],
        [0.797, 0.94],
        [0.982, 1],
        [1.32, 1],
        [1.575, 0.93],
        [1.671, 0.7],
        [1.708, 0.61],
        [1.761, 0.22],
        [1.792, 0.187],
        [1.846, 0.0],
        [T, 0],
      ]
    : emotion(0);
  const morph = oops
    ? worry([
        [0, 0],
        [0.254, 0],
        [0.318, 0.081],
        [0.351, 0.19],
        [0.385, 0.607],
        [0.417, 0.86],
        [0.483, 0.865],
        [0.551, 0.997],
        [0.636, 1],
        [0.839, 0.99],
        [1.19, 1],
      ])
    : emotion(1);
  // On the sleep loop the lips settle after the eyelids close, relax
  // slightly as the head rises and recover before the eyes open.
  const resting = (keys) => [[0, 0], ...keys, [T, 0]];
  const lipBend = sleep
    ? resting([
        [0.29, 0.13],
        [E, 0.49],
        [1.16, 0.52],
        [1.75, 0.69],
        [2.34, 1],
        [3.31, 0.83],
        [4.03, 0.98],
        [F, 0.49],
        [4.69, 0.16],
      ])
    : oops
      ? worry([
          [0, 0],
          [0.234, 0],
          [0.33, 0.203],
          [0.417, 0.49],
          [0.477, 0.595],
          [0.55, 0.822],
          [0.672, 0.86],
          [0.9, 0.923],
          [1.235, 1],
        ])
      : morph;
  const { width, corners, x, y, alpha } = mouthPose(id);
  if (happy) animateGrin(lip, { smooth, move, turn, line });
  else
    move(
      "smile",
      add(morph, (v) => [x * v, y * v]),
    );
  const narrow = sleep
    ? resting([
        [0.27, 0.136],
        [0.322, 0.17],
        [0.413, 0.55],
        [0.512, 0.57],
        [0.585, 0.634],
        [E, 0.646],
        [1.004, 0.85],
        [1.706, 0.862],
        [2.338, 1],
        [3.413, 0.913],
        [4.049, 0.99],
        [F, 0.646],
        [4.68, 0.31],
      ])
    : morph;
  if (!happy)
    line(
      "smile",
      "scalex",
      narrow.map(([t, v]) => [t, mix(1, width, v)]),
    );
  move(
    "jaw",
    add(lip, (v) => [0, -17 * v]),
  );
  if (!happy)
    move(
      "corners",
      add(lipBend, (v) => [0, 11 * corners * v]),
    );
  // A short mouth needs less height difference between the ends of the
  // stroke. Compensate for the pose of the head as the corners contract.
  if (oops)
    turn(
      "smile",
      morph.map(([t, v]) => [t, -11.5 * v ** 1.67]),
    );
  if (sleep)
    turn(
      "smile",
      resting([
        [0.34, -4.43],
        [E, -7.43],
        [1.33, -8.02],
        [2.31, -6.94],
        [3.53, -5.64],
        [F, -7.43],
        [4.69, -4.35],
      ]),
    );
  const opa = (slot, times, rgb = [1, 1, 1]) => {
    doc.slots.find((s) => s.id === slot).color = [...rgb, times[0][1]];
    a.slots[slot] = { rgba: times.map(([time, v]) => ({ time, value: [...rgb, v] })) };
  };
  opa(
    "lip-edge",
    lip.map(([t, v]) => [t, 0.8 * (1 - Math.min(1, 3 * v))]),
  );
  opa(
    "inner-lip",
    lip.map(([t, v]) => [t, Math.min(1, v * 3)]),
  );
  opa(
    "lip-rim",
    lip.map(([t, v]) => [t, v * 0.8]),
  );
  opa(
    "lip-line",
    morph.map(([t, v]) => [t, mix(0.72, alpha, v)]),
  );
  return posture;
}
