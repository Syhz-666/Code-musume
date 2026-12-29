import {
  cuts,
  fabricPanels,
  footInset,
  installGarment,
  lerp,
  mix,
  mixDrape,
  sides,
  smooth,
} from "./garment.mjs";

// Fitting in the common rig's unscaled model coordinates. Artwork
// coordinates are in the original atlases. Only costume slots receive poses.
// Cubic interpolation through a handful of material landmarks. The
// abscissae are rows of the original painting (or seconds for animation).
function through(keys, t, match) {
  const i = keys.findIndex((k) => k[0] > t);
  if (i < 1) return keys[i === 0 ? 0 : keys.length - 1].slice(1);
  const p = keys[Math.max(0, i - 2)],
    a = keys[i - 1],
    b = keys[i],
    q = keys[Math.min(keys.length - 1, i + 1)];
  const span = b[0] - a[0],
    u = (t - a[0]) / span;
  return a.slice(1).map((v, j) => {
    const k = j + 1,
      m = match?.get(a)?.[j] ?? (b[k] - p[k]) / (b[0] - p[0]),
      n = match?.get(b)?.[j] ?? (q[k] - v) / (q[0] - a[0]);
    return mix(v, b[k], u * u * (3 - 2 * u)) + span * u * (1 - u) * ((1 - u) * m - u * n);
  });
}

// Separate the rear train at the fold that runs down the left of the
// slit. Leave out the rosette of the old painted-in sleeve.
const trainSeam = [
  [370, 378],
  [419, 375],
  [478, 370],
  [539, 364],
  [590, 358],
  [660, 341],
  [720, 323],
  [788, 299],
  [876, 257],
  [920, 228],
  [945, 219],
  [976, 253],
  [1009, 211],
];
// Inner face of the raised sleeve follows the two inked scallops of the
// fourth sleeve, ending before the rosette on the outside of the dress.
const innerEdges = [
  [311, 1266, 1423],
  [340, 1272, 1422],
  [380, 1290, 1424],
  [417, 1307, 1428],
  [434, 1312, 1421],
  [452, 1310, 1403],
  [462, 1309, 1399],
  [512, 1302, 1407],
  [555, 1294, 1417],
  [593, 1285, 1424],
  [617, 1280, 1417],
  [643, 1274, 1395],
  [681, 1264, 1380],
  [743, 1245, 1382],
  [766, 1239, 1380],
];
function liftedFold(u, t) {
  const at = (u - 0.048) / 0.743;
  const y = mix(
    353,
    766 - 51 * at,
    t * (0.53 + 0.47 * t + 0.06 * Math.sin(Math.PI * t) * smooth(0.33, 0.78, t)),
  );
  const [left, right] = through(innerEdges, y);
  return [mix(left, right, at), y];
}
// Cut the white bias on the stitch. The knot belongs to the outer face.
const trimUnder = [
  [1381, 714],
  [1404, 700],
  [1424, 687],
  [1456, 674],
  [1480, 666],
  [1493, 661],
  [1512, 648],
  [1536, 619],
  [1552, 586],
  [1562, 591],
  [1582, 582],
];
function reverseUV(u, t) {
  const x = mix(1381, 1582, u);
  const [end] = through(trimUnder, x);
  return [x, mix(end - 0.4, 880, t)];
}

// Keep both inked hems on the lining. The spreading sides are tapered
// in the source artwork, so a rectangular crop would cut both edges off.
const liningEdges = [
  [95, 1141, 1283],
  [138, 1122, 1302],
  [186, 1101, 1324],
  [237, 1077, 1347],
  [284, 1055, 1369],
  [331, 1032, 1393],
  [352, 1018, 1408],
];
const scallop = [
  [0, 199, 478],
  [0.15, 178, 478],
  [0.28, 167, 459],
  [0.43, 164, 432],
  [0.56, 169.2, 403],
  [0.73, 176, 373],
  [1, 189, 330],
];
// When the forearm is upright the cloth reaches one fold farther
// down the dress before turning back towards the elbow.
const chinScallop = [
  [0, 248, 600],
  [0.15, 187, 589],
  [0.28, 152, 554],
  [0.43, 153, 504],
  [0.56, 164, 441],
  [0.73, 174, 381],
  [1, 189, 330],
];
// The second cut contains the folds that fan out from the elbow.
function outerUV(u, t) {
  const left = 508 + 39 * (1 - t) ** 4 + 38 * t ** 3;
  return [mix(602, left, u), 201 + 177 * t];
}
// Pearl-edged ribbon. Unroll the unembroidered half of the arm ring
// between its two ink lines. Its underside catches the same violet shade.
const bandCut = [
  [0, 1022, 133.75, 1015, 175],
  [0.25, 1030, 136, 1022, 178.55],
  [0.5, 1038.5, 140.76, 1030, 183.82],
  [0.75, 1045, 147.6, 1037.5, 191],
  [0.92, 1049.3, 154.5, 1039.7, 195.8],
  [1, 1049, 164, 1041, 199.1],
];
function bandUV(u, t) {
  const [x, y, a, b] = through(bandCut, Math.abs(2 * u - 1));
  const arc = 4 * t * (1 - t) * smooth(0.36, 0.5, Math.abs(u - 0.5));
  return [mix(x, a, t) + 1.12 * arc, mix(y, b, t)];
}

// The violet inside of the third sleeve, including its dark return edge.
const openingEdges = [
  [906, 266, 286],
  [915, 259, 292],
  [930, 251, 296],
  [944, 244, 296],
  [964, 234, 290],
  [981, 223, 280],
  [996, 211, 267],
  [1006, 199, 256],
];
function liningUV(u, t) {
  const x = mix(906, 1006, u);
  const [top, bottom] = through(openingEdges, x);
  return [x, mix(top + 5, bottom - 0.9, t)];
}
const fittingCuts = [
  ...cuts.filter(([name]) => /^(jewel|garter|heel\.|shoe\.)/.test(name)),
  // A turned-out left-of-screen sleeve still shows its embroidered
  // roundel in the wave. Follow the circular edge of the painted knot.
  [
    "knot.r",
    "sleeves",
    [1246, 782, 1304, 841],
    32,
    2,
    (u, t) => [
      1275.1 + 28.6 * t * Math.cos(u * 2 * Math.PI),
      811.2 + 28.2 * t * Math.sin(u * 2 * Math.PI),
    ],
  ],
  ["lining", "gown", [967, 60, 1457, 459], 20, 32],
  ["train", "gown", [94, 850, 371, 1009], 24, 21],
  [
    "gown",
    "gown",
    [94, 30, 977, 1009],
    54,
    130,
    (u, t) => {
      const y = mix(30, 1009, t),
        [edge] = through(trainSeam, y);
      const l = mix(321, edge, smooth(313, 405, y));
      return [mix(l, 956 + 21 * smooth(0.76, 0.85, t), u), y];
    },
  ],
  ...sides.flatMap(([side]) => [
    ["shoulder" + side, "limbs", [635, 435, 840, 612], 14, 30],
    ["silk" + side, "sleeves", [53, 109, 321, 943], 28, 94],
    [
      "flap" + side,
      "sleeves",
      [146, 175, 273, 309],
      33,
      24,
      (u, t) => {
        const x = mix(146, 273, u);
        const [y] = through(
          [
            [146, 310],
            [152, 289],
            [160, 279],
            [177, 269],
            [200, 258],
            [230, 246],
            [248, 232],
            [263, 211],
            [274, 177],
            [295, 191],
            [311, 194],
          ],
          x,
        );
        return [x, mix(175, Math.max(175, y + 1.6), t)];
      },
    ],
    [
      "inner" + side,
      "gown",
      [1010, 95, 1418, 352],
      22,
      52,
      (u, t) => {
        const y = mix(95, 352, t),
          [l, r] = through(liningEdges, y);
        return [mix(l - 7, r + 7, u), y];
      },
    ],
    ["reverse" + side, "sleeves", [1210, 353, 1450, 780], 32, 48, liftedFold],
    ["bias" + side, "veils", [1381, 546, 1582, 880], 32, 27, reverseUV],
    ["sleeve" + side, "sleeves", [501, 195, 610, 374], 28, 24, outerUV],
    ["pleat" + side, "sleeves", [501, 195, 610, 374], 28, 24, (u, t) => outerUV(t, 1 - u)],
    ["edging" + side, "sleeves", [573, 384, 574, 385], 112, 1],
    ["opening" + side, "sleeves", [906, 198, 1006, 299], 28, 8, liningUV],
    ["cuff" + side, "sleeves", [1009, 130, 1051, 200], 32, 14, bandUV],
  ]),
];

export function installFitting(rig, images) {
  installGarment(rig, images, {
    cuts: fittingCuts,
    forearmEdge: 718,
    order(base, cloth) {
      const piece = (name) => cloth.find((v) => v.id === "cx." + name);
      const part = (id) => base.find((v) => v.id === id);
      const backs = sides.flatMap(([side]) => [
        piece("inner" + side),
        piece("silk" + side),
        piece("reverse" + side),
        piece("bias" + side),
      ]);
      const sleeves = sides.flatMap(([side]) => [
        piece("opening" + side),
        ...base.filter((v) => v.id.startsWith("fore" + side)),
        ...base.filter((v) => v.id.startsWith("hand" + side)),
        piece("cuff" + side),
        piece("sleeve" + side),
        piece("pleat" + side),
        piece("edging" + side),
        piece("flap" + side),
      ]);
      return [
        ...base.slice(0, base.indexOf(part("thigh.r"))),
        piece("lining"),
        piece("train"),
        ...sides.flatMap(([s]) => [piece("heel" + s), part("thigh" + s), part("shin" + s)]),
        part("instep.l"),
        piece("shoe.l"),
        piece("shoulder.r"),
        piece("shoulder.l"),
        piece("garter"),
        piece("gown"),
        part("instep.r"),
        piece("jewel"),
        piece("shoe.r"),
        ...backs,
        piece("knot.r"),
        ...base.slice(base.indexOf(part("head-face"))).filter((v) => !v.id.startsWith("hand.")),
        ...sleeves,
      ];
    },
  });
}

function fittingSurface(panel, s, position) {
  const { pixel, points, slot } = panel;
  for (let i = 0; i < pixel.length; i += 2) {
    const [x, y] = position(pixel[i], pixel[i + 1], i);
    points[i] = x * s;
    points[i + 1] = 729 - y;
  }
  slot.deform = points;
}

// Sparse tailoring keys, in Codex reference seconds. Each row describes
// the middle fold, rosette x/y, its swing in degrees and tug on the train.
// They are offsets from the moving arm, not recorded vertices or frames.
// The two entries bracketing a loop use the same value AND tangent.
const restSilk = [0, 0, 0, 0, 0];
const silkPaths = {
  idle: [
    [0, ...restSilk],
    [0.14, ...restSilk],
    [0.93, 1.6, 1, -1, -0.8, 0.6],
    [1.82, 4, 5.2, -1.7, -1.2, 1.5],
    [2.67, 1.5, 4, -0.4, -0.6, 1],
    [3.54, -3, -1, 1.3, 0.6, -0.4],
    [4.19, -3.7, -6, 1.5, 1.5, -1.4],
    [5.14, 1.4, -1.5, 0.1, -0.3, -0.1],
    [5.94, 3.6, 4.7, -1.4, -1.1, 1.4],
    [6.81, 0.5, 3.1, -0.5, 0, 0.6],
    [7.61, -3.1, -3.6, 1.1, 1, -1],
    [8.25, -1.8, -4.5, 0.8, 0.7, -1.3],
    [9.08, 0.7, 0.4, -0.2, -0.2, 0.3],
    [10, ...restSilk],
    [243 / 24, ...restSilk],
  ],
  // The elbow leads the silk on the lift. On each return the tip is
  // still moving outward after the fingers have turned toward the face.
  notification: [
    [0, ...restSilk],
    [0.085, ...restSilk],
    [0.2, -3, -5, -5, 3, -0.3],
    [0.32, -5, -8, -19, 4, -0.9],
    [0.47, 6, 1, -39, -2, 0.5],
    [0.61, 14, 21, -58, -8, 2.8],
    [0.73, 16, 34, -72, -14, 4.3],
    [0.84, 9, 24, -69, -11, 3.9],
    [1.02, -3, -9, -54, 1, 0.6],
    [1.13, 0, -12, -50, 4, -1.4],
    [1.29, 12, 8, -60, -4, 0.6],
    [1.41, 13, 20, -64, -9, 2.2],
    [1.62, -1, -6, -52, 2, 0.2],
    [1.76, -2, -16, -49, 5, -1.3],
    [1.91, 12, 8, -60, -4, 0.8],
    [2.02, 13, 18, -63, -8, 2.2],
    [2.22, -1, -6, -52, 2, 0.2],
    [2.36, -2, -16, -49, 5, -1.3],
    [2.51, 12, 8, -60, -4, 0.8],
    [2.62, 13, 18, -63, -8, 2.2],
    [2.82, -1, -5, -52, 2, 0.2],
    [2.96, -2, -15, -49, 5, -1.3],
    [3.15, 11, 6, -59, -3, 0.4],
    [3.27, 14, 23, -65, -9, 2.6],
    [3.41, 9, 19, -59, -8, 2.4],
    [3.56, 1, 6, -36, -4, 1],
    [3.65, -2, -4, -15, 1, -1],
    [3.76, 0, -1, -1, 0, 0],
    [3.815, ...restSilk],
    [96 / 25, ...restSilk],
  ],
  done: [
    [0, ...restSilk],
    [0.035, ...restSilk],
    [0.2, -4, -2, -8, 1, 0.5],
    [0.36, -3, -8, -4, 2, -1.4],
    [0.58, 4, -3, 4, -1, 0.6],
    [0.86, 7, 11, -2, -3, 2.5],
    [1.19, 3, 5, -3, -1, 1],
    [1.57, 3, 3, -2, 0, 0.7],
    [2.05, 1, 3, 0, -0.5, 0.5],
    [2.49, -1, -2, 1, 0.8, -0.7],
    [2.75, ...restSilk],
    [91 / 32, ...restSilk],
  ],
  error: [
    [0, ...restSilk],
    [0.13, ...restSilk],
    [0.9, -1, -1.5, 0.6, 0.4, -0.4],
    [1.22, 0, 0, 0, 0, 0],
    [1.39, 2, 5, -5, -4, 1.3],
    [1.52, -10, 7, -15, -5, 2],
    [1.64, -23, -7, -25, -2, 1.2],
    [1.75, -36, -34, -41, 0, -1.7],
    [1.86, -42, -65, -58, 3, -3.7],
    [47 / 24, -44, -82, -69, 6, -4],
    [2.09, -46, -88, -71, 7, -5],
    [2.32, -42, -83, -68, 5, -3],
    [2.94, -43, -82, -68, 6, -2],
    [3.59, -42, -80, -67, 5, -2.4],
    [4.03, -42, -83, -68, 5, -3],
    [4.21, -46, -88, -71, 7, -5],
    [103 / 24, -44, -82, -69, 6, -4],
    [4.358, -43, -75, -63, 5, -3.5],
    [4.435, -34, -48, -43, 1, -0.5],
    [4.515, -17, -18, -17, -3, 1.2],
    [4.64, 3, 7, -2, -2, 1.1],
    [4.834, -0.5, -2, 0, 0.6, -0.5],
    [5, ...restSilk],
    [5.075, ...restSilk],
  ],
  sleeping: [
    [0, ...restSilk],
    [0.14, ...restSilk],
    [0.62, -1, -0.5, -0.6, 0.2, -0.2],
    [1.14, -2.6, -3, -2, 1, -0.7],
    [36 / 24, -3.6, -5, -2.4, 1.1, -1],
    [1.86, -4.8, -6.5, -3.2, 1.6, -1.3],
    [2.36, -5.6, -8.1, -4, 2, -1.5],
    [2.92, 2, -2, 0.2, 0.2, 0],
    [3.44, 4.4, 6.6, 2.2, -1.6, 1.4],
    [3.92, 1.7, 3.7, 0.3, -0.9, 0.7],
    [4.3, -2.5, -3, -1.9, 0.6, -0.6],
    [107 / 24, -3.6, -5, -2.4, 1.1, -1],
    [4.56, -3.8, -5.4, -2.5, 1.3, -1],
    [4.89, -0.5, -1, 0, 0.2, -0.3],
    [5.13, ...restSilk],
    [125 / 24, ...restSilk],
  ],
  working: [
    [0, ...restSilk],
    [0.28, ...restSilk],
    [0.45, 5, 14, -3, -5, 1],
    [0.59, 2, 32, -9, -10, 2],
    [0.72, -8, 27, -17, -10, 3],
    [0.89, -18, 6, -28, -7, 1],
    [1.08, -27, -20, -36, -3, -1],
    [1.26, -33, -38, -39, 0, -2],
    [34 / 24, -34, -43, -39, 1, -2],
    [1.59, -33, -42, -39, 0, -1],
    [2.3, -34, -45, -39, 2, -1],
    [3.11, -33, -42, -40, 0, 0],
    [3.73, -34, -44, -39, 1, -1],
    [4.39, -33, -44, -39, 2, -3],
    [110 / 24, -34, -43, -39, 1, -2],
    [4.76, -33, -42, -39, 0, -1],
    [4.862, -26, -24, -34, -1, 1],
    [4.95, -4, 12, -20, -5, 2],
    [5.016, 3, 30, -11, -10, 3],
    [5.127, 3, 12, -3, -6, 2],
    [5.25, ...restSilk],
    [127 / 24, ...restSilk],
  ],
  thinking: [
    [0, ...restSilk],
    [0.33, ...restSilk],
    [0.5, -3, -15, -6, 0, -1],
    [0.66, -20, -31, -16, 4, -2],
    [0.8, -30, -49, -27, 5, -4],
    [0.94, -42, -66, -45, 7, -5],
    [1.12, -50, -84, -72, 7, -6],
    [1.28, -50, -92, -83, 5, -4],
    [1.56, -47, -90, -82, 3, -2],
    [1.76, -45, -88, -82, 2, -1],
    [46 / 24, -46, -89, -82, 2, -1],
    [2.1, -46, -89, -82, 2, -1],
    [2.88, -45, -91, -83, 4, -2],
    [3.48, -44, -88, -81, 3, -1],
    [4.29, -46, -90, -82, 1, 0],
    [5.06, -44, -88, -82, 2, -1],
    [5.49, -45, -88, -82, 2, -1],
    [136 / 24, -46, -89, -82, 2, -1],
    [5.742, -46, -89, -82, 2, -1],
    [5.82, -44, -79, -68, 4, -3],
    [5.93, -23, -50, -29, 5, -3],
    [6.025, -4, -22, -11, 4, -1],
    [6.132, 4, -2, -4, 0, 2],
    [6.26, 1, 3, 0, -2, 1],
    [6.39, ...restSilk],
    [309 / 48, ...restSilk],
  ],
  "waiting-permission": [
    [0, ...restSilk],
    [0.26, ...restSilk],
    [0.39, -2, -10, -5, 3, 0],
    [0.55, -4, -26, -16, 7, -1],
    [0.74, 14, -20, -27, 8, -3],
    [0.94, 31, 27, -42, -9, -2],
    [1.17, 39, 64, -58, -16, 2],
    [1.29, 38, 68, -59, -17, 4],
    [1.444, 33, 55, -53, -13, 4],
    [1.542, 26, 38, -46, -8, 3],
    [38 / 24, 25, 36, -45, -8, 3],
    [1.637, 23, 31, -43, -7, 2],
    [1.739, 15, 10, -37, 0, 1],
    [1.97, 5, -20, -34, 6, -2],
    [2.18, 2, -25, -33, 8, -2],
    [2.48, 5, -18, -33, 5, -1],
    [2.92, 7, -15, -34, 4, 0],
    [3.46, 6, -15, -33, 4, 0],
    [3.93, 5, -17, -34, 5, -1],
    [4.19, 6, -17, -34, 5, -1],
    [4.285, 7, -15, -34, 4, -1],
    [4.354, 14, 2, -37, 0, 0],
    [4.431, 22, 27, -43, -6, 2],
    [108 / 24, 25, 36, -45, -8, 3],
    [4.544, 25, 37, -45, -8, 3],
    [4.668, 34, 54, -53, -13, 4],
    [4.766, 30, 36, -45, -10, 1],
    [4.88, 13, -5, -29, 3, -2],
    [4.982, -2, -21, -16, 7, -1],
    [5.132, -1, -6, -2, 3, 0],
    [5.244, ...restSilk],
    [127 / 24, ...restSilk],
  ],
};

function fittingMotion(actor, catalog) {
  const clips = new Map(catalog.map((spec) => [spec.id, spec]));
  const wave = actor.data.skeleton.animations.find((take) => take.name === "notification");
  const sharedWave = Boolean(wave.slots["hand.l"]);
  const seam = new Map();
  for (const spec of catalog) {
    const keys = silkPaths[spec.id];
    if (!keys) continue;
    // Equal offsets alone don't keep a cubic still. Pin both ends of
    // the resting spans so the silk never winds up before the arm moves
    // or springs past its hanging position after the hand lands.
    for (const k of [keys[0], keys[1], keys.at(-2), keys.at(-1)]) seam.set(k, restSilk);
    if (!spec.enter || spec.once) continue;
    const find = (t) => keys.findIndex((k) => Math.abs(k[0] - t) < 1e-6);
    const first = find(spec.enter),
      last = find(spec.enter + spec.hold);
    // At the open palm the loop approaches from opposite sides of the
    // crest. Use a turning point instead of borrowing the arrival speed
    // for the exit, which used to tug the hem briefly the wrong way.
    const p = keys[last - 1],
      q = keys[first + 1];
    const speed = restSilk.map((_, j) => {
      const v = keys[first][j + 1];
      const inRate = (v - p[j + 1]) / (keys[last][0] - p[0]);
      const outRate = (q[j + 1] - v) / (q[0] - keys[first][0]);
      return inRate * outRate > 0 ? (2 * inRate * outRate) / (inRate + outRate) : 0;
    });
    seam.set(keys[first], speed);
    seam.set(keys[last], speed);
  }
  function sample() {
    const spec = clips.get(actor.animation);
    const path = silkPaths[spec?.id];
    if (!path) return [restSilk, restSilk];
    const t = spec.seconds(actor.time);
    const offsets = through(path, t, seam);
    const follow = offsets.map((d, i) => d * (i === 4 ? 0.34 : 0.036));
    if (["idle", "done", "working", "sleeping"].includes(spec.id)) return [offsets, offsets];
    const right = spec.id === "waiting-permission" || (spec.id === "notification" && sharedWave);
    return right ? [follow, offsets] : [offsets, follow];
  }
  return mixDrape(actor, sample);
}

// The standing sole stays planted and the coat follows at its own depth.
// Shoulder and wrist targets are read, never written, by the tailor.
export function fitGarment(actor, catalog) {
  const { panels, bone, place } = fabricPanels(actor, fittingCuts);
  const sway = fittingMotion(actor, catalog);
  const update = actor.update.bind(actor);
  function fit(dt = 0) {
    const wind = sway(dt);
    const pull = (px, row) =>
      wind[px < 0 ? 0 : 1][4] *
      Math.sign(px) *
      smooth(364, 733, row) *
      smooth(33, 125, Math.abs(px));
    const [nx, ny] = bone("neck"),
      [cx, cy] = bone("chest"),
      [hx, hy] = bone("hips");
    const foot = bone("ankle.r"),
      knee = bone("shin.r");
    const u = ny - 286,
      lower = hy - 474;
    fittingSurface(panels.get("lining"), 1, (a, b) => {
      const f = smooth(77, 442, b);
      const width = mix(0.54, 0.36, smooth(1100, 1270, a));
      return [mix(hx - 20, -15, f) + (a - 1212) * width, 714 + (b - 448) * 0.78 + lower * (1 - f)];
    });
    fittingSurface(panels.get("train"), 1, (a, b) => {
      const f = smooth(851, 940, b);
      return [
        mix(-71 + (a - 273) * 0.22, (a - 514) * 0.449 - 12, f) + pull(-134, b),
        722 + (b - 1002) * 0.449,
      ];
    });
    place("jewel", [foot[0] + footInset, foot[1] - 53], 1213, 794, 0.158);
    place("garter", [knee[0] + 3, knee[1] - 73], 1213, 792, 0.285, 0.156);
    // Use the original asymmetrical silhouette once; an extra reflected
    // hem would stack two rosettes and close the slit in front of the leg.
    fittingSurface(panels.get("gown"), 1, (a, b) => {
      const top = smooth(164, 111, b),
        waist = smooth(201, 298, b);
      const px = (a - 514) * 0.449,
        py = 722 + (b - 1002) * 0.449;
      const dx = mix(mix(cx, nx, top), hx, waist) * smooth(923, 401, b);
      const dy = mix(mix(cy - 354 - 24, u - 32, top), lower - 8, waist) * smooth(925, 389, b);
      const drape = smooth(623, 955, b);
      const trail = Math.sign(px) * smooth(95, 184, Math.abs(px)) * drape;
      // Align the two free edges to the thigh and ankle. Keep the rear
      // shoe just beneath the front fold and the front instep uncovered.
      const split = smooth(400, 670, b);
      const bias = mix(9, 10, smooth(454, 507, a));
      const open = smooth(282, 394, a) * smooth(624, 526, a) * split;
      const raisedHem = smooth(417, 526, a) * smooth(750, 558, a) * smooth(781, 914, b);
      return [px + dx + trail * 12 + open * bias + pull(px, b), py + dy - 27 * raisedHem];
    });
    for (const [side, s] of sides) {
      const sole = bone("sole" + side),
        instep = bone("instep" + side);
      const roll = Math.atan2(sole[0] - instep[0], sole[1] - instep[1]);
      const inset = s * footInset;
      const anchor = [sole[0] - inset * Math.cos(roll), sole[1] + inset * Math.sin(roll)];
      for (const name of ["heel", "shoe"])
        place(name + side, anchor, s < 0 ? 1151 : 1261, 701, 0.349, roll);
      const limb = (id) => {
        const [a, b] = bone(id + side);
        return [s * a, b];
      };
      const S = limb("arm"),
        E = limb("forearm"),
        W = limb("wrist"),
        P = limb("palm");
      const B = lerp(S, E, 0.425),
        upperAngle = Math.atan2(E[0] - S[0], E[1] - S[1]);
      fittingSurface(panels.get("shoulder" + side), s, (a, b) => {
        const link = smooth(508, 611, b);
        // The upper arm tucks under the embroidered ring on both sides.
        const xx = (a - 738) * (0.218 - 0.035 * smooth(546, 602, b)),
          yy = (b - 607) * 0.296;
        return [
          mix(
            nx * s + 22 + (a - 682) * 0.347,
            B[0] + xx * Math.cos(upperAngle) + yy * Math.sin(upperAngle),
            link,
          ),
          mix(
            ny - 9 + (b - 450) * 0.292,
            B[1] - xx * Math.sin(upperAngle) + yy * Math.cos(upperAngle),
            link,
          ),
        ];
      });
      wristband(panels.get("cuff" + side), s, E, W, P);
      let drape = wind[s < 0 ? 0 : 1];
      if (s > 0 && actor.animation === "waiting-permission" && W[0] < E[0]) {
        // In the unadapted comparison the open palm faces inwards at
        // chest height. Let the weight hang from that wrist instead of
        // stretching the lining towards the outward-facing Codex pose.
        const wrap = smooth(0, 34, E[0] - W[0]) + smooth(0, 47, E[1] - W[1]);
        const weight = Math.min(1, wrap);
        const [fold, tip, rise, bank] = drape;
        drape = [
          mix(fold, -23 + fold * 0.13, weight),
          mix(tip, -53 + tip * 0.2, weight),
          mix(rise, -47 + rise * 0.3, weight),
          mix(bank, 0.32 * bank, weight),
        ];
      }
      suspendedSleeve(panels, side, s, B, E, W, drape, actor.animation === "error" && s < 0);
    }
  }
  actor.update = (dt) => {
    update(dt);
    fit(dt);
  };
  fit();
  return actor;
}

// Work in the forearm's reflected local space. The bracelet sits above
// the wrist pivot, with just the hand-side edge following the palm roll.
function wristband(panel, s, E, W, P) {
  const length = Math.hypot(W[0] - E[0], W[1] - E[1]),
    dx = (W[0] - E[0]) / length,
    dy = (W[1] - E[1]) / length;
  const palm = Math.hypot(P[0] - W[0], P[1] - W[1]) || 1;
  const turn = ((P[0] - W[0]) * dy - (P[1] - W[1]) * dx) / palm;
  const short = smooth(69, 43, length);
  fittingSurface(panel, s, (_x, _y, i) => {
    const u = ((i / 2) % 33) / 16 - 1,
      t = Math.floor(i / 66) / 14;
    const high = 1 - u * u;
    const corner = smooth(0.81, 1, Math.abs(u));
    const end = smooth(0.72, 1, Math.abs(2 * t - 1));
    const width =
      13.85 - 1.48 * t + 0.2 * short - 0.48 * Math.sin(t * Math.PI) - 0.58 * corner * end;
    const scallops = Math.cos(4 * Math.PI * u) * (1 - u * u * 0.5);
    const along =
      mix(-15.9 + 1.9 * short, 2.3, t) +
      (2.8 + 0.6 * short) * high +
      (t - 0.43) * 1.23 * scallops -
      2 * u * t * turn +
      corner * end * (1.48 - 2.45 * t);
    const across = u * width + 2 * t * turn;
    return [W[0] + dx * along + dy * across, W[1] + dy * along - dx * across];
  });
}

// Unfold a single strip of silk. Coordinates follow the three landmarks
// of the cut (embroidered arm ring, petal, lower knot). The visible side
// of the arm passes in front of the back of the opening and under its lip.
function suspendedSleeve(panels, side, s, B, E, W, [fold, tip, rise, bank], atChest) {
  const dx = W[0] - E[0],
    dy = W[1] - E[1],
    len = Math.hypot(dx, dy);
  const angle = (Math.atan2(dx, dy) * 180) / Math.PI;
  const inward = smooth(9, -57, angle);
  const palm = smooth(41, 128, angle);
  const chin = smooth(-56, -140, angle);
  const gatheredAtChest = atChest ? smooth(-42, -109, angle) : 0;
  const curled = inward - chin;
  const rest = 1 - palm - inward;
  const short = smooth(68, 44, len) * smooth(-134, -90, angle);
  const wrist = lerp(W, E, (16.4 + 3.4 * palm - 1.9 * chin - 3.4 * short) / len);
  const [ax, ay] = B,
    [ex, ey] = E,
    [wx, wy] = wrist;
  const tilt = Math.atan2(ex - ax, ey - ay) - 0.335;
  const kx = ax + 58 + tip;
  const ky = ay + 268 + rise * (s < 0 ? 1 - 0.38 * palm : 1) + gatheredAtChest * 20;
  const xmid = ex + 16 + fold + 8.5 * chin;
  const turn = (-bank * Math.PI) / 180;
  const midY = ey + 99 - 30 * chin - 8 * curled - 8 * palm;
  const laidOver = smooth(53, 112, angle);
  const petalX = ex + 9 - curled * 3 - chin * 23 + palm * 8;
  const petalY = ey + 20 - 12 * chin - 15 * curled - 2 * palm;
  // Roll and twist the upper fold independently of the drape below it.
  // From the lower third on, the unscaled rosette travels with the hem.
  const rows = [
    [109, 265, ax - 44 * 0.39 * Math.sin(tilt), ay - 44 * 0.39 * Math.cos(tilt), 0.41, tilt],
    [153, 265, ax, ay, 0.41, tilt],
    [191, 249, ax + 6 + 15 * Math.sin(tilt), ay + 15, 0.4, tilt],
    [
      247,
      228,
      mix(ax + 11, petalX, 0.52),
      mix(ay + 21, petalY, 0.48),
      0.36 - curled * 0.08,
      tilt * 0.55,
    ],
    [306, 214, petalX, petalY, 0.388 - 0.155 * curled - 0.09 * chin, tilt * 0.15 - 0.24 * curled],
    [
      397,
      214,
      mix(petalX, xmid, 0.43),
      mix(petalY, midY, 0.48),
      0.39 - 0.07 * curled - 0.135 * chin,
      0,
    ],
    [527, 211, xmid + 3 * curled + 4 * chin, midY, 0.398 - 0.05 * curled - 0.095 * chin, 0],
    [672, 162, mix(xmid, kx, 0.61) + 4 * chin, mix(midY, ky, 0.56), 0.41 - 0.092 * chin, 0],
    [751, 130, kx - 17 * Math.sin(turn), ky - 17 * Math.cos(turn), 0.42, turn],
    [791, 130, kx, ky, 0.42, turn],
    [943, 130, kx + 64 * Math.sin(turn), ky + 64 * Math.cos(turn), 0.42, turn],
  ];
  // Across the chest the wrist covers the top of the vertical pleat.
  // Pin its white edge to the elbow, let the lower two scallops tuck
  // behind it, then release the full width before the embroidery.
  const gatheredEdge = gatheredAtChest && [
    [313, 182, ex - 12],
    [406, 167, ex - 4],
    [475, 159, ex - 1],
    [540, 149, mix(ex, kx + 27, 0.34)],
    [605, 137, mix(ex, kx + 27, 0.62)],
    [670, 121, mix(ex, kx + 27, 0.82)],
    [713, 106, kx + 30],
    [752, 92, kx + 25],
    [796, 78, kx + 22],
  ];
  // The outer and inner faces share a travelling fold. Width transfers
  // between the faces as the forearm rolls, from the elbow down to the
  // hem. Neither piece flips through zero or changes texture in flight.
  function winding(v) {
    return smooth(44 + 3 * v, 88 + 7 * v, angle);
  }
  function cloth() {
    let row, span, roll, pressedEdge;
    return (x, y) => {
      if (y !== row) {
        row = y;
        span = through(rows, y);
        if (gatheredAtChest) pressedEdge = through(gatheredEdge, y);
        roll = smooth(203, 283, y) * winding(smooth(287, 879, y));
      }
      const [pivot, ox, oy, scale, incline] = span;
      const across = (pivot - x) * scale;
      const end = smooth(755, 936, y);
      const edge =
        roll *
        (1 - end) *
        ((1 - roll) * 43 + smooth(0.62, 1, roll) * 11 - 21 * smooth(406, 239, y));
      const body = smooth(294, 510, y);
      // Turn the embroidery out of sight at the moving crease instead
      // of squeezing the whole knot to a hairline against the lining.
      const knot = smooth(608, 751, y) * smooth(917, 832, y);
      const axis = roll * (-9 * knot + 21 * end);
      const tuck = (across - axis) * (1 - smooth(0.16, 0.97, roll));
      const u = mix(across * (1 - roll), tuck, body);
      const meet = mix(8, 9 - 36 * Math.sin(turn), end);
      const travel = mix(edge - end * roll * (6 + 64 * Math.sin(turn)), roll * meet, body);
      const px = ox + travel + u * Math.cos(incline);
      const py = oy - u * Math.sin(incline);
      if (!gatheredAtChest) return [px, py];
      const [edgeX, sideX] = pressedEdge;
      const d = x - edgeX;
      const width = 0.52 - 0.16 * smooth(47, 125, d) * smooth(579, 747, y);
      const weight = gatheredAtChest * smooth(325, 469, y) * smooth(793, 707, y);
      return [mix(px, sideX - d * width, weight), py];
    };
  }
  // At the start of a turn, the reverse sits exactly on the inner
  // scallop of the outward-facing cut, including the hooked lower tip.
  const turnEdge = [
    [252, 279],
    [308, 277],
    [348, 285],
    [388, 260],
    [431, 265],
    [483, 274],
    [536, 285],
    [550, 280],
    [585, 242],
    [600, 243],
    [606, 238],
    [665, 244],
    [729, 249],
    [750, 237],
    [781, 196],
    [803, 192],
    [822, 175],
    [842, 143],
    [856, 116],
    [865, 105],
    [885, 94],
    [914, 85],
    [933, 82],
  ];
  function innerFold(row) {
    const [pivot, ox, oy, width, slope] = through(rows, row);
    const distance = (pivot - through(turnEdge, row)[0]) * width;
    return [ox + distance * Math.cos(slope), oy - distance * Math.sin(slope)];
  }
  const centreline = winding(0) && [
    [ey - 59, ex + 12],
    [ey + 5, ex + 20 + fold * 0.29],
    [midY, xmid],
    [ky, kx],
    [ky + 68, kx + 28 * Math.sin(turn)],
  ];
  function under(tip) {
    const part = panels.get((tip ? "bias" : "reverse") + side);
    // Before the arm rolls the reverse has zero projected area.
    // Don't rebuild the entire hidden panel on every keystroke.
    if (!winding(0)) {
      part.points.fill(0);
      part.slot.deform = part.points;
      return;
    }
    const length = tip ? 27 : 48;
    const edge = (across) => ky + 16 - 36 * across - 6 * smooth(0.63, 1, across) + (tip ? -2 : 2);
    const start = ey + 8 - 21 * smooth(95, 133, angle);
    const foldAt = (t) => innerFold(tip ? mix(759, 932, t) : mix(252, 759, t));
    function project(u, t, crease) {
      const across = tip ? (u - 0.102) / 0.8 : (u - 0.048) / 0.743;
      const measured = tip ? mix(edge(across), ky + 77, t) : mix(start, edge(across), t);
      const guide = crease[1];
      const q = winding(smooth(ey, ky + 50, guide));
      const y0 = mix(guide, measured, q),
        center = through(centreline, y0)[0];
      const sewn = tip
        ? (across - 0.5) * 53 - 1.1 * smooth(0.75, 1, across) * smooth(0.22, 0, t)
        : mix((u - 0.42) * 54 * smooth(0, 0.3, t), (across - 0.5) * 53, smooth(0.58, 1, t));
      // The point of the elbow fold meets the high point of the first
      // scallop. Its far edge stays behind the exposed forearm.
      const crest = smooth(0, 0.34, t) * smooth(0.76, 0.43, t);
      const ox = tip ? 0 : crest * (ex + 26 + fold * 0.63 - center);
      const over = center + ox + 3 - sewn - (tip ? 0 : 13 * smooth(0.33, 0.02, t));
      return [mix(crease[0], over, q), y0];
    }
    let crease;
    fittingSurface(part, s, (_x, _y, i) => {
      const u = ((i / 2) % 33) / 32,
        t = Math.floor(i / 66) / length;
      if (!u) crease = foldAt(t);
      return project(u, t, crease);
    });
    // Sew the embroidery to the moving cloth. At a grazing angle it
    // must narrow with the fabric, never hang outside the turned edge.
    if (!tip && s < 0 && flower.slot.color[3])
      fittingSurface(flower, s, (x, y) => {
        const across = 0.272 + ((x - 1275.1) * 0.375) / 53;
        const t = (ky - 15 + 0.375 * (y - 811.2) - start) / (edge(across) - start);
        return project(0.048 + 0.743 * across, t, foldAt(t));
      });
  }
  const flower = panels.get("knot.r");
  if (s < 0) flower.slot.color[3] = smooth(0.47, 0.95, winding(0.9));
  under(false);
  under(true);
  const back = panels.get("inner" + side);
  back.slot.color[0] = 0.85;
  back.slot.color[1] = 0.8;
  back.slot.color[2] = 0.96;
  const gathered = smooth(68, 55, len) * chin;
  const innerKeys = [
    [0, mix(ax, wx, chin) - 2, mix(ax, wx, chin) + 2, mix(ay + 5, wy - 4, chin)],
    [0.21, mix(ex - 8 - curled * 12, wx - 21, chin), ex + 2 - chin * 16, ey - 4 - chin * 20],
    [
      0.35,
      mix(ex - 12 - curled * 38 - chin * 48, wx - 18, gathered),
      petalX + 7 + rest * 24,
      ey + 24 - chin * 13,
    ],
    [0.62, xmid - 17 - curled * 18 - chin * 14 + gathered * 9, xmid + 5 + rest * 34, midY],
    [0.84, kx - 15 - curled * 17 - chin * 6, kx + 1 + rest * 23, mix(midY, ky, 0.55)],
    [1, kx - 6, kx + 5, ky + 6],
  ];
  // On the chest the inside fold falls from the cuff in front of the
  // bodice. Anchor its visible edge to the wrist, not the free elbow.
  if (gatheredAtChest) {
    const edge = [wx - 2, wx - 9, wx - 17, wx - 20, kx - 22, kx - 6];
    for (const [i, row] of innerKeys.entries()) row[1] = mix(row[1], edge[i], gatheredAtChest);
  }
  const reverseKeys = [
    [0, ex - 2, ex + 1, ey - 1],
    [0.16, ex + 1, wx + 6, mix(ey, wy, 0.62) + 5],
    [0.28, ex + 5 + fold * 0.24, mix(wx, xmid, 0.38) + 24, ey + 16],
    [0.53, xmid - 14, xmid + 31, midY],
    [0.76, mix(xmid, kx, 0.68) - 20, mix(xmid, kx, 0.68) + 24, mix(midY, ky, 0.66)],
    [0.91, kx - 4, kx + 5, ky - 12],
    [1, kx, kx, ky + 5],
  ];
  const show = smooth(0, 0.63, laidOver);
  let inner, reverse;
  fittingSurface(back, s, (_x, y, i) => {
    const u = ((i / 2) % 23) / 22;
    if (!u) {
      const t = (y - 95) / 257;
      inner = through(innerKeys, t);
      reverse = through(reverseKeys, t);
    }
    return lerp(
      [mix(inner[0], inner[1], u), inner[2]],
      [mix(reverse[0], reverse[1], u), reverse[2]],
      show,
    );
  });
  fittingSurface(panels.get("silk" + side), s, cloth());
  // The short silk rolls over the forearm and opens into the first fold.
  // Each of its two seams is sewn to a different point of the hanging cut.
  const ox = dy / len,
    oy = -dx / len;
  const wide = 16.7 + 2.7 * rest + 1.6 * curled + 1.4 * short - 1.15 * palm;
  // The elbow turns past the opening twice. Follow the two sides of
  // the opening around it instead of lerping opposite points together.
  const arc = through(
    [
      [-164, -46, 79, 15, -1, 1, 48],
      [-142, -45, 77, 15, -6, 1, 46],
      [-112, -36, 84, 17, -15, 9, 46],
      [-90, -23, 86, 9, -24, 16, 31],
      [-60, -6, 72, -6, -21, 15, 13],
      [-34, 18, 45, -14, -10, 12, 1],
      [-10, 21, 21, -14, 12, 2, -10],
      [12, 14, -11, -18, 38, -6, 1],
      [41, 4, -18, -12, 70, -2, 23],
      [69, 0, -17, 5, 72, -4, 30],
      [90, -7, -14, 17, 68, -1, 31],
      [115, -13, -11, 12, 68, -5, 25],
      [147, -15, -9, 9, 67, -7, 24],
    ],
    angle,
  );
  const at = (i) => [ex + arc[i], ey + arc[i + 1]];
  const a = at(0),
    b = at(2),
    c = at(4);
  b[0] += palm * (fold * 0.62 - 1);
  c[0] += palm * fold * 0.31;
  // The underside's first scallop meets the elbow. Keep that seam
  // curved when the wrist rises above it.
  const raised = winding(0);
  a[0] -= 4.2 * raised;
  a[1] += raised * (12 - 7.6 * palm);
  b[1] += 10.5 * short - raised * 8;
  b[0] -= short * 5 + raised * (6 - 5.5 * palm);
  c[0] += raised * 0.5 + short * 2.1;
  c[1] += raised * (4 - 5 * palm);
  const sameFront = cloth();
  function pressed(u) {
    return sameFront(...lerp(through(scallop, u), through(chinScallop, u), chin));
  }
  const joins = Array.from({ length: 29 }, (_, k) => pressed(k / 28));
  // The supported wrist gathers the white silk into a diagonal pleat.
  // This crease runs from the cuff to the first scallop. The purple
  // underside opens up between the crease and the bodice.
  const chestSeam = gatheredAtChest && [
    [0, wx - 11, ey + 60],
    [0.09, wx - 9, ey + 75],
    [0.22, mix(wx, ex, 0.36), midY + 14],
    [0.36, ex - 12, midY + 46],
    [0.45, ex - 6, midY + 54],
    [0.53, ex - 5, midY + 32],
    [0.67, ex + 2, ey + 52],
    [0.81, ex + 13, ey + 19],
    [0.94, ex + 14, ey - 4],
    [1, ex + 9, ey - 13],
  ];
  const chestEdge = chestSeam && joins.map((_, k) => through(chestSeam, k / 28));
  // At the chin the forearm is seen edge-on. Sew the two surfaces
  // through identical silk coordinates to avoid cutting across a pleat.
  function bell(u, t) {
    const cross = 1 - 2 * u;
    const high = 4 * u * (1 - u),
      bulge = 4 * t * (1 - t);
    const seam = lerp(a, b, u);
    seam[0] += high * (c[0] - (a[0] + b[0]) / 2);
    seam[1] += high * (c[1] - (a[1] + b[1]) / 2);
    // Gravity pulls the outside corner of a lifted sleeve towards the
    // elbow. The inside corner catches on the band before the back falls.
    const depth =
      high * (2.5 + 1.2 * curled + 0.7 * palm + 1.8 * short) +
      palm * (4.6 - 10.6 * cross) +
      chin * (0.7 + 4.5 * cross) +
      short * (1.6 * cross - 0.5);
    const start = [
      wx + ox * wide * cross - (dx / len) * depth,
      wy + oy * wide * cross - (dy / len) * depth,
    ];
    const join = smooth(-18, -55, angle) * smooth(0.84, 0.48, u);
    const hem = join ? lerp(seam, joins[u * 28] ?? pressed(u), join) : seam;
    const end = chestEdge
      ? lerp(hem, chestEdge[u * 28] ?? through(chestSeam, u), gatheredAtChest)
      : hem;
    const p = lerp(start, end, t);
    p[0] -= 3.6 * chin * smooth(0.58, 0.06, u) * smooth(0.48, 0.92, t);
    // Ease out the inflation at a sewn edge. An uncancelled tangent
    // here used to put a small notch on the outline of a bent elbow.
    const stitched = mix(1 - 0.97 * chin - 0.69 * curled, 1 - 0.87 * (rest + palm), u);
    const push = bulge * (cross * 2.8 + 0.35 - 5 * chin) * (1 - stitched * t * t);
    p[0] += raised * bulge * (0.8 + 1.5 * u);
    p[1] += raised * bulge * (1.3 + 4.4 * u + 0.8 * palm);
    const soften = stitched * t * t * (1 - t) * (1 - gatheredAtChest);
    return p.map((v, i) => {
      const tangent = mix(3 * a[i] + b[i] - 4 * c[i], 3 * b[i] + a[i] - 4 * c[i], u);
      return v + push * (i ? oy : ox) + soften * (seam[i] - start[i] + tangent * 0.32);
    });
  }
  // Stitch the dark rear rim to the same two corners as the front.
  // The hand passes through the gap. Foreshortening reveals more lining.
  const reveal = 9.2 + 3 * short - 2.4 * palm;
  fittingSurface(panels.get("opening" + side), s, (_x, _y, i) => {
    const u = ((i / 2) % 29) / 28,
      t = Math.floor(i / 58) / 8;
    const [px, py] = bell(u, 0);
    const h = 4 * u * (1 - u);
    const depth = mix(-1.3 * h, reveal * Math.sqrt(h), t);
    return [px + (dx / len) * depth, py + (dy / len) * depth];
  });
  const outside = panels.get("sleeve" + side);
  outside.slot.color[0] = 0.997;
  outside.slot.color[1] = 0.996;
  outside.slot.color[2] = 1;
  fittingSurface(outside, s, (_x, _y, i) => bell(((i / 2) % 29) / 28, Math.floor(i / 58) / 24));
  // When the palm turns out, the next face is exposed. It is a cut
  // across the same grain, so its pleats fall towards the lower corner.
  const pleat = panels.get("pleat" + side);
  pleat.slot.color[3] = raised + 0.84 * gatheredAtChest;
  for (let i = 0; i < 3; i++) pleat.slot.color[i] = outside.slot.color[i];
  if (raised || gatheredAtChest) {
    pleat.points.set(outside.points);
    pleat.slot.deform = pleat.points;
  }
  const line = panels.get("edging" + side);
  function path(t) {
    t = (t + 4) % 4;
    if (t < 1) return bell(t, 0);
    if (t < 2) return bell(1, t - 1);
    if (t < 3) return bell(3 - t, 1);
    return bell(0, 4 - t);
  }
  line.slot.color[0] = 0.4;
  line.slot.color[1] = 0.33;
  line.slot.color[2] = 0.54;
  for (let i = 0; i <= 112; i++) {
    const t = i / 28,
      p = path(t),
      b = path(t + 0.007),
      a = path(t - 0.007);
    const nx = a[1] - b[1],
      ny = b[0] - a[0];
    const join = smooth(2.35, 2.76, t) * smooth(3.18, 2.96, t);
    const lineWeight = mix(
      1 - 0.5 * smooth(-18, -55, angle) * join,
      1 - 0.62 * smooth(2.28, 2.55, t) * smooth(3.25, 2.85, t),
      gatheredAtChest,
    );
    const width = (0.525 * lineWeight) / (Math.hypot(nx, ny) || 1);
    for (let j = 0; j <= 1; j++) {
      const w = (j * 2 - 1) * width,
        idx = 2 * (i + j * 113);
      line.points[idx] = s * (p[0] + w * nx);
      line.points[idx + 1] = 729 - (p[1] + w * ny);
    }
  }
  line.slot.deform = line.points;
  // Only the outer, turned lip is in front of the bell. As the hand
  // turns inwards the crease disappears behind the forearm.
  const flap = panels.get("flap" + side);
  const face = cloth(),
    roll = Math.max(smooth(5, 22, angle) * smooth(78, 46, angle), smooth(0, 0.52, short));
  flap.slot.color[3] = smooth(0.18, 0.82, roll);
  fittingSurface(flap, s, (x, y) => {
    // Turn the petal behind the arm ring where the upper seam is
    // already painted. Scaling it towards one point leaves a white speck.
    const lift = 1 - roll;
    const point = face(mix(x, 254 + (x - 235) * 0.115, lift), mix(y, 182, lift));
    const bottom = smooth(190, 309, y) * roll;
    return [point[0] - 3 * short * bottom, point[1] - 3.6 * short * bottom];
  });
}
