import { fitGesture, openPalms } from "../base/retarget.mjs";

const lid =
  /^(arc-out|arc-crest|arc-in|lid|lower|lash-depth|wing|glint|canthus|fan|flick|crease|crease-glow)\./;
const clamp = (u) => Math.min(1, Math.max(0, u));
const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));

// Use an entire coordinated set of lash, eyelid, crease and highlight
// curves. A happy closed arc differs from a sleepy one even at the same
// amount of closure. Source windows come from the shared rig in seconds.
// Performance windows are in the original Claude atlas's frame numbers.
function expressions(clip, specs) {
  const clock = (id, n) => specs[id].rigTime(specs[id].frameTime(n));
  const curves = (name) => {
    const take = clip(name);
    const result = [];
    for (const group of ["bones", "slots"])
      for (const [key, channels] of Object.entries(take[group])) {
        if (!lid.test(key)) continue;
        for (const [prop, keys] of Object.entries(channels))
          result.push({ group, key, prop, keys });
      }
    return result;
  };
  const sources = {
    happy: [curves("idle"), [3.207, 3.552, 3.748, 4.147]],
    soft: [curves("waiting-permission"), [1.858, 2.19, 2.346, 2.647]],
    chin: [curves("thinking"), [4.591, 4.93, 5.214, 5.65]],
  };
  function blink(id, kind, windows) {
    const [channels, marks] = sources[kind];
    const take = clip(id);
    for (const { group, key, prop, keys } of channels) {
      const target = take[group][key];
      const neutral = target[prop][0].value;
      const frames = [{ time: 0, value: neutral }];
      for (const [a, b, c, d] of windows) {
        const at = [a, b, c, d];
        for (const k of keys) {
          if (k.time < marks[0] || k.time > marks[3]) continue;
          const i = k.time < marks[1] ? 0 : k.time < marks[2] ? 1 : 2;
          const t = (k.time - marks[i]) / (marks[i + 1] - marks[i]);
          const edge = k.time === marks[0] || k.time === marks[3];
          const value = edge ? neutral : k.value;
          const smile = kind === "happy" && key.startsWith("arc-crest.") && prop === "translate";
          frames.push({
            ...k,
            time: clock(id, at[i] + t * (at[i + 1] - at[i])),
            value: smile ? [value[0], value[1] + 22 * ease((value[1] - 25) / 22)] : value,
          });
        }
      }
      frames.push({ time: take.duration, value: neutral });
      target[prop] = frames;
    }
  }
  blink("idle", "soft", [[117, 123, 137, 145]]);
  blink("thinking", "chin", [[58, 62, 66.3, 70.3]]);
  blink("waiting-permission", "soft", [[66, 69.5, 72, 76]]);
  blink("done", "happy", [
    [9, 12, 15, 17.5],
    [53, 55.8, 57.5, 60.5],
  ]);
  // Keep the upward glance after the relocated blink. Discard the old
  // downward saccade, which used to be hidden by the original eyelid.
  for (const side of [".l", ".r"]) {
    for (const [id, low, high] of [
      ["thinking", 4.591, 5.65],
      ["waiting-permission", 1.858, 2.647],
    ]) {
      const iris = clip(id).bones["iris" + side];
      iris.translate = iris.translate.filter((k) => k.time <= low || k.time >= high);
      iris.translate.find((k) => k.time === low).curve = [1 / 3, 0, 2 / 3, 1, 1 / 3, 0, 2 / 3, 1];
    }
  }
  // The hand is moving forward during the half-blink, then rising with
  // the eyes open. Keep the small downward gaze through every keystroke.
  function dip(id, marks) {
    for (const { group, key, prop, keys } of curves("sleeping")) {
      const take = clip(id);
      const samples = new Map(keys.map((k) => [k.time, k.value]));
      take[group][key][prop] = [
        { time: 0, value: samples.get(0) },
        ...marks.map(([n, source]) => ({ time: clock(id, n), value: samples.get(source) })),
        { time: take.duration, value: samples.get(0) },
      ];
    }
  }
  dip("working", [
    [6, 0.071],
    [11, 0.131],
    [12, 0.201],
    [13, 0.416],
    [14, 0.469],
    [15, 0.328],
    [17, 0.201],
    [22, 0.131],
    [30, 0.131],
    [64, 0.131],
    [93, 0.131],
    [109, 0.131],
    [120, 0.201],
    [123, 0.328],
    [124, 0.469],
    [125, 0.416],
    [126, 0.201],
    [128, 0.131],
    [133, 0.071],
  ]);
  dip("error", [
    [1, 0.071],
    [3, 0.216],
    [4, 0.333],
    [6, 0.201],
    [10, 0.131],
    [50, 0.131],
    [91, 0.131],
    [130, 0.131],
    [134, 0.201],
    [136, 0.333],
    [137, 0.216],
    [140, 0.071],
  ]);
  const done = clip("done");
  const worry = clip("error").bones.smile;
  for (const k of worry.scalex) k.value[0] += 0.17 * (1 - k.value[0]);
  for (const k of worry.rotate) k.value[0] *= 0.28;
  for (const side of [".r", ".l"]) {
    for (const k of clip("working").bones["iris" + side].translate)
      k.value[1] += 0.32 * Math.min(0, k.value[1]);
  }
  for (const k of done.bones.smile.scalex) k.value[0] = 1 + 4 * (k.value[0] - 1);
  for (const k of done.bones.jaw.translate) k.value[1] *= 1.36;
  for (const k of done.bones.smile.translate)
    k.value[1] +=
      4.6 *
      ease((k.value[1] + 2) / 3) *
      ease((k.time - 0.56) / 0.27) *
      ease((1.846 - k.time) / 0.27);
  for (const k of clip("sleeping").bones.smile.scalex) k.value[0] **= 2.3;
  for (const k of clip("sleeping").bones.corners.translate)
    k.value[1] -= 4.4 * ease(-k.value[1] / 2.43);
  for (const id of ["working", "thinking"]) {
    const { smile, corners } = clip(id).bones;
    const quiet = id === "thinking";
    const weight = (k) => clamp(k.value[1] / (quiet ? 0.66 : 3.41));
    smile.scalex = corners.translate.map((k) => ({
      time: k.time,
      value: [1 - (quiet ? 0.5 : 0.24) * weight(k)],
      curve: k.curve?.slice(4),
    }));
    for (const k of corners.translate) k.value[1] = -(quiet ? 5.5 : 3) * weight(k);
  }
}

// A hand coming towards the camera travels a much shorter distance
// on screen than a hand sweeping across the body. Keep independent
// projected lengths for the two links and an independent carpal angle.
// Rows pair the outward and return keys, then give angles from vertical
// (positive outwards), upper/forearm length and apparent palm depth.
const chinLift = [
  [0.764, 6.644, 20, 32, 46, 0.91, 0.94, 1],
  [0.832, 6.584, 29, 16, 29, 0.91, 0.68, 0.85],
  [0.889, 6.537, 35, -27, -8, 0.92, 0.395, 0.64],
  [0.936, 6.49, 34, -80, -54, 0.92, 0.362, 0.67],
  [0.981, 6.45, 30, -125, -96, 0.894, 0.535, 0.78],
  [1.021, 6.414, 24, -149, -121, 0.849, 0.72, 0.9],
  [1.065, 6.383, 20, -146, -122, 0.76, 0.873, 0.95],
  [1.099, 6.355, 17, -144, -120, 0.715, 0.955, 1],
];
const deskLift = [
  [0.33, 4.756, 24, 35, 49, 0.91, 0.97, 1],
  [0.373, 4.69, 29, 38, 50, 0.92, 0.87, 0.94],
  [0.429, 4.626, 31, 25, 20, 0.917, 0.55, 0.73],
  [0.502, 4.546, 33, -31, -42, 0.894, 0.302, 0.66],
  [0.617, 4.477, 33, -64, -78, 0.88, 0.491, 0.9],
];

// Additional elbow flexion (viewer left, right) at the shared typing keys.
// Keep the original finger work. Let the wrist take up some of the rotation
// on each downstroke, so the fingers do not sweep through a wide arc.
const strikes = [
  [0.852, -1, 0],
  [0.935, -1, 1],
  [1.018, -2.8, 3],
  [1.092, 0.6, 2.5],
  [1.166, 3, -1.9],
  [1.258, 0, 0.5],
  [1.349, 0, -0.8],
  [1.51, 3.5, 2.5],
  [1.672, -2, -1.3],
  [1.76, -6, -0.3],
  [1.849, -6.8, 3],
  [1.921, -1.8, 1],
  [1.992, 2.6, 1],
  [2.069, 3.4, 0],
  [2.146, 2.8, 0],
  [2.246, 4, -6],
  [2.346, -1, -7],
  [2.514, 3.5, 0],
  [2.681, -1, -4],
  [2.823, 2.7, -1],
  [2.965, 4.5, 3],
  [3.046, 2, 3],
  [3.127, -1, 0],
  [3.208, -4, -6],
  [3.289, -4, -7],
  [3.384, -6, -4],
  [3.478, -11, 5],
  [3.631, 5, 2],
  [3.783, 8, -10],
  [3.938, -3, 3],
  [4.093, -2, -1],
];

function projectLift(at, sign, rows) {
  // Replace only the approach. Keep the moving contact points, hand
  // attachments, fingering, grip and loop velocities authored on v1.20.
  function replace(track, prop, points, additive = false) {
    const keys = track[prop].map((k) => ({ ...k, value: [...k.value] }));
    const changes = new Set();
    for (const [t, v] of points) {
      const i = keys.findIndex((k) => Math.abs(k.time - t) < 0.0005);
      if (i < 0) throw Error("Missing reach key " + t);
      keys[i].value[0] = additive ? keys[i].value[0] + v : v;
      changes.add(i);
    }
    const slopes = keys
      .slice(1)
      .map(({ time, value }, i) => (value[0] - keys[i].value[0]) / (time - keys[i].time));
    const speed = slopes.map((b, i) => {
      const a = slopes[i - 1];
      return a * b > 0 ? (2 * a * b) / (a + b) : 0;
    });
    for (let i = 0; i < slopes.length; i++) {
      if (!changes.has(i) && !changes.has(i + 1)) continue;
      const d = slopes[i];
      keys[i].curve = [
        1 / 3,
        d ? speed[i] / (3 * d) : 0,
        2 / 3,
        d ? 1 - (speed[i + 1] || 0) / (3 * d) : 1,
        ...(keys[i].curve?.slice(4) ?? (keys[i].value.length === 2 ? [1 / 3, 0, 2 / 3, 1] : [])),
      ];
    }
    track[prop] = keys;
  }
  function length(part, counter, points) {
    const joint = at(part);
    replace(joint, "scalex", points);
    const keys = joint.scalex;
    // Counter-scale on the same Bézier, so a short sleeve never flattens
    // the hand. These are bone keys, independent of render frame rate.
    const inv = [];
    for (let i = 0; i < keys.length; i++) {
      const a = keys[i],
        b = keys[i + 1];
      const x = a.value[0];
      inv.push({ time: a.time, value: [1 / x] });
      if (!b) continue;
      const y = b.value[0],
        count = Math.ceil(26 * Math.abs(Math.log(x / y)));
      const [p, q, r, s] = a.curve ?? [1 / 3, 1 / 3, 2 / 3, 2 / 3];
      for (let j = 1; j < count; j++) {
        const t = j / count,
          u = 1 - t;
        const bezier = (a, b) => 3 * u * t * (u * a + t * b) + t * t * t;
        inv.push({
          time: a.time + (b.time - a.time) * bezier(p, r),
          value: [1 / (x + (y - x) * bezier(q, s))],
        });
      }
    }
    at(counter).scalex = inv;
  }
  const keys = rows.flatMap(([a, b, ...values]) => [
    [a, ...values],
    [b, ...values],
  ]);
  const ca = at("clavicle").rotate;
  replace(
    at("arm"),
    "rotate",
    keys.map(([t, upper]) => [
      t,
      sign * (upper - 12.68) - ca.find((k) => Math.abs(k.time - t) < 0.0005).value[0],
    ]),
  );
  for (const joint of ["forearm", "elbowRim", "bend", "inside"]) {
    const k = joint === "bend" || joint === "inside" ? 0.5 : 1;
    replace(
      at(joint),
      "rotate",
      keys.map(([t, upper, lower]) => [t, sign * k * (lower - upper - 8.69)]),
    );
  }
  for (const joint of ["wrist", "carpus"]) {
    const k = joint === "carpus" ? 0.5 : 1;
    replace(
      at(joint),
      "rotate",
      keys.map(([t, , lower, palm]) => [t, sign * k * (palm - lower + 11.37)]),
    );
  }
  length(
    "arm",
    "upperDepth",
    keys.map(([t, , , , upper]) => [t, upper]),
  );
  length(
    "forearm",
    "depth",
    keys.map(([t, , , , , lower]) => [t, lower]),
  );
  replace(
    at("palm"),
    "scale",
    keys.map(([t, , , , , , factor]) => [
      t,
      factor * at("palm").scale.find((k) => Math.abs(k.time - t) < 0.0005).value[0],
    ]),
  );
  if (rows === deskLift) {
    for (const [id, factor] of [
      ["forearm", 1],
      ["elbowRim", 1],
      ["bend", 0.5],
      ["inside", 0.5],
      ["wrist", -0.39],
      ["carpus", -0.195],
    ]) {
      replace(
        at(id),
        "rotate",
        strikes.map(([t, left, right]) => [t, (sign < 0 ? left : -right) * factor]),
        true,
      );
    }
  }
}

function stance(take, side, sign) {
  const { bones, name, duration } = take;
  const at = (id) => bones[id + side];
  const flat = (...value) => [
    { time: 0, value },
    { time: duration, value },
  ];
  const rising = at("arm").scalex;
  const bend = at("forearm").rotate;
  // In a transition all six articulation tracks must still describe
  // the same arm. Fade the resting alignment out along the elbow arc.
  const elbow = (t) => {
    if (!rising) return 0;
    const i = bend.findIndex((key) => key.time >= t);
    if (i <= 0) return 0;
    const a = bend[i - 1],
      b = bend[i];
    return Math.abs(a.value[0] + ((b.value[0] - a.value[0]) * (t - a.time)) / (b.time - a.time));
  };
  const reach = (t) => ease(elbow(t) / 92);
  const ask = name === "waiting-permission" && sign > 0;
  const wave = name === "notification" && sign < 0;
  const chest = name === "error" && sign < 0;
  const keys = name === "working";
  const chin = name === "thinking" && sign < 0;
  const [upper, lower, wrist, projected] = ask
    ? [-13, -2.8, -1, 0.89]
    : wave
      ? [-44, 41, 4, 0.84]
      : chest
        ? [-9, 9, -4, 1]
        : keys
          ? [6 * sign, -17.5 * sign, sign, 0.92]
          : [0, 0, 0, 1];
  at("clavicle").translate = flat(-2, 6 * sign);
  for (const part of ["arm", "upperDepth"]) {
    bones[part + side] ??= {};
    const joint = at(part);
    joint.scalex = (joint.scalex ?? flat(1)).map((k) => {
      const factor = 0.897 + (projected - 0.897) * reach(k.time);
      return { ...k, value: [part === "arm" ? k.value[0] * factor : k.value[0] / factor] };
    });
  }
  for (const [joint, relaxed, active] of [
    ["arm", -5.8, upper],
    ["forearm", 5.8, lower],
    ["elbowRim", 5.8, lower],
    ["bend", 2.9, lower / 2],
    ["inside", 2.9, lower / 2],
    ["wrist", 24, wrist],
    ["carpus", 12, wrist / 2],
  ]) {
    const track = at(joint);
    track.rotate = track.rotate.map((k) => {
      const u = reach(k.time);
      let angle = k.value[0] + sign * relaxed * (1 - u) + active * u;
      if ((ask || wave) && (joint === "wrist" || joint === "carpus")) {
        // Unfold the fingers while the hand crosses the horizontal.
        const f = joint === "wrist" ? 1 : 0.5;
        const lift = ease((elbow(k.time) - 22) / 33) * ease((111 - elbow(k.time)) / 27);
        if (ask) angle += f * 22 * lift;
        if (wave) angle += f * (11 * ease(-k.value[0] / (31 * f)) - 13 * lift);
      }
      return { ...k, value: [angle] };
    });
  }
  if (wave || ask || keys) {
    const shifts = keys
      ? { index1: -4, middle1: -7, ring1: -10, little1: -13 }
      : { thumb1: -4, index1: -7, middle1: -2, ring1: 3, little1: 12 };
    for (const [digit, shift] of Object.entries(shifts))
      at(digit).rotate = at(digit).rotate.map((k) => ({
        ...k,
        value: [k.value[0] + shift * sign * reach(k.time)],
      }));
  }
  if (keys || chin) projectLift(at, sign, keys ? deskLift : chinLift);
  if (ask || wave) {
    at("palm").scale = at("palm").scale.map((k) => ({
      ...k,
      value: [k.value[0], k.value[1] * (1 - (ask ? 0.085 : 0.04) * reach(k.time))],
    }));
  }
  if (!chin) return;
  // Leave thumb and index articulation in the shared homewear grip.
  // Restore the shoulder offset as the fingers meet the jaw.
  at("clavicle").translate = bend.map((k) => ({
    time: k.time,
    value: [-2 * (1 - reach(k.time)), sign * 6 * (1 - reach(k.time))],
  }));
}

export function claudePerformance(data, catalog) {
  const { clip } = openPalms(data, 2);
  const specs = Object.fromEntries(catalog.map((s) => [s.id, s]));
  const gesture = fitGesture(catalog, 24);
  for (const take of data.skeleton.animations) {
    const { bones, duration, name } = take;
    const constant = (...value) => [
      { time: 0, value },
      { time: duration, value },
    ];
    bones.chest.translate = constant(12, 0);
    bones.head.scale = constant(0.921, 0.921);
    bones.head.translate = constant(1.4, 4);
    for (const k of bones.head.rotate) k.value[0] -= 5;
    const weight =
      {
        "waiting-permission": 0.3,
        working: 0.5,
        error: 0.5,
        done: 0.08,
        notification: 0.3,
        sleeping: 0.46,
        idle: 0.43,
      }[name] ?? 1;
    for (const joint of [bones.head, bones.neck, bones.waist, bones.chest]) {
      const rest = joint.rotate[0].value[0];
      for (const k of joint.rotate) k.value[0] = rest + weight * (k.value[0] - rest);
    }
    stance(take, ".r", -1);
    stance(take, ".l", 1);
  }
  const idle = clip("idle"),
    done = clip("done"),
    sleep = clip("sleeping");
  // The two breaths have different sizes. The wrists open on the second
  // inhale, then settle back into the common standing pose.
  const arms = (take, keys) => {
    gesture(take, "arm.l", "rotate", keys);
    gesture(
      take,
      "arm.r",
      "rotate",
      keys.map(([n, angle]) => [n, -angle]),
    );
  };
  arms(idle, [
    [16, 1.5],
    [45, 4.8],
    [67, 6.2],
    [101, 2.9],
    [124, 1],
    [143, 5.3],
    [171, 12.3],
    [181, 11.6],
    [205, 3.5],
    [224, 2.2],
    [240, 3.07],
  ]);
  arms(done, [
    [8, 2],
    [17, 0.4],
    [31, 4],
    [57, 2.3],
    [72, 3],
    [88, 9.5],
    [105, 3.2],
  ]);
  arms(sleep, [
    [9, 4],
    [28, 3.4],
    [57, -2.4],
    [63, -2.4],
    [123, -1.4],
    [171, -2.4],
    [186, -2.4],
    [196, -2.4],
    [224, 3.6],
    [241, 3.4],
  ]);
  gesture(
    idle,
    "hips",
    "translate",
    [
      [18, 0.6],
      [40, -5.6],
      [60, -4.5],
      [91, 0.6],
      [119, 2],
      [130, -1],
      [160, -6.8],
      [181, -4.5],
      [213, 1],
      [239, 0],
    ],
    1,
  );
  gesture(
    done,
    "hips",
    "translate",
    [
      [7, 0],
      [14, -9],
      [18, -14.5],
      [23, -8],
      [30, 1],
      [43, 2.5],
      [58, -1.2],
      [71, 1],
      [86, -2],
      [105, 0],
    ],
    1,
  );
  gesture(done, "neck", "scalex", [
    [8, 1.009],
    [17, 0.895],
    [21, 0.91],
    [31, 1.02],
    [52, 1.018],
    [64, 1],
    [91, 1.013],
    [107, 1.009],
  ]);
  for (const [take, factor] of [
    [done, 0.25],
    [idle, 0.36],
    [sleep, 0.57],
  ]) {
    for (const k of take.bones.waist.scalex) k.value[0] = 1 + (k.value[0] - 1) * factor;
  }
  const ask = clip("waiting-permission");
  gesture(clip("thinking"), "arm.l", "rotate", [
    [8, 3.1],
    [19, 0.1],
    [33, -2],
    [52, -2.5],
    [78, -2.1],
    [106, -2.5],
    [119, -2],
    [129, 3],
  ]);
  const work = clip("working");
  gesture(work, "chest", "translate", [
    [5, 12],
    [18, 9],
    [26, 7],
    [30, 7],
    [60, 6],
    [92, 7],
    [109, 7],
    [117, 10],
    [122, 12],
  ]);
  gesture(work, "head", "rotate", [
    [6, 8.7],
    [17, 7.7],
    [26, 5.8],
    [30, 5.8],
    [59, 5.1],
    [98, 5.8],
    [109, 5.8],
    [119, 8.5],
  ]);
  for (const k of work.bones.neck.scalex) k.value[0] -= 0.085 * ease((1.009 - k.value[0]) / 0.115);
  gesture(clip("error"), "head", "rotate", [
    [4, 8.5],
    [12, 7.1],
    [21, 6.2],
    [50, 6.2],
    [68, 5.5],
    [91, 6.2],
    [102, 6.2],
    [112, 8.5],
  ]);
  gesture(sleep, "head", "rotate", [
    [8, 8.5],
    [43, 4.9],
    [63, 4.8],
    [120, 5.4],
    [186, 4.8],
    [210, 5.1],
    [239, 8.5],
  ]);
  gesture(ask, "head", "rotate", [
    [5, 7.8],
    [17, 3],
    [25, 2.2],
    [28, 2.2],
    [53, 3.6],
    [71, 1.9],
    [90, 2.2],
    [97, 2.2],
    [101, 2.2],
    [108, 7.5],
  ]);
  gesture(clip("notification"), "head", "rotate", [
    [5, 8.5],
    [14, 4],
    [22, 2.2],
    [31, 3.9],
    [41, 2.8],
    [49, 3.8],
    [58, 5.3],
    [68, 8.8],
  ]);
  gesture(done, "head", "rotate", [
    [7, 8.6],
    [15, 4.2],
    [20, 3.2],
    [29, 6.9],
    [43, 7.9],
    [58, 7.2],
    [71, 7.7],
    [88, 6.3],
    [105, 8.8],
  ]);
  gesture(sleep, "neck", "scalex", [
    [6, 1.009],
    [24, 0.963],
    [42, 0.854],
    [57, 0.807],
    [63, 0.807],
    [122, 0.84],
    [169, 0.807],
    [186, 0.807],
    [198, 0.807],
    [222, 0.93],
    [243, 1.009],
  ]);
  gesture(
    sleep,
    "hips",
    "translate",
    [
      [8, -0.9],
      [25, -4],
      [53, -15.5],
      [63, -15.5],
      [93, -11.8],
      [122, -16],
      [144, -12.9],
      [177, -15.5],
      [186, -15.5],
      [197, -15.5],
      [223, -6],
      [243, 0],
    ],
    1,
  );
  // Rear locks pivot less than the fringe when the head inclines. Preserve
  // the spring and the separate delayed motion of the tips.
  for (const { bones, name } of data.skeleton.animations) {
    const head = bones.head.rotate;
    for (const [side, bias] of [
      [".r", -0.65],
      [".l", 6.7],
    ]) {
      for (const k of bones["hair" + side].rotate) {
        const i = head.findIndex((p) => p.time >= k.time);
        const a = head[i - 1],
          b = head[i];
        const angle =
          i < 1
            ? head[0].value[0]
            : a.value[0] + ((b.value[0] - a.value[0]) * (k.time - a.time)) / (b.time - a.time);
        const counter = name === "thinking" ? 0.15 : 0.68;
        k.value[0] += bias - counter * (angle - head[0].value[0]);
      }
      for (const k of bones["hairTip" + side].rotate) k.value[0] += bias;
    }
  }
  expressions(clip, specs);
  return data;
}
