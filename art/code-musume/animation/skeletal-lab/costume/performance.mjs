// Build the two one-shots on a private copy of the v1.20.0 skeleton.
// Keys use desktop seconds. Finger attachment changes and the bones that
// project each finger must go through precisely the same time mapping.
import { motion } from "../base/curves.mjs";
import { smooth } from "../codex/garment.mjs";
import { patterns } from "./wardrobe.mjs";

const sideOf = (id, side) => id.replace(/\.[rl]$/, side);
function mapTime(points, t) {
  const i = points.findIndex(([source]) => source >= t);
  if (i < 1) return i === 0 ? points[0][1] : points.at(-1)[1];
  const [a, start] = points[i - 1],
    [b, end] = points[i];
  return start + ((t - a) / (b - a)) * (end - start);
}

function retime(track, stamps) {
  return Object.fromEntries(
    Object.entries(track).map(([channel, keys]) => [
      channel,
      keys.map((key) => ({ ...key, time: mapTime(stamps, key.time) })),
    ]),
  );
}

export function fingers(take, skin, source, from, to, timeline) {
  const src = `hand${from}`,
    dst = `hand${to}`;
  const reflect = from !== to;
  const { attachment } = retime(source.slots[src], timeline);
  for (const key of attachment) {
    const name = sideOf(key.name, to);
    if (!skin[dst][name]) {
      const mesh = skin[src][key.name];
      skin[dst][name] = {
        ...mesh,
        name,
        weights: mesh.weights.map((row) =>
          row.map(([bone, x, y, w]) => [sideOf(bone, to), x, -y, w]),
        ),
      };
    }
    key.name = name;
  }
  take.slots[dst] = { attachment };
  for (const [name, track] of Object.entries(source.bones)) {
    if (!/^(thumb|index|middle|ring|little)\d/.test(name) || !name.endsWith(from)) continue;
    const hand = retime(track, timeline);
    if (reflect) {
      for (const key of hand.rotate) key.value = [-key.value[0]];
      for (const key of hand.translate ?? []) key.value = [key.value[0], -key.value[1]];
    }
    take.bones[sideOf(name, to)] = hand;
  }
}

const upper = (Math.atan2(18, 80) * 180) / Math.PI;
const fore = (Math.atan2(27, 69) * 180) / Math.PI;
const relaxed = [0, upper + 8.87, fore + 8.87, 22.16];
// Angles in the local chest frame, down = zero. Wrist and carpus follow the
// same forearm. The half-angle turns the seam without turning the fingers twice.
export function arm(take, side, keys) {
  const s = side === ".r" ? -1 : 1;
  const poses = [[0, ...relaxed], ...keys, [take.duration, ...relaxed]];
  const clavicle = [],
    humerus = [],
    radius = [],
    hand = [];
  for (const [t, c, a, b, w] of poses) {
    clavicle.push([t, s * c]);
    humerus.push([t, s * (a - upper - c)]);
    radius.push([t, s * (b - a - (fore - upper))]);
    hand.push([t, s * (w - b + fore - 10)]);
  }
  const half = (rows) => rows.map(([t, v]) => [t, v / 2]);
  for (const [bone, rows] of Object.entries({
    clavicle,
    arm: humerus,
    forearm: radius,
    elbowRim: radius,
    bend: half(radius),
    inside: half(radius),
    wrist: hand,
    carpus: half(hand),
  }))
    motion(take, bone + side, "rotate", rows);
}

// Match base/posture.mjs. A different pelvis drop with the leg projection
// from the sleeping clip makes the two IK knees buckle towards each other.
// Work from the hip-to-ankle separation, including the roll about the toes.
function stance(take, keys) {
  const a = Math.hypot(12, 113),
    b = Math.hypot(12, 112);
  const phi = Math.atan2(12, 113) + Math.atan2(12, 112);
  const leg = (x, y) =>
    Math.sqrt(y * y + x * x - (b * Math.sin(phi)) ** 2) / (a + b * Math.cos(phi));
  const poses = [[0, 0, 0], ...keys, [take.duration, 0, 0]];
  for (const side of [".r", ".l"]) {
    const steps = poses.map((pose) => {
      const [t, x, y] = pose;
      const roll = side === ".r" ? (pose[10] ?? 0) : 0;
      const angle = (roll * Math.PI) / 180;
      const slide = -roll * 0.46,
        raise = 19 * Math.sin(angle);
      const ax = slide - 30 * Math.sin(angle),
        ay = raise + 30 * (Math.cos(angle) - 1);
      return { t, roll, slide, raise, scale: leg(x - ax, 225 + y - ay) };
    });
    motion(
      take,
      `thigh${side}`,
      "scalex",
      steps.map((p) => [p.t, p.scale]),
    );
    if (steps.some((p) => p.roll)) {
      motion(
        take,
        "sole.r",
        "rotate",
        steps.map((p) => [p.t, p.roll]),
      );
      motion(
        take,
        "sole.r",
        "translate",
        steps.map((p) => [p.t, p.slide, p.raise]),
      );
    }
  }
}
export function spine(take, idle, keys) {
  // Pelvis offset, lean, throat, head, neck extension, lag of the locks,
  // optional roll of the right foot around its toes.
  const targets = [
    ["hips", "translate"],
    ["waist", "rotate"],
    ["chest", "rotate"],
    ["neck", "rotate"],
    ["head", "rotate"],
    ["neck", "scalex"],
    ["hair.r", "rotate"],
    ["hair.l", "rotate"],
    ["hairTip.r", "rotate"],
    ["hairTip.l", "rotate"],
    ["bang.r", "rotate"],
    ["bang.l", "rotate"],
  ];
  for (const [i, [id, prop]] of targets.entries()) {
    const base = idle.bones[id][prop][0].value;
    const rows = keys.map(([t, x, y, lean, throat, roll, extend, hair, tip, fan]) => {
      const delta = [
        [x, y],
        [lean * 0.42],
        [lean * 0.58],
        [throat],
        [roll],
        [extend],
        [hair - fan],
        [hair + fan],
        [tip - fan * 0.42],
        [tip + fan * 0.42],
        [hair * 0.64],
        [hair * 0.64],
      ][i];
      return [t, ...base.map((v, j) => v + delta[j])];
    });
    motion(take, id, prop, [[0, ...base], ...rows, [take.duration, ...base]]);
  }
  stance(take, keys);
}

export function gesture(name, duration, source, beats) {
  const take = {
    ...source,
    id: name,
    name,
    duration,
    bones: {},
    slots: {},
    deform: { base: {} },
  };
  // Borrow expressions and small perspective changes from the same live rig.
  // The arm and sleeve paths below have their own phrasing.
  for (const [id, track] of Object.entries(source.bones)) {
    if (
      /^(arm|clavicle|fold|deltoid|upperDepth|forearm|elbowRim|depth|wrist|palm|carpus|bend|inside|thumb\d|index\d|middle\d|ring\d|little\d)\./.test(
        id,
      )
    )
      continue;
    take.bones[id] = retime(track, beats);
  }
  for (const [id, track] of Object.entries(source.slots)) {
    if (!/^(hand|fore|upper)\./.test(id)) take.slots[id] = retime(track, beats);
  }
  return take;
}

// A very small exhale under the closed lids in the return recording.
// Use the existing lip, corner and jaw paints, easing them back into the
// sleeping expression before the gaze returns.
function exhale(take) {
  const breath = [
    [0, 0],
    [0.103, 0.1],
    [0.32, 0.71],
    [0.548, 0.98],
    [0.858, 1],
    [1.19, 0.75],
    [1.5, 0.33],
    [1.773, 0],
    [take.duration, 0],
  ];
  motion(
    take,
    "jaw",
    "translate",
    breath.map(([t, f]) => [t, 0, -5.1 * f]),
  );
  for (const [id, strength] of [
    ["inner-lip", 0.9],
    ["lip-rim", 0.38],
    ["lip-edge", -0.8],
  ]) {
    const rgba = take.slots[id].rgba;
    const [r, g, b, alpha] = rgba[0].value;
    take.slots[id].rgba = breath.map(([time, f]) => ({
      time,
      value: [r, g, b, alpha + strength * f],
    }));
  }
  for (const key of take.bones.smile.scalex) {
    key.value = [key.value[0] - 0.148 * mapTime(breath, key.time)];
  }
  for (const key of take.bones.corners.translate) {
    const f = mapTime(breath, key.time);
    key.value = [0, key.value[1] * (1 - f) - 10 * f];
  }
}

export function prepareCostume(data, art, clips, codexIdle) {
  const orders = patterns(data, art);
  // The last sample is the resting pose at the end of the take.
  const seconds = ({ frames, fps }) => (frames - 1) / fps;
  addChanges(data, seconds(clips.codex), seconds(clips.default), codexIdle);
  // The sleeve solver reads the wave's handedness. Other source takes
  // and slots discarded by both fittings need no runtime tracks or meshes.
  const used = new Set(["idle", "notification", "intoCodex", "intoHomewear"]);
  data.skeleton.animations = data.skeleton.animations.filter((a) => used.has(a.name));
  data.skeleton.animations.push({ ...codexIdle, id: "codexIdle", name: "codexIdle" });
  const live = new Set(data.skeleton.slots.map((s) => s.id));
  const skin = data.skeleton.skins[0].attachments;
  for (const id of Object.keys(skin)) if (!live.has(id)) delete skin[id];
  const textures = new Set(
    Object.values(skin).flatMap((a) => Object.values(a).map((mesh) => mesh.path)),
  );
  for (const id of Object.keys(data.images)) if (!textures.has(id)) delete data.images[id];
  return orders;
}

// The live Codex fitting has its own shoulder projection, head orientation
// and relaxed wrist. Carry the difference between the two resting poses
// through the light, leaving the open palm and clasped fingers untouched.
function fitEndpoints(take, idle, codex, enter) {
  const body = enter ? [0.31, 1.85] : [1.76, 0.16];
  const release = enter ? [1.74, 2.29] : [0.29, 0.02];
  function align(id, prop, neutral, [a, b]) {
    const start = idle.bones[id]?.[prop]?.[0].value ?? neutral;
    const finish = codex.bones[id][prop][0].value;
    const keys =
      take.bones[id]?.[prop] ??
      [0, Math.min(a, b), Math.max(a, b), take.duration].map((time) => ({ time, value: start }));
    motion(
      take,
      id,
      prop,
      keys.map(({ time, value }) => [
        time,
        ...value.map((v, j) => v + (finish[j] - start[j]) * smooth(a, b, time)),
      ]),
    );
  }
  align("chest", "translate", [0, 0], body);
  align("head", "translate", [0, 0], body);
  align("head", "scale", [1, 1], body);
  align("head", "rotate", [0], body);
  for (const side of [".r", ".l"]) {
    align("clavicle" + side, "translate", [0, 0], release);
    align("arm" + side, "scalex", [1], release);
    align("upperDepth" + side, "scalex", [1], release);
    for (const bone of ["arm", "forearm", "elbowRim", "inside", "bend", "wrist", "carpus"])
      align(bone + side, "rotate", [0], release);
  }
}

function addChanges(data, into, back, codexIdle) {
  const { skeleton } = data,
    skin = skeleton.skins[0].attachments;
  const {
    idle,
    notification,
    sleeping,
    error,
    "waiting-permission": show,
  } = Object.fromEntries(skeleton.animations.map((a) => [a.name, a]));
  const present = gesture("intoCodex", into, notification, [
    [0, 0],
    [0.6, 0.36],
    [1.93, 1.78],
    [notification.duration, into],
  ]);
  spine(present, idle, [
    [0.05, 0.3, -1, -0.43, -0.5, -0.6, -0.006, 0, 0, 0, 0.24],
    [0.185, -3.8, -4.7, 2.2, 1.9, 1.7, -0.025, 3.18, 4.5, 0.49, 10.1],
    [0.34, -6.3, -3.6, 3.1, 2.35, 1.62, -0.023, 6.18, 9.26, 4.58, 13.8],
    [0.54, -6.1, -2.4, 2.75, 1.9, 1.1, -0.014, 1.61, 3.27, 2.51, 13.26],
    [0.8, -5.95, -0.86, 2.63, 1.85, 1.05, -0.008, -0.22, -0.37, 1.36, 12.95],
    [0.94, -5.8, -0.2, 2.5, 1.78, 0.98, -0.007, -0.72, -0.59, 1.55, 8.5],
    [1.112, -5.73, -0.252, 2.47, 1.83, 1.05, -0.005, -0.79, -0.65, 2.13],
    [1.47, -5.6, -0.5, 2.48, 1.91, 1.11, -0.003, -0.88, -0.77, 3.62],
    [1.735, -5, -2.1, 2.37, 1.82, 1.07, -0.012, -1.4, -0.51, 3.35],
    [1.89, -2.3, -2.7, 1.32, 1.16, 0.56, -0.018, -2.51, -2.96, 1.81],
    [2.09, -0.08, -0.48, -0.06, -0.04, -0.17, 0.002, -0.8, -1.3, 0.39],
    [2.34, -0.06, 0.24, -0.04, -0.06, -0.1, 0.001, 0.48, 0.29, 0.07],
  ]);
  arm(present, ".r", [
    [0.045, 0.4, 22, 35, 25],
    [0.105, 2.1, 28, 77, 61],
    [0.19, 3.4, 33, 112, 106],
    [0.285, 3.5, 33, 119, 119],
    [0.54, 3.1, 31, 113, 116],
    [0.85, 3.3, 31, 115, 122],
    [1.19, 3.65, 32.5, 118, 123],
    [1.58, 3.3, 31.5, 115.5, 117],
    [1.75, 3.1, 31, 114, 115],
    [1.88, 2.45, 28.6, 92, 99],
    [2.008, 1.1, 24.6, 51, 57],
    [2.135, -0.16, 20.8, 28, 21],
    [2.295, -0.08, 21.1, 29, 20.8],
  ]);
  arm(present, ".l", [
    [0.145, 0.1, 25, 35, 31],
    [0.327, 0.6, 31, 46, 45],
    [0.61, 0.35, 28, 41, 42],
    [1.16, 0.7, 32, 51, 52],
    [1.67, 0.45, 31.5, 49, 49],
    [1.86, 0.3, 28, 43, 42],
    [2.13, -0.2, 20, 29, 21],
  ]);
  fingers(present, skin, show, ".l", ".r", [
    [0, 0],
    [0.25, 0.038],
    [0.62, 0.289],
    [4.48, 1.862],
    [4.739, 2.106],
    [show.duration, into],
  ]);

  const relax = gesture("intoHomewear", back, sleeping, [
    [0, 0],
    [0.548, 0.201],
    [0.71, 0.33],
    [2.46, 1.13],
    [4.5, 1.754],
    [4.6, 1.815],
    [4.79, 1.96],
    [sleeping.duration, back],
  ]);
  exhale(relax);
  spine(relax, idle, [
    [0.075, 0, -1, 0.1, -0.42, -1.06, -0.022, 0.24, 0.33, 0.16],
    [0.245, -0.2, -6.1, 0.08, -1.6, -5.45, -0.181, 0.94, 1.31, 1.28],
    [0.418, -0.18, -6.9, 0, -1.82, -5.88, -0.195, 1.08, 1.44, 2.04],
    [0.89, -0.09, -4.5, 0, -1.8, -5.54, -0.165, 1.02, 1.38, 0.85],
    [1.2, 0.1, -2, 0, -1.78, -5.36, -0.117, 0.98, 1.37, 0.36],
    [1.65, 0.12, -4, 0, -1.71, -5.42, -0.137, 0.94, 1.32, 0.21],
    [1.783, 0.05, -3.8, -0.08, -1.66, -5.34, -0.127, 0.87, 1.28, 0.09],
    [1.954, -0.1, 0.38, 0, -0.56, -2.17, 0.009, 0.98, 1.18, 1.34],
    [2.212, -0.03, 0.08, 0, 0.11, 0.24, 0.002, -0.42, -0.78, 0.27],
  ]);
  for (const [s, k] of [
    [-1, ".r"],
    [1, ".l"],
  ]) {
    const offset = s * 1.25;
    arm(relax, k, [
      [0.044, 0.15, 21, 26, 21],
      [0.123, 0.7, 16, 4, 4],
      [0.208, 0.6, 8, -30, -22],
      [0.308, 0.13, 5 + offset, -43 + offset, -35],
      [0.64, -0.43, 5.25 + offset, -42 + offset, -35],
      [1.2, -0.77, 5.5 + offset, -42.2 + offset, -36],
      [1.717, -0.95, 5.8 + offset, -43 + offset, -35],
      [1.789, -0.9, 6.6 + offset, -40 + offset, -33],
      [1.915, -0.64, 10, -7, -10],
      [2.084, -0.22, 19, 22, 12],
      [2.222, 0.12, 22.6, 32, 24],
      [2.372, 0.02, 21.7, 30.5, 22.9],
    ]);
    fingers(relax, skin, error, ".r", k, [
      [0, 0],
      [0.4, 0.08],
      [1.05, 0.316],
      [4.9, 1.728],
      [5.35, 2.073],
      [error.duration, back],
    ]);
  }
  fitEndpoints(present, idle, codexIdle, true);
  fitEndpoints(relax, idle, codexIdle, false);
  skeleton.animations.push(present, relax);
}
