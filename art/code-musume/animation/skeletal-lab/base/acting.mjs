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
  for (const [k, s] of sides) {
    const opacity = (name, shut, fn) => {
      doc.slots.find((s) => s.id === name + k).color = [1, 1, 1, fn(0)];
      a.slots[name + k] = { rgba: shut.map(([time, v]) => ({ time, value: [1, 1, 1, fn(v)] })) };
    };
    const shut = eyeActing(spec, { s, k, move, add, smooth, opacity });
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
    const focus = emotion(1),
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
  const lip = happy
    ? [
        [0, 0],
        [0.62, 0],
        [0.702, 0.47],
        [0.797, 0.94],
        [0.982, 1],
        [1.32, 1],
        [1.575, 0.93],
        [1.68, 0.63],
        [1.789, 0.0],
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
  const width = oops
    ? 0.349
    : sleep
      ? 0.57
      : happy
        ? 1.073
        : work
          ? 0.93
          : think
            ? 1.01
            : ask
              ? 0.96
              : 1;
  const corners = oops
    ? -1.225
    : happy
      ? -0.818
      : work
        ? 0.26
        : sleep
          ? -0.39
          : ask
            ? 0.19
            : think
              ? 0.08
              : 0;
  const lipP = add(morph, (v) => [
    v * (happy ? -2.84 : 0),
    v * (oops ? -1 : work ? -1.4 : happy ? 0.26 : 0),
  ]);
  move("smile", lipP);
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
  line(
    "smile",
    "scalex",
    narrow.map(([t, v]) => [t, mix(1, width, v)]),
  );
  move(
    "jaw",
    add(lip, (v) => [0, -17 * v]),
  );
  move(
    "corners",
    add(happy ? lip : lipBend, (v) => [0, 11 * corners * v]),
  );
  // A short mouth needs less height difference between the ends of the
  // stroke. Compensate for the pose of the head as the corners contract.
  if (oops)
    turn(
      "smile",
      morph.map(([t, v]) => [t, -15.84 * v ** 1.67]),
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
    morph.map(([t, v]) => [t, mix(0.81, sleep ? 0.46 : oops ? 0.89 : happy ? 0.85 : 0.85, v)]),
  );
  return posture;
}
