// Offline fitting only. No source frames or body tracker are required at runtime.

import { readFileSync } from "node:fs";
import { pngHead, tilt, toFeature } from "./head-space.mjs";

let tracks;
const deg = 180 / Math.PI,
  atlas = 3.82;
const { sin, cos, atan2, hypot } = Math;

// Seconds in actual playback time. The key poses include the lead of the
// shoulders on the keyboard take and both dips / recoveries on idle.
function beats(id, F) {
  return {
    idle: [
      0.34, 0.98, 1.34, 1.77, 2.24, 2.65, 2.98, 3.48, 3.84, 4.24, 4.68, 5.03, 5.44, 5.71, 6.12,
      6.56, 6.98, 7.38, 7.59, 8.02, 8.34, 8.73, 9.14, 9.54, 9.89,
    ],
    thinking: [
      0.16,
      0.66,
      0.85,
      0.97,
      1.08,
      1.17,
      1.43,
      1.68,
      2.5,
      4.57,
      5.38,
      5.78,
      5.94,
      6.05,
      6.16,
      F + 0.074,
      F + 0.166,
      F + 0.222,
      F + 0.3,
      F + 0.36,
      F + 0.43,
    ],
    working: [
      0.12,
      0.22,
      0.38,
      0.46,
      0.53,
      0.61,
      0.69,
      1.06,
      1.42,
      1.82,
      2.13,
      2.54,
      2.8,
      3.21,
      3.48,
      3.85,
      4.19,
      F + 0.056,
      F + 0.123,
      F + 0.17,
      F + 0.25,
      F + 0.36,
      F + 0.424,
    ],
    "waiting-permission": [
      0.105,
      0.163,
      0.226,
      0.289,
      0.37,
      0.437,
      0.5,
      0.569,
      0.69,
      0.77,
      1.14,
      1.46,
      1.7,
      1.91,
      2.25,
      2.44,
      2.71,
      2.95,
      3.24,
      3.49,
      3.72,
      3.93,
      4.043,
      4.226,
      F + 0.06,
      F + 0.1,
      F + 0.157,
      F + 0.227,
      F + 0.28,
      F + 0.338,
      F + 0.419,
      F + 0.46,
    ],
    notification: [
      0.12, 0.22, 0.38, 0.604, 0.88, 1.08, 1.27, 1.52, 1.66, 1.91, 2.08, 2.22, 2.42, 2.56, 2.65,
    ],
    done: [0.12, 0.26, 0.4, 0.56, 0.75, 1.16, 1.48, 1.64, 1.81, 1.99, 2.17, 2.32, 2.42],
    error: [
      0.158,
      0.27,
      0.49,
      0.6,
      0.764,
      0.893,
      1.01,
      1.21,
      F + 0.114,
      F + 0.196,
      F + 0.269,
      F + 0.314,
      F + 0.41,
      F + 0.48,
    ],
    sleeping: [
      0.12,
      0.23,
      0.39,
      0.545,
      0.99,
      1.36,
      1.58,
      1.76,
      2.08,
      2.45,
      2.85,
      3.18,
      3.53,
      3.96,
      4.29,
      F + 0.08,
      F + 0.16,
      F + 0.234,
      F + 0.313,
    ],
  }[id];
}

// All three landmarks use the same temporal filter. Fit the length and
// angle of the neck from motion relative to the shirt, never a free offset
// of the skull. Sensor space is x right, y down, clockwise roll in radians.
function measuredPose({ q, hem, collar }) {
  const [x, y, r] = q,
    [px, py] = hem,
    [nx, ny] = collar;
  const rx = x * atlas - 54 * sin(r) - nx,
    ry = y * atlas + 54 * (cos(r) - 1) - ny;
  return [px, py, nx, ny, rx, ry, r];
}
function observe(rows, t, sigma) {
  let total = 0,
    values = Array(7).fill(0);
  for (const row of rows) {
    const dt = (row.t - t) / sigma;
    if (Math.abs(dt) > 3) continue;
    const w = Math.exp(-0.5 * dt * dt);
    measuredPose(row).forEach((d, j) => {
      values[j] += w * d;
    });
    total += w;
  }
  if (!total) throw Error("No observation near " + t);
  return values.map((x) => x / total);
}

// Work in the tracking frame, before solving the legs, jaw contacts and hair.
// The atlas dissolves from the idle drawing to a separately registered take.
// Its constant shift moves collar and hem together even with the arms at rest.
// Rebase that common displacement without moving the neck relative to the chest.
function placeHips(p, x, y) {
  p[3] += x - p[1];
  p[4] += y - p[2];
  p[1] = x;
  p[2] = y;
}

// Weight transfer starts and finishes at rest. The keys below are in take
// seconds, with positive Y down. Keep the sampled breathing and hand beats.
function transfer(t, start, end) {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * u * (10 + u * (6 * u - 15));
}

// The tracked channels are displacements from a common standing pose.
// Fade them in registration space, before the bone lengths are derived.
function fromRest(p, amount) {
  for (let i = 1; i < p.length; i++) p[i] *= amount;
}

function settle(p, id, E, F, T) {
  const t = p[0];
  if (t === 0 || t === T) return;
  const entering = t < E;
  const leaving = t > F;
  if (id === "thinking") {
    // The stationary lead-in is already three units left in the source.
    // Carry a little weight into the supporting hand, release it with the elbow.
    const load = transfer(t, 0.62, E) * transfer(T - t, 0.04, T - F);
    placeHips(p, -0.68 * load, -0.25 * load);
    if (entering || leaving) {
      const lift = entering ? transfer(t, 0, 0.85) : transfer(T - t, 0, 0.2);
      p[4] *= lift;
      p[5] *= lift;
      p[6] *= lift;
    }
  } else if (id === "working" && (entering || leaving)) {
    // The fingers rise after the shoulder. The source's first three units
    // of vertical motion are registration, not a shrug. Land the hands
    // and shoulders together without replaying the shrug in reverse.
    const rise = entering ? transfer(t, 0.06, 0.55) : transfer(T - t, 0.04, 0.44);
    const bow = entering ? transfer(t, 0.32, E) : transfer(T - t, 0.08, T - F);
    const collarX = p[3];
    placeHips(p, p[1] * rise, -2.55 * rise);
    p[3] = collarX * rise;
    p[4] = -2.8 * rise + 1.2 * bow;
    p[5] *= rise;
    p[7] *= rise;
  } else if (id === "waiting-permission") {
    // Keep the questioning tilt as the palm opens. The packed exit is a
    // reversed lift: lower the hand with a small answering nod rather than
    // winding the head all the way back and snapping upright a second time.
    const lift = transfer(t, 0.02, 0.38) * transfer(T - t, 0.02, 0.36);
    const drop = leaving ? transfer(T - t, 0.1, 0.35) : transfer(t, 0.17, 0.42);
    placeHips(p, (p[1] + 3) * lift, p[2] * drop);
    if (entering || leaving) {
      const follow = leaving ? transfer(T - t, 0.12, 0.49) : lift;
      p[3] *= lift;
      p[4] = p[2] + (p[4] - p[2]) * lift;
      p[5] *= follow;
      p[6] *= lift;
      p[7] *= follow;
    }
  } else if (id === "notification") {
    // The waist is already 3.25 units left before the first wave and
    // stays there after the wrist lands. Let the weight follow the lift.
    const reach = transfer(t, 0, 0.6) * transfer(T - t, 0.14, 0.69);
    placeHips(p, -0.45 * reach, p[2] * reach);
  } else if (id === "done") {
    // Counterbalance the bow, then settle before the smile fades. Keep
    // the relative nod and the full length of the open-mouth hold.
    const bow = transfer(t, 0, 0.23) * transfer(T - t, 0.07, 0.45);
    const depth = Math.max(0, p[2]);
    placeHips(p, -0.11 * depth, depth);
    fromRest(p, bow);
  } else if (id === "error") {
    // Rebase on the hesitation before the hand leaves the hip. Preserve
    // the small breath while the hand is resting against the chest.
    const reach = transfer(t, 0.14, 0.53) * transfer(T - t, 0.06, 0.23);
    placeHips(p, p[1] + 2, p[2] + 1.25);
    fromRest(p, reach);
  } else if (id === "sleeping") {
    // The take was framed one unit to the right. Keep the rise and fall
    // during the loop and ease out the small recoil after waking.
    const relax = transfer(t, 0.1, 0.39) * transfer(T - t, 0.05, 0.2);
    placeHips(p, p[1] - 1, p[2]);
    fromRest(p, relax);
  }
}

function fit({ id, enter: E, hold: H, total: T }) {
  tracks ??= JSON.parse(readFileSync(new URL("./source/body-tracks.json", import.meta.url)));
  const F = E + H,
    rows = tracks[id];
  const at = (t) => observe(rows, t, id === "idle" ? 0.075 : t > F ? 0.023 : t < E ? 0.034 : 0.051);
  const poses = beats(id, F).map((t) => [t, ...at(t)]);
  const neutral = Array(7).fill(0);
  poses.push([0, ...neutral], [T, ...neutral]);
  if (E) {
    const midpoint = (a, b) => a.map((v, j) => (v + b[j]) * 0.5);
    let seam;
    if (id === "thinking") {
      // The PNG cuts 2.34° between the first hold and first release poses.
      // Give the arrival (last lift and first hold) and departure equal
      // weight despite their different frame rates. The same head curve
      // drives the shoulder and finger constraints during contact.
      const arriving = measuredPose(rows.findLast((row) => row.t < E));
      const holding = measuredPose(rows.find((row) => row.t >= E));
      const leaving = measuredPose(rows.find((row) => row.t >= F));
      seam = midpoint(midpoint(arriving, holding), leaving);
      // Ease into support over 200 ms and out of the slower lean over
      // 350 ms. Keep the recorded pelvis and collar trajectories.
      for (const p of poses) {
        const remaining = p[0] < E ? (E - p[0]) / 0.2 : (F - p[0]) / 0.35;
        if (remaining < 0 || remaining >= 1) continue;
        const weight = (1 - remaining) ** 2;
        for (let j = 4; j < seam.length; j++) p[j + 1] += (seam[j] - p[j + 1]) * weight;
      }
    } else seam = midpoint(observe(rows, E, 0.021), observe(rows, F, 0.021));
    const tangent = 0.008;
    for (const t of [E, F])
      poses.push([t - tangent, ...seam], [t, ...seam], [t + tangent, ...seam]);
    if (id === "error") {
      const breathe = seam.slice();
      breathe[1] -= 0.76;
      breathe[3] -= 0.76;
      poses.push([E + H * 0.47, ...breathe]);
    }
  }
  for (const p of poses) settle(p, id, E, F, T);
  return poses.sort((a, b) => a[0] - b[0]);
}

// Child inherits rotation but not scale. Precompensate for the parent's
// axial stretch before the editor/player normalizes the child basis.
const orient = (delta, scale) => atan2(scale * sin(delta), cos(delta));
const angleOf = ([px, py, nx, ny, rx, ry, r], id) =>
  0.55 * atan2(nx - px, 115) +
  (id === "idle" ? 0.18 : id === "done" ? 0.06 : id === "waiting-permission" ? 0.08 : 0.02) * r;
function solve([px, py, nx, ny, rx, ry, r], id) {
  const lean = angleOf([px, py, nx, ny, rx, ry, r], id);
  const wx = nx - px - 68 * sin(lean),
    wy = 115 + py - ny - 68 * cos(lean);
  const waist = atan2(-wx, wy),
    wlen = hypot(wx, wy) / 47;
  // Motion tracking measures change from frame zero. Resolve the neck
  // tip from the absolute PNG eye line while keeping the 54-unit skull
  // radius, so the nod can pass through upright without a free translation.
  const { dx, dy, roll } = pngHead(r);
  rx += dx + 54 * (sin(r) - sin(roll));
  ry += dy + 54 * (cos(roll) - cos(r));
  const neck = atan2(-rx, 45 - ry),
    nlen = hypot(rx, 45 - ry) / 45;
  // Preserve the projected knee angle while the pelvis travels up/down.
  // Both feet are constrained by the reverse foot rig at all times.
  const a = hypot(12, 113),
    b = hypot(12, 112),
    phi = atan2(12, 113) + atan2(12, 112);
  const leg = Math.sqrt((225 - py) ** 2 + px ** 2 - (b * sin(phi)) ** 2) / (a + b * cos(phi));
  return {
    px,
    py,
    waist: waist * deg,
    wlen,
    thorax: orient(-lean - waist, wlen) * deg,
    neck: (neck + lean) * deg,
    nlen,
    head: orient(-roll - neck, nlen) * deg,
    leg,
  };
}

function passive({ id, enter: E, hold: H, total: T }) {
  const F = E + H;
  const swing = {
    idle: [
      [1.08, -0.08],
      [2.1, 0.57],
      [3.12, 1],
      [3.55, 1],
      [4.34, 0.43],
      [5.36, -0.075],
      [6.55, 0.61],
      [7.65, 1],
      [8.03, 0.977],
      [8.93, 0.43],
      [9.85, 0],
    ],
    done: [
      [0.2, 0.016],
      [0.72, 0.54],
      [1.53, 0.54],
      [2, 0.34],
      [2.31, 0.012],
    ],
    sleeping: [
      [E, 0.4],
      [1.56, 0.85],
      [3.15, 0.43],
      [4, 0.58],
      [F, 0.4],
    ],
    thinking: [
      [E, -0.06],
      [2.1, -0.1],
      [4.7, -0.085],
      [F, -0.06],
    ],
    "waiting-permission": [
      [0.23, -0.17],
      [0.54, 0.12],
      [E, 0],
      [1.42, -0.11],
      [2.24, 0.035],
      [3.05, -0.15],
      [4.1, 0.03],
      [F, 0],
      [F + 0.24, -0.17],
    ],
    notification: [
      [0.48, -0.29],
      [1.15, -0.22],
      [1.74, -0.29],
      [2.47, -0.1],
    ],
    error: [
      [0.37, -0.11],
      [E, 0.65],
      [E + H * 0.47, 0.55],
      [F, 0.65],
      [F + 0.34, -0.11],
    ],
    working: [],
  }[id];
  const flow = (gain, lag = 0) => [
    [0, 0],
    ...swing.map(([t, v]) => [t + (t === E || t === F ? 0 : lag), v * gain]),
    [T, 0],
  ];
  return {
    ca: flow(id === "sleeping" ? -1.05 : -0.51),
    upper: flow(id === "sleeping" ? -3.86 : -4.32),
    fore: flow(-2.12, 0.027),
    wrist: flow(2.04, 0.052),
  };
}

// At the start of each idle dip the locks spread, then sweep back as
// the face rolls. Measurements at shoulder and elbow height are offsets
// relative to the neutral silhouette. Angles are local to the hair bones.
const idleHair = [
  [0, 0, 0],
  [0.97, 0.02, 0.12],
  [1.77, 0.22, 1.62],
  [2.38, 0.08, 1.95],
  [2.85, -0.62, 1.02],
  [3.49, -1.27, -0.33],
  [3.84, -1.31, -0.48],
  [4.35, -0.84, -0.14],
  [4.91, -0.08, 0.01],
  [5.42, 0.04, 0.12],
  [6.08, 0.28, 1.45],
  [6.74, 0.05, 1.99],
  [7.23, -0.49, 1.19],
  [7.78, -1.22, -0.33],
  [8.25, -1.29, -0.48],
  [8.85, -0.68, -0.12],
  [9.4, -0.06, 0.02],
  [9.99, 0, 0],
  [10.125, 0, 0],
];

export function animatePosture(spec, a, { sides }, { motion, smooth }) {
  const { id, total: T, enter: E, hold: H } = spec,
    F = E + H;
  const poses = fit(spec);
  const joints = poses.map(([t, ...v]) => [t, solve(v, id)]);
  const emit = (name, prop, get) =>
    motion(
      a,
      name,
      prop,
      joints.map(([t, p]) => [t, ...[get(p)].flat()]),
    );
  emit("hips", "translate", (p) => [p.px, -p.py]);
  emit("waist", "rotate", (p) => p.waist);
  emit("waist", "scalex", (p) => p.wlen);
  emit("chest", "rotate", (p) => p.thorax);
  emit("neck", "rotate", (p) => p.neck);
  emit("neck", "scalex", (p) => p.nlen);
  emit("head", "rotate", (p) => p.head);
  // The painted part and the back hair are centred above the torso at
  // frame zero. They inherit the change in roll, not the static fringe bias.
  const [fx, fy] = toFeature(166, 213);
  emit("crown", "translate", () => [fx - 166, 213 - fy]);
  emit("crown", "rotate", () => -tilt * deg);
  for (const [k, s] of sides) {
    emit("thigh" + k, "scalex", (p) => p.leg);
    // Delayed, diminishing responses to skull rotation and vertical motion.
    // Keep secondary motion inside its own playback phase at a loop seam.
    const lock = (name, lag, gain, flair) => {
      const at = id === "idle" ? idleHair.map(([t]) => [t, ...smooth(poses, t)]) : poses;
      const keys = at.map(([t, ...v]) => {
        if (t === 0 || t === T) return [t, 0];
        const begin = t <= E ? 0 : t <= F ? E : F,
          stop = t <= E ? E : t <= F ? F : T;
        const fade = Math.min(1, (t - begin) / 0.16, (stop - t) / 0.16);
        const prior = smooth(poses, Math.max(begin, t - lag));
        const follow = 0.5 - 0.5 * cos(Math.PI * fade);
        const swing =
          gain * deg * (v[6] + follow * (prior[6] - v[6])) +
          flair * s * follow * (v[3] + v[5] - prior[3] - prior[5]);
        if (id !== "idle") {
          // On the held lean the lower hair follows the change of angle.
          // With the old counter-rotation the tips appeared stuck to the room
          // while the jaw turned. A lagged root and a freer end restore the
          // measured drift. Bangs stay close to the eyes.
          const drag = {
            thinking: [0.586, 0.251],
            done: [0.437, 0.253],
            notification: [0.529, 0.241],
            "waiting-permission": [0.104, 0.098],
          }[id];
          const bend = name === "bang" || !drag ? 0 : drag[name === "hair" ? 0 : 1];
          const roll = v[6] + 0.85 * follow * (prior[6] - v[6]);
          const spread =
            id === "working" && name !== "bang"
              ? s * (name === "hair" ? 0.41 : 0.23) * Math.min(1, Math.abs(v[3]) / 3)
              : 0;
          return [t, swing - bend * deg * roll + spread];
        }
        const [side, spread] = smooth(idleHair, t - (name === "hairTip" ? 0.1 : 0));
        const drift = side + s * spread;
        return [t, swing + drift * (name === "hair" ? 0.87 : name === "hairTip" ? 0.41 : 0.19)];
      });
      motion(a, name + k, "rotate", keys);
    };
    lock("hair", 0.052, 0.39 - 0.06 * s, 0.11);
    lock("hairTip", 0.114, 0.46 + 0.07 * s, 0.19);
    lock("bang", 0.056, 0.22 - 0.025 * s, 0.052);
  }
  // Shoulder and contact targets are computed in the SAME parent frame
  // as the head. These functions only run during the offline rig build.
  function pose(t) {
    const v = smooth(poses, t),
      [, , nx, ny, rx, ry, r] = v,
      lean = angleOf(v, id);
    const root = [166 + nx - 2 * sin(lean), 312 + ny + 2 * cos(lean)];
    const { dx, dy, roll } = pngHead(r);
    const head = [166 + nx + rx + 54 * sin(r) + dx, 213 + ny + ry + 54 * (1 - cos(r)) + dy];
    const shoulder = (s, ca) => {
      const a = lean - (s * ca) / deg;
      return [root[0] + s * 59 * cos(a) - 11 * sin(a), root[1] + s * 59 * sin(a) + 11 * cos(a)];
    };
    return { lean, r: roll, head, shoulder };
  }
  return { passive: () => passive(spec), pose };
}
