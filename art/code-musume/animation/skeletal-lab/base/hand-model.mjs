// Local right-hand coordinates. +X runs to the little finger, +Y along
// the palm, +Z out of the back of the hand. The other hand is mirrored
// at projection, so none of the five finger chains gets re-labelled.
export const digits = ["little", "ring", "middle", "index", "thumb"];
export const rad = Math.PI / 180,
  cos = Math.cos,
  sin = Math.sin,
  PI = Math.PI;
export const clamp = (t) => Math.min(1, Math.max(0, t)),
  lerp = (a, b, x) => a + (b - a) * x;
export const smooth = (a, b, t) => {
  const f = clamp((t - a) / (b - a));
  return f * f * (3 - 2 * f);
};
export const add = (a, b) => a.map((x, j) => x + b[j]),
  mul = (a, w) => a.map((x) => x * w);
export const delta = (x, y) => x.map((a, j) => a - y[j]),
  dot = (v, w) => v.reduce((x, a, i) => x + a * w[i], 0);
export const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
export const unit = (v) => mul(v, 1 / Math.max(0.000001, Math.hypot(...v)));
export const between = (a, b, t) => a.map((x, j) => lerp(x, b[j], t));
export const lengths = [
  [7.55, 4.38, 3.82],
  [9.19, 6.46, 4.35],
  [9.98, 6.85, 4.72],
  [9.35, 6, 4.21],
  [10.43, 8.46, 6.19], // mobile metacarpal, proximal and distal thumb phalanges
];
export const radii = [3.3, 3.68, 3.77, 3.84, 4.23];
// Pose entries: longitudinal roll, pitch towards the camera, then
// abduction, MCP, PIP and DIP angles (thumb elevation and opposition last).
export const poses = {
  rest: [
    40,
    4,
    [-1, 28, 31, 16],
    [0.7, 20, 26, 13],
    [-1.2, 15, 20, 10],
    [-2.8, 15, 14, 8],
    [-19, 24, 10, 24, 25],
  ],
  loose: [
    66,
    6,
    [2, 31, 27, 11],
    [0.5, 26, 22, 11],
    [-1, 22, 16, 9],
    [-4, 14, 14, 6],
    [-43, 17, 9, 9, 5],
  ],
  // Palmar view, thumb towards the centre of the screen when raised.
  turn: [
    102,
    5,
    [7, 19, 24, 10],
    [3, 16, 18, 9],
    [-1, 14, 15, 7],
    [-7, 8, 12, 6],
    [-50, 10, 8, 12, 2],
  ],
  open: [
    177,
    7,
    [16.5, 10, 13, 7],
    [6.8, 5, 9, 5],
    [-1.8, 3, 6, 4],
    [-11.6, 7, 8, 5],
    [-52, 7, 7, 10, 1],
  ],
  wave: [
    169,
    12,
    [17, 14, 18, 7],
    [7, 8, 11, 6],
    [-2.2, 5, 9, 4],
    [-11, 7, 9, 4],
    [-53, 8, 8, 12, 3],
  ],
  // Finger roots move up to the chin as the last three fingers curl in.
  chinMid: [
    12,
    24,
    [2, 41, 62, 21],
    [1, 38, 60, 21],
    [-2, 34, 53, 19],
    [-2, 12, 14, 6],
    [-41, 12, 8, 21, 7],
  ],
  // The PIP knuckles sit below the raised index, leaving the contour
  // of the chin visible. Flex the three MCP joints before curling the tips.
  chin: [
    -24,
    8,
    [-0.75, 80, 93, 45],
    [-1.75, 81.15, 92, 43],
    [1.1, 82.1, 93, 40],
    [15, 6, 8.5, 6],
    [-64, -3, -11, -3, -5],
  ],
  keysMid: [
    4,
    43,
    [3, 23, 37, 12],
    [0.5, 21, 32, 14],
    [-1, 20, 29, 15],
    [-5, 16, 33, 10],
    [-47, 13, 5, 21, 6],
  ],
  keys: [
    -49,
    69,
    [5, 43, 71, 28],
    [1, 37, 74, 29],
    [1, 34, 74, 33],
    [-3, 29, 75, 28],
    [-49, 14, 7, 22, 9],
  ],
  heartMid: [
    34,
    14,
    [2, 25, 22, 10],
    [1, 19, 21, 9],
    [-1, 17, 19, 8],
    [-3, 13, 12, 6],
    [-36, 15, 12, 15, 8],
  ],
  heart: [
    20,
    6,
    [-1, 16, 13, 7],
    [0.1, 9, 9, 5],
    [1, 6, 7, 3],
    [0.5, 6, 7, 5],
    [-41, 16, 11, 14, 6],
  ],
};
export function blendPose(a, b, f) {
  return a.map((x, i) => (Array.isArray(x) ? between(x, b[i], f) : lerp(x, b[i], f)));
}
// Anatomical motion paths, parameterized independently from the speed
// of the arm. A turn passes through the edge-on view, never via a flip.
export const families = {
  chin: [
    [0, "rest"],
    [0.45, "chinMid"],
    [1, "chin"],
  ],
  keys: [
    [0, "rest"],
    [0.61, "keysMid"],
    [1, "keys"],
  ],
  heart: [
    [0, "rest"],
    [0.49, "heartMid"],
    [1, "heart"],
  ],
  open: [
    [0, "rest"],
    [0.22, "loose"],
    [0.52, "turn"],
    [1, "open"],
  ],
  wave: [
    [0, "rest"],
    [0.22, "loose"],
    [0.52, "turn"],
    [1, "wave"],
  ],
};
export function action(type, f) {
  const steps = families[type];
  if (!steps) return blendPose(poses.rest, poses.rest, 0);
  let i = 1;
  while (i < steps.length - 1 && f > steps[i][0]) i++;
  const l = steps[i - 1],
    r = steps[i],
    t = clamp((f - l[0]) / (r[0] - l[0]));
  return blendPose(poses[l[1]], poses[r[1]], t);
}
export function skeleton(params) {
  const [roll, pitch, ...bend] = params,
    cr = cos(roll * rad),
    sr = sin(roll * rad),
    cp = cos(pitch * rad),
    sp = sin(pitch * rad);
  const origin = 6;
  const vector = ([x, y, z]) => [
    cr * x + sr * z,
    sp * sr * x + cp * y - sp * cr * z,
    -cp * sr * x + sp * y + cp * cr * z,
  ];
  const point = ([x, y, z]) => add([0, origin, 0], vector([x, y - origin, z]));
  const hand = (x, y, z) => point([x, y, z]);
  const surface = (x, y, z) => point([x, y, z]);
  const roots = [
    [10.15, 22.61, -1.37],
    [3.62, 25.52, -0.05],
    [-2.9, 26.28, 0.58],
    [-9.98, 24.97, -0.17],
    [-5.82, 9, -1.63],
  ];
  const chains = roots.map((root, i) => {
    const [yaw, a, b, c, twist] = bend[i],
      thumb = i === 4;
    const steps = thumb
      ? [
          [yaw, c],
          [yaw + a, c + twist],
          [yaw + a + b, c + twist + 2],
        ]
      : [
          [yaw, a],
          [yaw * 0.92, a + b],
          [yaw * 0.81, a + b + c],
        ];
    const bones = [point(root)],
      dirs = [];
    for (const [j, [angle, f]] of steps.entries()) {
      const dir = vector([
        sin(angle * rad) * cos(f * rad),
        cos(angle * rad) * cos(f * rad),
        -sin(f * rad),
      ]);
      dirs.push(dir);
      bones.push(add(bones[j], mul(dir, lengths[i][j])));
    }
    return { base: root, pts: bones, dirs, thumb, r: radii[i] };
  });
  return { chains, hand, vector, surface, roll, pitch };
}
// Generate swept rings on the posed hand. All joints keep their actual
// 3D length. Shortening only appears when the result is projected.
export function surfaces(rig, emit) {
  const { chains, hand, vector, roll, pitch } = rig;
  const n = 56;
  const row = (fn) => Array.from({ length: n }, (_, i) => fn((i * 2 * PI) / n));
  const beam = (id, points) => {
    for (let j = 1; j < points.length; j++)
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n,
          a = points[j - 1],
          b = points[j];
        emit(id, a[i], a[k], b[k]);
        emit(id, a[i], b[k], b[i]);
      }
  };
  const palm = [];
  // sections: length, half span, dorsopalmar depth, centre x, centre z
  for (const [y, rx, rz, cx, cz] of [
    [-0.5, 10.95, 7.7, 0, 0],
    [0, 10.95, 7.7, 0, 0],
    [2.5, 10.87, 7.64, 0, 0],
    [5, 10.96, 7.68, 0, 0],
    [7.5, 11.72, 7.97, -0.18, -0.1],
    [10, 12.72, 8.08, -0.44, -0.15],
    [13, 13.61, 7.83, -0.54, -0.1],
    [17, 14.29, 7.14, -0.48, 0.08],
    [20, 14.42, 6.28, -0.31, 0.16],
    [22, 14.22, 5.35, -0.16, 0.16],
    [24, 13, 4.53, -0.58, 0.16],
    [25.4, 11.07, 3.54, -1, 0.18],
    [26.65, 8.89, 2.54, -1, 0.11],
    [27.35, 6.2, 1.37, -1.25, 0.12],
    [27.65, 1.4, 0.22, -1.3, 0.15],
  ]) {
    palm.push(
      row((f) => {
        const angle = f + roll * rad,
          p = cos(angle),
          q = sin(angle),
          off = (d, pow) => Math.sign(d) * Math.abs(d) ** pow;
        const s = smooth(3, 21, y);
        const u = cx + rx * off(p, 1 - s * 0.21),
          z = cz + rz * off(q, 1 - s * 0.18) - 0.83 * s * p * p;
        const pt = hand(u, y, z);
        const bind = [cos(f) * 10.95 + 0.13, y, 7.7 * sin(f)];
        const xyz = between(bind, pt, smooth(0.36, 14, y));
        return [...xyz, u, y, z];
      }),
    );
  }
  beam(0, palm);
  for (const [i, { base, pts, dirs, r, thumb }] of chains.entries()) {
    const rings = [];

    const lateral = vector([1, 0, 0]),
      up = vector([0, 1, 0]);
    let R = thumb ? vector([0.73, 0.67, 0]) : lateral;
    const section = (o, tan, rx, ry, d) => {
      const N = unit(cross(R, tan));
      R = unit(cross(tan, N));
      rings.push(
        row((a) => {
          const p = add(o, add(mul(R, rx * cos(a)), mul(N, ry * sin(a))));
          return [...p, cos(a), d, sin(a)];
        }),
      );
    };
    const tangent = (j) =>
      j === 0
        ? unit(add(mul(up, thumb ? 0.36 : 0.94), dirs[0]))
        : j === 3
          ? dirs[2]
          : unit(add(dirs[j - 1], dirs[j]));
    const start = thumb
      ? hand(-4.1, 5.2, -0.93)
      : hand(base[0] * 0.79, base[1] - 6.2, base[2] - 0.22);
    section(start, unit(delta(pts[0], start)), r * 0.6, r * 0.74, -6);
    section(between(start, pts[0], 0.62), tangent(0), r * 1.09, r * 1.16, -2);
    section(pts[0], tangent(0), r * 1.085, r * 1.13, 0);
    let h = 0;
    for (let j = 0; j < 3; j++) {
      const L = lengths[i][j];
      const width = thumb ? [1.14, 0.94, 0.764][j] : [0.986, 0.898, 0.839][j];
      const end = thumb ? [1.028, 0.861, 0.689][j] : [0.945, 0.874, 0.77][j];
      const last = j === 2,
        att = last ? L - 0.66 * r : L;
      const center = add(pts[j], mul(dirs[j], att * 0.52));
      section(center, dirs[j], r * width, r * width * (j === 0 ? 1.045 : 1), h + att * 0.52);
      const tip = add(pts[j], mul(dirs[j], att));
      section(tip, tangent(j + 1), r * end, r * end, h + att);
      if (last)
        for (let q = 1; q <= 8; q++) {
          const a = ((PI / 2) * q) / 8;
          const v = att + (L - att) * sin(a);
          section(add(pts[j], mul(dirs[j], v)), dirs[j], r * end * cos(a), r * end * cos(a), h + v);
        }
      h += L;
    }
    beam(i + 1, rings);
  }
  // Thenar eminence joins the thumb to the palm, including edge-on views.
  const thumb = chains[4],
    a = hand(-4.9, 7, -2.6),
    z = thumb.pts[1];
  const join = [];
  for (let k = 0; k <= 16; k++) {
    const f = (k * PI) / 16,
      t = 0.398 - 0.528 * cos(f);
    const center = between(a, z, t),
      rx = 5.32 * sin(f),
      ry = 5.03 * sin(f);
    const n1 = unit(cross(vector([0, 0, 1]), unit(delta(z, a)))),
      n2 = unit(cross(unit(delta(z, a)), n1));
    join.push(
      row((u) => [...add(center, add(mul(n1, rx * cos(u)), mul(n2, ry * sin(u)))), 0, 10, 0]),
    );
  }
  beam(6, join);
}
