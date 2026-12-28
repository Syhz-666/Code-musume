// Arm blocking in the local chest frame. Poses are [seconds, clavicle,
// upper arm, forearm, palm, projected humerus, projected forearm, near].
// The last three angles use down = 0, outward positive on either side.
// Perspective is along the shaft only. It must not squash the next joint.
import { readFileSync } from "node:fs";
import { smooth } from "./acting.mjs";
import { rad, skeleton } from "./hand-model.mjs";
import { gesture } from "./hands.mjs";
import { toHead } from "./head-space.mjs";
import { keyBeats } from "./keyboard.mjs";

const { sin, cos, atan2, hypot, sqrt } = Math;
const A = atan2(18, 80) / rad,
  B = atan2(27, 69) / rad;
const humerus = hypot(18, 80),
  radius = hypot(27, 69);
const spread = 8.87,
  relaxed = 3.29;
const rest = (t) => [t, 0, A + spread, B + spread, 10 + spread + relaxed];
const shift = (keys, n) => keys.map(([t, v]) => [t, v + n]);
// Adjust the elbow in chest space, keeping the point of interest fixed.
// Finger perspective, articulation and timing come from the original
// take. A positive dx moves the elbow outwards. Roll about an anchor in
// palm space, then recover the local angles and projected lengths.
function guide(row, dx, dy, roll, pivot = 28, side = 0) {
  if (!dx && !dy && !roll) return row;
  const [t, c, x, y, z, u = 1, f = 1, p = 1] = row;
  const ex = u * humerus * sin(x * rad) + dx;
  const ey = u * humerus * cos(x * rad) + dy;
  const h = z + roll;
  const r = 7 + (pivot - 7) * p;
  const ds = sin(z * rad) - sin(h * rad),
    dc = cos(z * rad) - cos(h * rad);
  const wx = f * radius * sin(y * rad) - dx + r * ds + side * p * dc;
  const wy = f * radius * cos(y * rad) - dy + r * dc - side * p * ds;
  return [
    t,
    c,
    atan2(ex, ey) / rad,
    atan2(wx, wy) / rad,
    h,
    hypot(ex, ey) / humerus,
    hypot(wx, wy) / radius,
    p,
  ];
}
// When the thumb and index finger both touch the jaw there is no free
// rotation at the hand. Sweep the elbow about the solved wrist instead.
function cradle(row) {
  const [t, , , y, , , f = 1] = row;
  const [lead] = smooth(
    [
      [0.832, 0],
      [0.936, 2.5],
      [1.021, 3.8],
      [1.099, 5.75],
      [1.219, 4.75],
      [6.25, 4.75],
      [6.383, 5.75],
      [6.45, 3.9],
      [6.49, 2.15],
      [6.584, 0],
    ],
    t,
  );
  const a = y * rad,
    b = (y + lead) * rad;
  return guide(row, radius * f * (sin(a) - sin(b)), radius * f * (cos(a) - cos(b)), 0);
}
function typingSupport(row) {
  const w = Math.min(1, Math.max(0, (0.91 - (row[6] ?? 1)) / 0.23));
  // The anchor is between the index and middle fingertips in the
  // projected keyboard view. Preserve their alternating downstrokes.
  return guide(row, 1.65 * w, 1.63 * w, 6.8 * w, 26, 6.4);
}
function showPalm(row) {
  // Turn while crossing the torso and let the elbow tuck under the
  // palm as it faces us. Release the correction well before rest.
  const [, , , y, z] = row;
  const cross = Math.max(0, Math.min(1, (17 - y) / 34));
  const lift = Math.max(0, Math.min(1, (-y - 55) / 60));
  return guide(row, -6.6 * lift, 0, 5.55 * cross * Math.tanh((y - z) / 14), 31);
}
function wavePalm(row) {
  const pulse = Math.max(0, (row[4] - row[3]) / 27.6);
  return guide(row, 3.15 * pulse, -2.6 * pulse, -3.4 * pulse, 31);
}
function chestPalm(row) {
  const pulse = Math.max(0, (row[4] - row[3] - 3) / 13.2);
  return guide(row, -1.2 * pulse, 0.84 * pulse, -2.8 * pulse);
}
function project(rows) {
  const ca = [],
    upper = [],
    fore = [],
    wrist = [],
    length = [],
    reach = [],
    near = [];
  for (const [t, c, x, y, z, u = 1, f = 1, p = 1] of rows) {
    ca.push([t, c]);
    upper.push([t, x - A - c]);
    fore.push([t, +(y - x - (B - A)).toFixed(9)]);
    wrist.push([t, z - y + B - 10]);
    length.push([t, u]);
    reach.push([t, f]);
    near.push([t, p]);
  }
  return { ca, upper, fore, wrist, length, reach, near };
}
// Two point contact in the coordinate frame of the jaw. Use actual
// projected DIP and thumb endpoints, not a pose offset in world space.
// This solves the palm rotation and scale, the complete wrist position,
// then a constrained two-link elbow with a fixed projected forearm.
function support(spec, body, t, load) {
  const {
    head: [hx, hy],
    r,
    lean,
    shoulder,
  } = body.pose(t);
  const { chains } = skeleton(gesture(spec, "chin", -1, t));
  const [u, v] = chains[4].pts[3],
    [i, j] = chains[3].pts[3];
  const [tx, ty] = toHead(133.14, 272.15);
  const [ix, iy] = toHead(174.47, 277.99);
  const scale = hypot(ix - tx, iy - ty) / hypot(i - u, j - v);
  const theta = atan2(i - u, j - v) - atan2(iy - ty, ix - tx) - r;
  const along = 7 + scale * (v - 7);
  const wx =
    hx + cos(r) * (tx - 166) - sin(r) * (ty - 213) - cos(theta) * along - sin(theta) * scale * u;
  const wy =
    hy + sin(r) * (tx - 166) + cos(r) * (ty - 213) + sin(theta) * along - cos(theta) * scale * u;
  // The shoulder leads the lift and settles as the fingers take the load.
  // A small natural variation of elbow extension does not move the fingers.
  const ca = 1.56 - 1.09 * load;
  const [sx, sy] = shoulder(-1, ca);
  const ex = sx - wx,
    ey = wy - sy;
  const axis = (11.83 - 2.78 * load) * rad + lean;
  const cross = ex * cos(axis) - ey * sin(axis);
  if (Math.abs(cross) >= radius) throw Error("Unreachable chin target " + t);
  const upper = ex * sin(axis) + ey * cos(axis) + sqrt(radius * radius - cross * cross);
  const lower = atan2(ex - upper * sin(axis), ey - upper * cos(axis));
  if (upper / humerus < 0.6 || upper / humerus > 1.02 || scale < 1.06 || scale > 1.24)
    throw Error("Out-of-plane support " + t);
  return [
    t,
    ca,
    (axis - lean) / rad,
    (lower - lean) / rad,
    (-Math.PI / 2 - theta - lean) / rad,
    upper / humerus,
    1,
    scale,
  ];
}
function thinking(spec, body) {
  const { enter: E, hold: H, total: T } = spec,
    F = E + H;
  const plant = [
    [1.134, 0.15],
    [1.156, 0.34],
    [1.187, 0.55],
    [1.219, 0.69],
    [E, 0.73],
    [1.276, 0.77],
    [1.344, 0.87],
    [1.427, 0.95],
    [1.532, 1],
    [1.69, 1.02],
    [2.52, 0.99],
    [3.6, 0.946],
    [4.56, 0.984],
    [4.98, 1.026],
    [5.38, 1.01],
    [5.76, 0.99],
    [5.931, 0.97],
    [6.044, 0.93],
    [6.114, 0.84],
    [6.162, 0.8],
    [6.2, 0.766],
    [F, 0.73],
    [6.284, 0.65],
    [6.322, 0.45],
    [6.355, 0.13],
  ];
  return [
    rest(0),
    rest(0.663),
    [0.764, -0.29, 22.4, 30.4, 22.46],
    // As the elbow folds towards the viewer, keep the wrist above its
    // relaxed height. Give this depth back only as the arm opens sideways.
    [0.832, 0.11, 22.6, 13.4, 15.9, 0.998, 0.88],
    [0.889, 0.79, 22.1, -21.6, -7.7, 0.997, 0.855],
    [0.936, 1.43, 20.6, -48.8, -28.7, 0.973, 0.91, 1.016],
    // Turn the palm toward the registered jaw during the lift. Finishing
    // all the rotation in the last key makes the wrist overshoot at contact.
    [0.981, 1.99, 17.8, -72.2, -53.1, 0.928, 0.949, 1.057],
    [1.021, 2.37, 15.98, -95.5, -80.4, 0.88, 0.985, 1.104],
    [1.065, 2.62, 14.32, -121.85, -102.26, 0.812, 0.998, 1.142],
    [1.099, 2.21, 13.12, -141.9, -116.9, 0.743, 1, 1.208],
    ...plant.map(([t, load]) => support(spec, body, t, load)),
    // Feed the corrected palm angle into the forearm before the fastest
    // part of the release. The hand leaves the chin at the same instant.
    [6.383, 2.06, 12.9, -139, -114.6, 0.758, 1, 1.214],
    [6.414, 2.33, 14.3, -114.1, -93.9, 0.855, 0.989, 1.149],
    [6.45, 2.09, 16.71, -81.55, -62.6, 0.94, 0.947, 1.096],
    [6.49, 1.28, 20.02, -46, -28.73, 0.978, 0.916, 1.052],
    [6.537, 0.653, 22.48, -13, -0.39, 1, 0.843, 1.01],
    [6.584, 0.14, 22.42, 15.56, 15.11, 1, 0.895],
    [6.644, -0.17, 21.42, 30.92, 23.31],
    rest(6.709),
    rest(T),
  ];
}
function waiting({ enter: E, hold: H, total: T }) {
  const F = E + H,
    at = (t) => [t, 1.15, 12.41, -145.91, -187.6, 0.894, 0.705, 1.156];
  return [
    rest(0),
    rest(0.177),
    [0.279, -0.29, 22.15, 32.02, 22.83],
    [0.319, 0.16, 23.6, 26.7, 24.3, 1, 0.971],
    [0.383, 0.55, 21.83, -10, -0.4, 1, 0.842],
    [0.432, 1.34, 19.98, -42.11, -17.02, 0.996, 0.965, 1.033],
    [0.481, 2.18, 17.67, -68.16, -67.13, 0.984, 0.947, 1.092],
    [0.53, 2.76, 15.89, -88.4, -108.85, 0.966, 0.908, 1.134],
    [0.572, 2.92, 14.68, -104.1, -139, 0.956, 0.879, 1.146],
    [0.616, 2.7, 14.16, -122.36, -161.8, 0.941, 0.825, 1.154],
    [0.684, 1.86, 13.29, -141.22, -184.13, 0.905, 0.721, 1.157],
    [0.754, 1.09, 12.18, -146.9, -188.63, 0.892, 0.697, 1.157],
    at(E),
    [1.27, 1.21, 12.21, -146.32, -187.81, 0.894, 0.701, 1.155],
    [1.78, 1.32, 12.09, -146.22, -186.41, 0.895, 0.7, 1.156],
    [2.18, 0.91, 12.83, -145.08, -185.91, 0.902, 0.71, 1.156],
    [2.55, 1.15, 12.53, -145.93, -187.89, 0.894, 0.7, 1.155],
    [3.24, 1.4, 12.21, -146.13, -188.16, 0.888, 0.705, 1.156],
    [3.92, 1.06, 12.64, -145.64, -187.69, 0.893, 0.706, 1.156],
    at(F),
    [F + 0.046, 1.12, 12.32, -146.23, -187.91, 0.891, 0.698, 1.157],
    [F + 0.094, 1.9, 13.62, -139.15, -181.61, 0.906, 0.739, 1.158],
    [F + 0.139, 2.83, 14.58, -113.58, -151, 0.946, 0.857, 1.147],
    [F + 0.182, 2.77, 15.74, -88.38, -108.5, 0.967, 0.91, 1.131],
    [F + 0.226, 1.99, 18.18, -58, -48.93, 0.989, 0.954, 1.067],
    [F + 0.279, 0.88, 20.31, -21.35, -4.18, 0.999, 0.842, 1.014],
    [F + 0.338, 0.11, 23.32, 22.55, 22.27, 1, 0.928],
    [F + 0.395, -0.22, 22.03, 32.2, 23.2],
    rest(F + 0.468),
    rest(T),
  ].map((row) => {
    const [t, c, x, y, z, u, f, p] = row;
    // Hold a slightly deeper elbow under the palm and allow the
    // forearm to finish extending before turning completely outward.
    const v = smooth(
      [
        [0, 0],
        [0.43, 0],
        [0.54, 0.38],
        [0.67, 0.91],
        [0.74, 1],
        [F + 0.044, 1],
        [F + 0.12, 0.68],
        [F + 0.216, 0],
        [T, 0],
      ],
      t,
    )[0];
    if (v === 0) return row;
    return [t, c, x + 0.53 * v, y - 4.45 * v, z + 3.61 * v, u + 0.082 * v, f + 0.068 * v, p];
  });
}
function reminder({ total: T }) {
  // The peaks are not equally spaced. The first inward beat comes
  // before 0.8 s. The second outward sweep already leads into the exit.
  return [
    rest(0),
    [0.088, -0.09, 21.97, 32.63, 23.14],
    [0.165, 0.31, 25.33, 46.31, 38.5, 0.998, 0.968],
    [0.238, 1.77, 28.79, 69.81, 61.64, 0.978, 0.956],
    [0.328, 2.49, 31.63, 88.6, 77.76, 0.946, 0.974, 1.023],
    [0.422, 2.91, 32.96, 107.52, 93.62, 0.968, 0.991, 1.048],
    [0.537, 3.15, 33.38, 131.36, 118.2, 0.975, 1, 1.085],
    [0.662, 3.83, 34.81, 151.36, 158.17, 0.994, 1, 1.099],
    [0.792, 4.84, 35.11, 155.2, 181.56, 0.998, 1, 1.101],
    [0.873, 4.68, 35.27, 155.11, 182.71, 0.998, 1, 1.103],
    [1.005, 3.98, 34.44, 149.49, 158.97, 0.991, 1, 1.105],
    [1.205, 3.81, 32.72, 135.92, 124.93, 0.952, 1, 1.099],
    [1.283, 3.74, 33.06, 137.7, 128.8, 0.956, 1, 1.098],
    [1.457, 4.43, 34.76, 153.27, 164.77, 0.992, 1, 1.103],
    [1.586, 4.86, 35.18, 155.04, 180.49, 0.998, 1, 1.105],
    [1.714, 4.21, 34.6, 150.41, 163.93, 0.994, 1, 1.105],
    [1.844, 3.57, 33.36, 134.78, 125.17, 0.961, 1, 1.094],
    [1.964, 2.94, 32.73, 112.08, 99.59, 0.967, 0.991, 1.065],
    [2.084, 2.42, 31.8, 87.6, 77.04, 0.951, 0.966, 1.031],
    [2.189, 1.64, 28.31, 64.33, 54.02, 0.977, 0.96, 1.009],
    [2.312, 0.12, 23.56, 36.91, 30.17, 0.994, 0.986],
    [2.432, -0.42, 21.64, 28.56, 21.87],
    [2.54, -0.13, 21.45, 29.74, 21.26],
    rest(T),
  ];
}
function worry({ enter: E, hold: H, total: T }) {
  const F = E + H;
  const take = [
    rest(0),
    rest(0.315),
    [0.391, -0.24, 21.86, 29.49, 22.12],
    [0.476, 0.21, 21.04, 14.74, 15.21, 1, 0.881],
    [0.518, 0.62, 21.44, -0.62, 4.01, 0.986, 0.838],
    [0.583, 1.62, 21.03, -41.21, -25.04, 0.976, 0.956],
    [0.673, 1.97, 20.36, -62.34, -56.78, 0.97, 0.973],
    [0.751, 1.85, 18.62, -77.81, -76.3, 0.945, 0.995],
    [0.84, 1.65, 16.06, -91.44, -87.15, 0.922, 1, 1.01],
    [0.928, 1.17, 13.24, -104.33, -107.86, 0.892, 1, 1.039],
    [1.044, 0.89, 10.76, -116.92, -123.44, 0.856, 1, 1.067],
    [1.17, 0.74, 10.51, -117.69, -124.5, 0.858, 1, 1.073],
    [32 / 24, 0.71, 10.95, -116.66, -123.83, 0.857, 1, 1.071],
  ];
  return [
    ...take,
    [E, ...take.at(-1).slice(1)],
    [E + H * 0.47, 0.84, 10.82, -116.92, -123.71, 0.857, 1, 1.071],
    ...take
      .toReversed()
      .map(([t, ...v], j) => [
        F +
          [0, 0.049, 0.096, 0.153, 0.181, 0.219, 0.255, 0.308, 0.375, 0.407, 0.456, 0.512, 0.54][j],
        ...v,
      ]),
    rest(T),
  ];
}
let typing;
function keys({ enter: E, hold: H, total: T }, s, body) {
  typing ??= JSON.parse(readFileSync(new URL("./source/typing.json", import.meta.url)));
  const F = E + H;
  // The two cuffs foreshorten at different moments. Use medians over a
  // short interval; the outline of the sleeve is excluded from the fit.
  function sample(t) {
    const j = s < 0 ? 1 : 5,
      lo = Math.max(E, t - 0.068),
      hi = Math.min(F, t + 0.068);
    const pts = typing.filter((q) => q[0] >= lo - 0.001 && q[0] <= hi + 0.001);
    const med = (k) => pts.map((q) => q[k]).sort((a, b) => a - b)[pts.length >> 1];
    return [med(j), med(j + 1), med(j === 1 ? 6 : 2)];
  }
  const contact = (t, f) => {
    const phase = f * Math.PI * 16 + (s > 0 ? Math.PI : 0),
      beat = sin(phase);
    const [x, y, other] = sample(t === F ? E : t);
    const p = body.pose(t),
      ca = 2.34 + sin(phase / 4) * 0.33;
    const [sx, sy] = p.shoulder(s, ca);
    const upper = 30.06 + 0.79 * sin(phase * 0.5 + (s > 0 ? Math.PI * 0.5 : 0));
    const axis = upper * rad - s * p.lean;
    const elbowX = sx + s * humerus * 0.969 * sin(axis),
      elbowY = sy + humerus * 0.969 * cos(axis);
    const wristX = x + s * 19.6;
    const common = (y + other) / 2;
    const diff = (y - other) * 0.5;
    const wristY =
      415.36 +
      0.89 * (common - 421.76) +
      0.72 * diff +
      beat * Math.max(1.04, 1.96 - 0.57 * Math.min(0, diff * beat));
    const dx = s * (wristX - elbowX),
      dy = wristY - elbowY;
    const angle = atan2(dx, dy) / rad + s * p.lean;
    return [
      t,
      ca,
      upper,
      angle,
      -82.35 + 2.96 * sin(phase + 1.2) + 1.66 * beat,
      0.969,
      hypot(dx, dy) / radius,
      1.064,
    ];
  };
  return [
    rest(0),
    rest(0.232),
    [0.33, -0.47, 21.79, 31.03, 23.07],
    [0.373, 0.74, 22.46, 18.58, 16.53, 0.993, 0.915],
    [0.429, 1.78, 24.69, -12.09, -5.21, 0.985, 0.846, 1.012],
    [0.502, 2.73, 26.9, -37.61, -45.39, 0.984, 0.783, 1.036],
    [0.617, 2.95, 29.66, -53.52, -77.55, 0.968, 0.672, 1.056],
    ...keyBeats({ enter: E, hold: H }).map(([t, phase]) => contact(t, phase)),
    [F + 0.06, 2.66, 29.19, -56.11, -78.5, 0.969, 0.639, 1.06],
    [F + 0.129, 2.84, 26.86, -39.79, -49.74, 0.972, 0.77, 1.049],
    [F + 0.209, 1.49, 23.52, -3.12, 0.76, 0.99, 0.846, 1.008],
    [F + 0.273, 0.46, 22.3, 24.53, 19.29, 1, 0.953],
    [F + 0.339, -0.31, 21.64, 31.1, 23.82],
    rest(T),
  ];
}
// The first and last half-beats have very different lengths. Give the
// wrist a common velocity for the short run through the wrap. Keep the
// original timing, height and ordering of every measured key press.
function typingTracks(spec, side, body) {
  const tracks = project(keys(spec, side, body).map(typingSupport)),
    E = spec.enter,
    F = E + spec.hold;
  for (const rows of Object.values(tracks)) {
    const first = rows.findIndex(([t]) => t === E),
      last = rows.findIndex(([t]) => t === F);
    const [a, p] = rows[last - 1],
      [b, q] = rows[first + 1],
      v = rows[first][1];
    const left = (v - p) / (F - a),
      right = (q - v) / (b - E);
    const slope = left * right > 0 ? (2 * left * right) / (left + right) : 0;
    const dt = 1 / 60;
    const pad = (t, d) => [t + d, v + d * slope * 0.9 + (smooth(rows, t + d, spec)[0] - v) * 0.1];
    const enter = pad(E, dt),
      leave = pad(F, -dt);
    rows.splice(last, 0, leave);
    rows.splice(first + 1, 0, enter);
  }
  return tracks;
}
export function reaching(spec, body, s) {
  const name = spec.id;
  if (s === -1 && name === "thinking")
    return { view: "chin", ...project(thinking(spec, body).map(cradle)) };
  if (s === 1 && name === "waiting-permission")
    return { view: "open", ...project(waiting(spec).map(showPalm)) };
  if (s === 1 && name === "notification")
    return { view: "open", ...project(reminder(spec).map(wavePalm)) };
  if (s === -1 && name === "error")
    return { view: "heart", ...project(worry(spec).map(chestPalm)) };
  if (name === "working") return { view: "keys", ...typingTracks(spec, s, body) };
  const p = body.passive();
  return { ...p, upper: shift(p.upper, spread), wrist: shift(p.wrist, relaxed) };
}
