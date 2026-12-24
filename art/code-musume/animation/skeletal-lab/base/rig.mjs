import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync as read, writeFileSync as write } from "node:fs";
import {
  createCharacter,
  interiorPoints,
  migrateProject,
  newAnimation,
  newBone,
  newSkin,
  newSlot,
  subdivideOutline,
  triangulate,
  validateProject,
} from "../build/helpers.mjs";
// Code-musume, front view. Coordinates below are registration marks on the unmodified 330 x 752 cutout.
import { animateViews, views as armAngles, linkArmViews, registerViews } from "./arm-angles.mjs";
import { bindFace, faceBones, frontWeights } from "./face.mjs";
import { frontMaterial } from "./hair-coverage.mjs";
import { registerHands } from "./hand-library.mjs";
import { bindHands, fingerRig } from "./hands.mjs";
import { frontPoint, sidePoint } from "./head-space.mjs";
import { catalog, makeMotion } from "./motions.mjs";
import { faceMaterials, neckMaterial } from "./surface.mjs";
import registry from "./versions.json" with { type: "json" };
import { foreBand, shaftShare } from "./wrist.mjs";

const rigVersion = registry.labels[registry.current];
const name = `Code-musume • 基础骨架 ${rigVersion} · 八态动作`;
const skin = { ...newSkin("default"), id: "base" };
const doc = {
  name,
  fps: 60,
  bones: [],
  slots: [],
  skins: [skin],
  constraints: [],
  events: [],
  animations: [],
};
const project = {
  name,
  format: "bone2d",
  version: 1,
  skeleton: doc,
  images: [],
  mixes: { default: 0.36, pairs: [] },
  guides: { x: [0], y: [0] },
};
const images = {};
function texture(key, path) {
  const buf = read(path.startsWith("art/") ? path : "../../layered/" + path);
  // The WebGL sprite sampler treats near-zero coverage as visible. Quantize
  // only the tails of coverage at atlas import, keep all painted RGB and 12..245 AA.
  const atlas =
    key === "strand"
      ? buf
      : execFileSync(
          "ffmpeg",
          [
            "-loglevel",
            "error",
            "-i",
            path,
            "-vf",
            "lut=a='if(lt(val,12),0,if(gt(val,245),255,val))'",
            "-pix_fmt",
            "rgba",
            "-f",
            "image2pipe",
            "-c:v",
            "png",
            "-",
          ],
          { maxBuffer: 16000000 },
        );
  images[key] = "data:image/png;base64," + atlas.toString("base64");
  project.images.push({
    id: "tex_" + key,
    name: key,
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  });
}
frontMaterial({ images, project });
texture("features", "art/03-face-features.png");
faceMaterials({ images, project });
registerHands({ images, project });
texture("rear", "art/hair.png");
texture("strand", "art/strand.png");
texture("body", "art/body.png");
const bones = {};
const deg = Math.PI / 180;
const clamp = (t) => Math.min(1, Math.max(0, t));
function S(a, b, v) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
const white = [1, 1, 1, 1];
function bone(name, parent, x, y, tx = x, ty = y) {
  const angle = Math.atan2(y - ty, tx - x),
    length = Math.hypot(ty - y, tx - x);
  bones[name] = { x, y, angle };
  const [lx, ly] = parent ? local(parent, x, y) : [0, 0];
  const rotation = (angle - (parent ? bones[parent].angle : 0)) / deg;
  doc.bones.push(
    newBone({
      id: name,
      name,
      parent,
      x: lx,
      y: ly,
      length,
      rotation,
      color: name.startsWith("hair") ? [0.32, 0.64, 0.96, 1] : [0.1, 0.72, 0.65, 1],
    }),
  );
}
function local(id, x, y) {
  const p = bones[id],
    c = Math.cos(p.angle),
    s = Math.sin(p.angle);
  return [(x - p.x) * c + (p.y - y) * s, (p.y - y) * c - (x - p.x) * s];
}

const sides = [
  [".r", -1],
  [".l", 1],
];
const xy = (x, y, a, u, v) => [
  x + u * Math.cos(a) + v * Math.sin(a),
  y - u * Math.sin(a) + v * Math.cos(a),
];
bone("root", null, 166, 729);
bone("hips", "root", 166, 474, 166, 427);
bone("waist", "hips", 166, 427, 166, 380);
bone("chest", "waist", 166, 380, 166, 312);
doc.bones.at(-1).inherit = "noScale";
// Keep the pivot in the skull. Every link starts on the previous tip.
// Projection of the neck may shorten, but the skull and face stay rigid.
bone("neck", "chest", 166, 312, 166, 267);
bone("head", "neck", 166, 267, 166, 119);
doc.bones.at(-1).inherit = "noScale";
faceBones({ bone, sides });
bone("crown", "expression", 166, 213, 181, 213);
bone("throat", "crown", 166, 291, 181, 291);
for (const [k, s] of sides) {
  const X = (d) => 166 + s * d;
  bone("hair" + k, "crown", X(97), 186, X(115), 321);
  bone("hairTip" + k, "hair" + k, X(115), 321, X(128), 447);
  bone("bang" + k, "head", ...sidePoint(X(95), 173), ...sidePoint(X(87), 338));
  bone("clavicle" + k, "chest", 166, 314, X(59), 325);
  // This helper moves only the painted axillary fold and the sleeve opening.
  bone("fold" + k, "chest", X(s < 0 ? 50.868 : 51.192), 346);
  bone("arm" + k, "clavicle" + k, X(59), 325, X(77), 405);
  bone("upperDepth" + k, "arm" + k, X(77), 405, X(95), 485);
  doc.bones.at(-1).length = 0;
  bone("deltoid" + k, "arm" + k, X(59), 325);
  bone("forearm" + k, "upperDepth" + k, X(77), 405, X(104), 474);
  bone("elbowRim" + k, "upperDepth" + k, X(77), 405, X(104), 474);
  doc.bones.at(-1).length = 0;
  bone("bend" + k, "upperDepth" + k, X(77), 405, X(86), 436);
  bone("inside" + k, "upperDepth" + k, X(77), 405, X(86), 436);
  const angle = s * 10 * deg;
  const hand = (u, v) => xy(X(104), 474, angle, u, v);
  // Cancel projected length at the wrist so the palm doesn't shrink.
  bone("depth" + k, "forearm" + k, X(104), 474, X(104) + s * 27, 543);
  doc.bones.at(-1).length = 0;
  const bisector = (Math.atan2(27, 69) + 10 * deg) / 2;
  bone("carpus" + k, "depth" + k, X(104), 474, ...xy(X(104), 474, s * bisector, 0, 7));
  bone("wrist" + k, "depth" + k, X(104), 474, ...hand(0, 7));
  bone("palm" + k, "wrist" + k, ...hand(0, 7), ...hand(0, 29));
  fingerRig(k, s, { newBone, doc });
  bone("thigh" + k, "hips", X(40), 474, X(28), 587);
  bone("shin" + k, "thigh" + k, X(28), 587, X(40), 699);
  // Reverse foot rig: ground -> toes -> instep -> ankle IK.
  bone("sole" + k, "root", X(40), 729, X(40), 717);
  bone("instep" + k, "sole" + k, X(40), 717, X(40), 699);
  bone("ankle" + k, "instep" + k, X(40), 699);
  doc.constraints.push({
    id: "legIK" + k,
    name: "legIK" + k,
    type: "ik",
    bones: ["thigh" + k, "shin" + k],
    target: "ankle" + k,
    mix: 1,
    softness: 0,
    bendPositive: s > 0,
    compress: false,
    stretch: true,
    scaleY: "none",
    skinRequired: false,
  });
}
// The outline triangulator keeps a constrained contour but its long thin
// diagonals can jump over a raised eyebrow. Flip only shared interior
// diagonals of convex quadrilaterals to the local Delaunay solution.
function refineGrid(points, indices) {
  const edges = new Map(),
    pins = new Map(),
    queued = new Set();
  const N = points.length;
  const key = (a, b) => Math.min(a, b) * N + Math.max(a, b);
  const dot = (a, b, c) => (a[0] - c[0]) * (b[0] - c[0]) + (a[1] - c[1]) * (b[1] - c[1]);
  const det = (a, b, c) => (a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0]);
  function register(i) {
    const e = [];
    for (let k = 0; k < 3; k++) {
      const a = indices[i + k],
        b = indices[i + ((k + 1) % 3)],
        c = indices[i + ((k + 2) % 3)];
      const j = key(a, b);
      e.push(j);
      if (!edges.has(j)) edges.set(j, new Map());
      const adj = edges.get(j);
      adj.set(i, [a, b, c]);
      if (adj.size === 2) queued.add(j);
    }
    pins.set(i, e);
  }
  function detach(i) {
    for (const j of pins.get(i)) edges.get(j).delete(i);
  }
  for (let i = 0; i < indices.length; i += 3) register(i);
  for (const j of queued) {
    queued.delete(j);
    const adj = edges.get(j);
    if (adj.size !== 2) continue;
    const [[i, [a, b, c]], [l, [, , d]]] = adj;
    const [A, B, C, D] = [a, b, c, d].map((v) => points[v]);
    const p = det(A, B, C),
      q = det(A, B, D);
    if (p * q >= 0 || det(C, D, A) * det(C, D, B) >= -1e-8) continue;
    if (dot(A, B, C) * Math.abs(q) + dot(A, B, D) * Math.abs(p) >= -1e-7) continue;
    detach(i);
    detach(l);
    indices[i] = a;
    indices[i + 1] = d;
    indices[i + 2] = c;
    indices[l] = b;
    indices[l + 1] = c;
    indices[l + 2] = d;
    register(i);
    register(l);
  }
  return indices;
}
function mesh(id, parent, outline, weights, grid, opts = {}) {
  const path = opts.path || "front",
    img = project.images.find((i) => i.name === path);
  let hull = grid ? subdivideOutline(outline, grid) : outline;
  let pts = grid ? hull.concat(interiorPoints(hull, grid)) : hull;
  let triangles;
  if (grid && outline.length === 4) {
    const [[x, y], , [x1, y1]] = outline;
    const w = Math.ceil((x1 - x) / grid),
      h = Math.ceil((y1 - y) / grid);
    pts = [];
    triangles = [];
    const index = new Map();
    const vertex = (u, v) => {
      index.set(v * (w + 1) + u, pts.length);
      pts.push([x + (u / w) * (x1 - x), y + (v / h) * (y1 - y)]);
    };
    for (let i = 0; i < w; i++) vertex(i, 0);
    for (let i = 0; i < h; i++) vertex(w, i);
    for (let i = w; i > 0; i--) vertex(i, h);
    for (let i = h; i > 0; i--) vertex(0, i);
    hull = pts.slice();
    for (let j = 1; j < h; j++) for (let i = 1; i < w; i++) vertex(i, j);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const p = j * (w + 1) + i;
        triangles.push(
          ...[p, p + 1, p + 1 + w + 1, p, p + 1 + w + 1, p + w + 1].map((k) => index.get(k)),
        );
      }
  } else {
    triangles = triangulate(pts.flat(), hull.length);
    if (grid) refineGrid(pts, triangles);
  }
  const uvs = [],
    binds = [];
  for (const [x, y] of pts) {
    const [u, v] = opts.uv ? opts.uv(x, y) : [x / img.width, y / img.height];
    uvs.push(clamp(u), clamp(v));
    // The wrist bridge supplies local coordinates for each influence.
    // Other meshes share a single point in the rest painting.
    const influence = weights(x, y);
    if (Array.isArray(influence)) {
      binds.push(influence);
      continue;
    }
    const [bx, by] = opts.position ? opts.position(x, y) : [x, y];
    const inf = Object.entries(influence).filter(([key, v]) => v > 0.000001);
    const total = inf.reduce((r, i) => r + i[1], 0);
    assert(total > 0);
    binds.push(inf.map(([key, w]) => [key, ...local(key, bx, by), w / total]));
  }
  const att = {
    type: "mesh",
    name: id,
    path,
    width: img.width,
    height: img.height,
    color: opts.color || white,
    uvs,
    triangles,
    hull: hull.length,
    edges: [],
    vertices: [],
    weights: binds,
  };
  doc.slots.push(newSlot({ name: id, id, bone: parent, attachment: opts.hidden ? null : id }));
  skin.attachments[id] = { [id]: att };
}
const ramp = (a, b, t) => ({ [a]: 1 - t, [b]: t });

function hair(x, y) {
  const k = x < 166 ? ".r" : ".l";
  const edge = Math.max(S(130, 64, x), S(203, 265, x));
  const wiggle = S(230, 377, y) * (0.16 + 0.84 * edge),
    tip = S(303, 435, y) * wiggle;
  return { crown: 1 - wiggle, ["hair" + k]: wiggle - tip, ["hairTip" + k]: tip };
}
// A single painted rear layer. All the negative spaces belong to this one alpha channel.
// The original face stops before its flattened white background between the long locks.
mesh(
  "inner-hair",
  "head",
  [
    [0, 38],
    [332, 38],
    [332, 479],
    [0, 479],
  ],
  hair,
  7,
  {
    path: "rear",
    uv: (x, y) => [x / 332, (((y - 38) / 441) * 1368) / 1478],
    color: [0.945, 0.96, 0.99, 1],
    position: (x, y) => {
      const h = S(131, 211, y) * (1 - S(242, 355, y));
      return [x + (x - 166) * 0.139 * h - 5 * h, y];
    },
  },
);
const zones = {},
  seams = [];
const lerp = (a, b, t) => a + (b - a) * t;
const curve = (t, table) => {
  let i = 1;
  while (i < table.length - 1 && table[i][0] < t) i++;
  const [a, p] = table[i - 1],
    [b, q] = table[i];
  return lerp(p, q, clamp((t - a) / (b - a)));
};
const rows = (low, high, n) => Array.from({ length: n + 1 }, (_, i) => lerp(low, high, i / n));
function patch(zone, id, parent, uv, pose, weight, cols, lines, tex = "front", prev) {
  const { width, height } = project.images.find((p) => p.name === tex);
  const coord = (u, v) => uv(u / cols, lines[Math.round(v)]);
  mesh(
    id,
    parent,
    [
      [0, 0],
      [cols, 0],
      [cols, lines.length - 1],
      [0, lines.length - 1],
    ],
    (i, j) => weight(...coord(i, j)),
    1,
    {
      path: tex,
      uv: (i, j) => {
        const [x, y] = coord(i, j);
        return [x / width, y / height];
      },
      position: (i, j) => pose(...coord(i, j)),
    },
  );
  if (zone) {
    zones[zone] ??= [];
    zones[zone].push(id);
  }
  if (prev) seams.push([prev, id, cols]);
}
// Coordinates in the continuous body painting. Splits through skin always reuse
// the same texels, XY registration and bind influences. Keep the shirt outline on the torso.
const Y = (y) =>
  curve(y, [
    [249, 276],
    [312, 304],
    [375, 325],
    [440, 346],
    [570, 390],
    [615, 405],
    [745, 445],
    [830, 474],
    [904, 501],
    [945, 513],
    [1170, 587],
    [1490, 690],
    [1517, 699],
    [1615, 729],
    [1640, 737],
  ]);
function legWeights(k, y) {
  if (y < 562) return ramp("hips", "thigh" + k, S(503, 541, y));
  if (y < 635) return ramp("thigh" + k, "shin" + k, S(562, 612, y));
  if (y < 694) return ramp("shin" + k, "instep" + k, S(667, 694, y));
  return ramp("instep" + k, "sole" + k, S(694, 708, y));
}
// The opaque neck spans texture columns 402..494 (centre 448.5).
// The torso has a different centreline. Share one registration across
// their seam and ease into the torso, leaving the shoulder joints pinned.
const collar = (x) => 1 - S(56, 117, Math.abs(x - 448.5));
const anchor = (x, y) => {
  const edge = 6 * S(332, 256, y);
  const correction = -7.5 * 0.324 * (1 - S(296, 363, y));
  return [166 + (x - 441) * 0.324 + lerp(edge, correction, collar(x)), Y(y)];
};
const splits = [
  [244, 313, 570],
  [314, 313, 570],
  [380, 299, 583],
  [422, 284, 599],
  [440, 284, 599],
  [460, 277, 606],
  [480, 271, 612],
  [500, 268, 615],
  [520, 268, 615],
  [540, 272, 611],
  [550, 276, 607],
  [556, 278, 605],
  [562, 279, 603],
  [580, 280, 600],
  [620, 277, 604],
  [660, 264, 617],
  [700, 246, 635],
  [720, 235, 644],
  [740, 227, 652],
  [780, 208, 670],
  [825, 191, 686],
  [884, 191, 688],
  [910, 190, 689],
];
const border = (s, y) =>
  curve(
    y,
    splits.map((row) => [row[0], row[s < 0 ? 1 : 2]]),
  );
function torsoBase(x, y) {
  const v = Y(y),
    s = x < 441 ? -1 : 1,
    k = s < 0 ? ".r" : ".l";
  if (y < 453) {
    // The neck seats behind the jaw at the registered skull axis, shared
    // with the part of the hair. Following the inclined nose instead would
    // pull the throat sideways by eight pixels. During the deep nod the
    // skull and clavicles also converge in projection.
    // Distribute that shortening down to the collar instead of folding the
    // last few rows of neck skin. The side of the shoulder stays independent.
    const q = S(285, 338, y),
      spine = 0.68 * q * (1 - q);
    const mask = collar(x);
    const shoulder =
      S(17, 48, Math.abs(x - 441) * 0.324) * S(317, 375, y) * (1 - S(375, 439, y)) * 0.76;
    if (y >= 338 || mask === 0)
      return y < 317
        ? ramp("neck", "chest", S(280, 316, y))
        : ramp("chest", "clavicle" + k, shoulder);
    const head = (1 - q) * (1 - spine) * mask;
    const neck = lerp(1 - S(280, 316, y), spine, mask);
    return { throat: head, neck, chest: 1 - head - neck - shoulder, ["clavicle" + k]: shoulder };
  }
  if (v < 402) return ramp("chest", "waist", S(361, 398, v));
  if (v < 471) return ramp("waist", "hips", S(403, 444, v));
  return legWeights(k, v);
}
function torsoWeight(x, y) {
  const base = torsoBase(x, y);
  if (y <= 314 || y >= 562) return base;
  const s = x < 441 ? -1 : 1;
  const amount = S(314, 431, y) * (1 - S(443, 562, y)) * S(74, 0, s * (border(s, y) - x));
  return {
    ...Object.fromEntries(Object.entries(base).map(([id, v]) => [id, v * (1 - amount)])),
    ["fold" + (s < 0 ? ".r" : ".l")]: amount,
  };
}
const shoulderLines = [...rows(314, 440, 21), 460, 480, 500, 520, 540, 550, 556, 562];
const torsoUV = (u, y) => [lerp(border(-1, y), border(1, y), u), y];
// Seat the hidden rim of the existing neck painting under the jaw, around
// the spine. At the shoulders its UVs, rest position and weights stay shared.
function nape(x, y) {
  const [u, v] = anchor(x, y),
    underJaw = S(303, 257, y);
  const width = 1 + 0.049 * S(314, 294, y) * collar(x);
  return [166 + (u - 166) * width, v - 5.25 * underJaw];
}
const body = execFileSync(
  "ffmpeg",
  ["-v", "error", "-i", "art/body.png", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
  { maxBuffer: 12e6 },
);
const width = project.images.find((i) => i.name === "body").width;
neckMaterial({ images, project }, body, width);
patch("neck", "neck", "neck", torsoUV, nape, torsoWeight, 48, rows(242, 314, 18), "throat-tone");
patch(
  "torso",
  "top",
  "chest",
  torsoUV,
  anchor,
  torsoWeight,
  48,
  [...shoulderLines, ...rows(562, 745, 32).slice(1)],
  "body",
  "neck",
);
patch(
  "pelvis",
  "shorts",
  "hips",
  torsoUV,
  anchor,
  torsoWeight,
  48,
  rows(745, 910, 32),
  "body",
  "top",
);
for (const [k, s] of sides) {
  const span = (t, y) => [lerp(s < 0 ? 190 : 439.5, s < 0 ? 439.5 : 689, t), y];
  const pose = (x, y) => {
    const [u, v] = anchor(x, y);
    return [u + s * (0.5 * S(950, 1150, y) - 0.65 * S(1385, 1540, y)), v];
  };
  const part = (zone, key, bone, lo, hi, n, prev) =>
    patch(
      zone,
      key + k,
      bone + k,
      span,
      pose,
      (_, y) => legWeights(k, Y(y)),
      24,
      rows(lo, hi, n),
      "body",
      prev && prev + k,
    );
  part("thighs", "thigh", "thigh", 910, 1164, 28);
  part("calves", "shin", "shin", 1164, 1484, 29, "thigh");
  part("feet", "instep", "instep", 1484, 1548, 8, "shin");
  part("feet", "toe", "sole", 1548, 1630, 12, "instep");
}
// The contour is measured on the painted arm. The longitudinal parameter
// follows the skeleton, so the transverse sections stay square to the shaft.
const A = Math.atan2(18, 80),
  B = Math.atan2(27, 69),
  elbowRadius = 14.2;
const distal = Math.hypot(27, 69);
// Register forearm sections against the actual painted alpha edge. The
// manual pins remain for skin-to-skin boundaries. Rounding to a whole
// source pixel at the wrist makes a kink after the hand turns sideways.
const sampleEdge = (p, v, dir) => {
  const y = Math.floor(v),
    opacity = (x) => body[(y * width + x) * 4 + 3];
  let best = p,
    dist = 4.5;
  for (let j = Math.floor(p) - 5; j <= Math.ceil(p) + 5; j++) {
    const a = opacity(j),
      b = opacity(j + 1);
    if ((a - 127.5) * (b - 127.5) >= 0 || (b - a) * dir <= 0) continue;
    const x = j + 0.5 + (127.5 - a) / (b - a);
    if (Math.abs(x - p) < dist) {
      best = x;
      dist = Math.abs(x - p);
    }
  }
  return best;
};
const registerEdge = (p, y, dir, first) => {
  if (y <= first || y >= 830) return p;
  const d = Math.floor(y - 0.5),
    t = y - 0.5 - d;
  const u = lerp(sampleEdge(p, d, dir), sampleEdge(p, d + 1, dir), t);
  return lerp(p, u, S(first, first + 16, y) * (1 - S(814, 830, y)));
};
const slice = (k, s, x, y) => {
  const left = s < 0;
  const X = (row) => row[left ? 1 : 2];
  const line = (table) =>
    curve(
      y,
      table.map((q) => [q[0], X(q)]),
    );
  const u0 =
    y <= 562
      ? border(s, y)
      : line([
          [562, 278, 603],
          [580, 273, 605],
          [600, 268, 610],
          [620, 262, 615],
          [640, 257, 622],
          [660, 251, 627],
          [680, 246, 633],
          [700, 238, 641],
          [720, 228, 650],
          [740, 218, 660],
          [760, 208, 671],
          [780, 197, 681],
          [800, 188, 691],
          [820, 180, 699],
          [830, 178, 702],
        ]);
  const u1 = line([
    [380, 223, 660],
    [400, 216, 667],
    [420, 211, 672],
    [440, 207, 675],
    [460, 205, 677],
    [480, 201, 681],
    [500, 198, 684],
    [520, 194, 688],
    [540, 190, 692],
    [560, 186, 695],
    [580, 181, 700],
    [600, 174, 707],
    [620, 163, 718],
    [640, 152, 728],
    [660, 144, 736],
    [680, 138, 742],
    [700, 134, 746],
    [720, 129, 750],
    [740, 126, 754],
    [760, 122, 758],
    [780, 118, 762],
    [800, 113, 767],
    [820, 109, 771],
    [830, 106, 774],
  ]);
  const inside = registerEdge(u0, y, s, 568),
    outside = registerEdge(u1, y, -s, 461);
  const u = (x - inside) / (outside - inside);
  const d = y < 615 ? (y - 615) * 0.34 : ((y - 615) * distal) / 215;
  return { d, u };
};
// Fillet the convex edge about the elbow and round the shorter, concave edge
// at the intersection of the projected shafts. Map by arc length on each
// side independently. Outside this short span the bones keep rigid shafts.
function jointPoint(s, d, u, turn, fore = false) {
  const x0 = 166 + s * 77;
  const phi = B - A + s * turn * deg,
    h = phi * 0.5,
    dist = Math.abs(d),
    D = 40;
  const R = elbowRadius;
  // A forearm folding in front of the torso occludes its upper arm.
  // Share the convex rim. On the hidden side split the seam once the
  // projected inner tangent would exceed the length of the elbow patch.
  if (phi < 0) {
    const a = -h,
      inner = Math.min(R * Math.tan(a), 14.5);
    if (dist < 1e-7) {
      const nx = R * Math.cos(a) + inner * Math.sin(a);
      const dy = R * Math.sin(a) - inner * Math.cos(a);
      return xy(x0, 405, (s * (A + B)) / 2, s * lerp(-nx, R, u), (fore ? -1 : 1) * dy * (1 - u));
    }
    const length = (dist * (D + R * a)) / D,
      theta = Math.max(0, a - length / R);
    const convex = [R * Math.cos(theta), theta > 0 ? R * Math.sin(theta) : R * a - length];
    const concave = [-R, -inner - ((D - inner) * dist) / D];
    const extra = d > 0 ? 0.88 * S(0, 25, d) * (1 - S(30, 62, d)) : 0.65 * S(0, 42, -d);
    const side = lerp(concave[0], convex[0], u) + (2 * u - 1) * extra;
    return xy(
      x0,
      405,
      s * (d > 0 ? B : A),
      s * side,
      lerp(concave[1], convex[1], u) * (d > 0 ? -1 : 1),
    );
  }
  const edge = (inside) => {
    const r = inside ? 3.15 : R;
    const m = inside ? (R + r) * Math.tan(h) : 0;
    const l = (dist * (D - m + r * h)) / D;
    if (l >= r * h) return [inside ? R : -R, -(m + l - r * h)];
    const a = h - l / r;
    return [(inside ? R + r : 0) - r * Math.cos(a), -m + r * Math.sin(a)];
  };
  if (dist < 1e-7) {
    return xy(x0, 405, (s * (A + B)) / 2, s * lerp(-R, (R + 3.15) / Math.cos(h) - 3.15, u), 0);
  }
  let side, along;
  if (dist >= D) {
    side = R * (2 * u - 1);
    along = d;
  } else {
    const a = edge(false),
      b = edge(true);
    side = lerp(a[0], b[0], u);
    along = lerp(a[1], b[1], u) * (d > 0 ? -1 : 1);
  }
  const extras = d > 0 ? 0.88 * S(0, 25, d) * (1 - S(30, 62, d)) : 0.65 * S(0, 42, -d);
  side += (2 * u - 1) * extras;
  return xy(x0, 405, s * (d > 0 ? B : A), s * side, along);
}
function arm(k, s) {
  const taper = (y) => lerp(14.93, 11.016, S(692, 827, y));
  const outer = (y) =>
    s < 0
      ? curve(y, [
          [314, 217],
          [380, 208],
          [495, 177],
          [588, 146],
          [645, 113],
          [745, 105],
          [830, 92],
          [900, 84],
          [990, 90],
        ])
      : curve(y, [
          [314, 670],
          [380, 677],
          [495, 702],
          [588, 735],
          [645, 763],
          [745, 768],
          [830, 788],
          [900, 796],
          [990, 790],
        ]);
  const inner = (y) =>
    y <= 562
      ? border(s, y)
      : curve(y, [
          [562, border(s, 562)],
          [580, s < 0 ? 280 : 600],
          [620, s < 0 ? 275 : 607],
          [660, s < 0 ? 264 : 618],
          [700, s < 0 ? 245 : 635],
          [750, s < 0 ? 222 : 659],
          [795, s < 0 ? 202 : 679],
          [830, s < 0 ? 190 : 690],
          [896, s < 0 ? 191 : 689],
          [990, s < 0 ? 191 : 689],
        ]);
  // Follow the edge through the bend instead of extrapolating the
  // concave crease far into transparent padding when flex exceeds 90°.
  const span = (t, y) => {
    const original = lerp(inner(y), outer(y), t);
    if (y <= 520 || y >= 789) return [original, y];
    const a = slice(k, s, inner(y), y).u,
      b = slice(k, s, outer(y), y).u;
    const u = lerp(Math.max(a, -0.047), 1.028, t);
    const snug = lerp(inner(y), outer(y), (u - a) / (b - a));
    return [lerp(original, snug, S(520, 565, y) * (1 - S(710, 789, y))), y];
  };
  const pose = (x, y) => {
    const original = anchor(x, y);
    if (y <= 380) return original;
    const { d, u } = slice(k, s, x, y);
    const pos = jointPoint(s, d, u, 0);
    if (y < 497.35) {
      const t = lerp(S(440, 497, y), S(380, 456, y), S(0, 1, u));
      return pos.map((p, i) => lerp(original[i], p, t));
    }
    if (y > 695) {
      const target = xy(166 + s * 77, 405, s * B, s * (2 * u - 1) * taper(y), d);
      return pos.map((p, i) => lerp(p, target[i], S(695, 731, y)));
    }
    return pos;
  };
  function weight(x, y) {
    if (y < 497) {
      const lateral = s * (x - inner(y));
      // Fade the fold away across the deltoid so lifting the inner seam
      // cannot also drag the shoulder silhouette toward the neck.
      const edge = S(0, 56, lateral);
      const t = lerp(edge * S(314, 418, y), 1, S(440, 497, y));
      const w = torsoWeight(inner(y), y);
      const f = "fold" + k;
      if (w[f]) {
        const share = w[f] * S(0, 52, lateral);
        w[f] -= share;
        w["clavicle" + k] = (w["clavicle" + k] || 0) + share;
      }
      // The shoulder cap follows the arm. A separate short correction
      // supports the outside contour only, with zero effect at the seam.
      const cap = Math.exp(-(((y - 378) / 33) ** 2)) * S(314, 352, y) * (1 - S(410, 440, y)) * edge;
      return {
        ...Object.fromEntries(Object.entries(w).map(([key, v]) => [key, v * (1 - t)])),
        ["deltoid" + k]: t * cap,
        ["arm" + k]: t * (1 - cap),
      };
    }
    // The elbow keeps its radius when the arm points toward the viewer.
    // Absorb the shortening on the shaft, before the bevel reaches the seam.
    if (y < 615) {
      const d = (615 - y) * 0.34;
      // Distribute foreshortening by distance along the *inside* arc.
      // A smoothstep here compressed the inner rim past the next row when
      // an elbow travelled towards the camera. The limiting crease at 14.5
      // is the minimum longitudinal slope on the bevel in jointPoint().
      const keep = (clamp(1 - d / 40) * 14.5) / (14.5 + (1 - 14.5 / 40) * d);
      return ramp("arm" + k, "upperDepth" + k, keep);
    }
    if (y === 615) {
      const { u } = slice(k, s, x, y);
      return ramp("bend" + k, "inside" + k, clamp(u));
    }

    const { d, u } = slice(k, s, x, y);
    return (
      foreBand(k, distal, d, s * (2 * u - 1) * taper(y)) ??
      ramp("elbowRim" + k, "depth" + k, shaftShare(d, distal))
    );
  }
  patch(
    "upper",
    "upper" + k,
    "arm" + k,
    span,
    pose,
    weight,
    22,
    [
      ...shoulderLines.slice(0, 22),
      ...rows(440, 500, 9).slice(1),
      ...rows(500, 562, 14).slice(1),
      ...rows(562, 615, 18).slice(1),
    ],
    "body",
  );
  // The armpit is a short, flexible web between a fixed shirt edge and
  // the rigid upper arm. Move along the arm's tangent as the sleeve lifts.
  const cap = skin.attachments["upper" + k]["upper" + k];
  const tang = [s * Math.sin(A), Math.cos(A)];
  const localXY = (name, p) => local(name, p[0], p[1]);
  for (let i = 0; i < cap.weights.length; i++) {
    const x = cap.uvs[2 * i] * cap.width,
      y = cap.uvs[2 * i + 1] * cap.height;
    if (y <= 440.01 || y >= 497.35) continue;
    const { u } = slice(k, s, x, y),
      t = (y - 440) / (615 - 40 / 0.34 - 440),
      q = 1 - t;
    const startX = lerp(inner(440), s > 0 ? 675 : 207, u);
    const start = pose(startX, 440);
    const startWeights = weight(startX, 440);
    const end = jointPoint(s, -40, u, 0);
    const ctr = localXY(
      "arm" + k,
      end.map((v, j) => v - tang[j] * 7.5),
    );
    const tip = localXY("arm" + k, end);
    const coeff = q * q * q + 2 * t * q * q;
    const wts = new Map();
    function sum(name, p, w) {
      if (w <= 0) return;
      const r = wts.get(name) || [0, 0, 0];
      wts.set(name, [r[0] + w * p[0], r[1] + w * p[1], r[2] + w]);
    }
    for (const [name, w] of Object.entries(startWeights))
      sum(name, localXY(name, start), w * coeff);
    sum("arm" + k, ctr, 3 * q * t * t);
    sum("arm" + k, tip, q * q * t + t * t * t);
    cap.weights[i] = Array.from(wts, ([name, [a, b, w]]) => [name, a / w, b / w, w]);
  }
  patch(
    "fore",
    "fore" + k,
    "forearm" + k,
    span,
    pose,
    weight,
    22,
    rows(615, 830, 52),
    "body",
    "upper" + k,
  );
}
for (const [k, s] of sides) arm(k, s);
// Follow the original outer contour into pointed front locks rather than cutting
// straight across the temples. Both locks share roots with the face.
const contour = [
  [19, 158],
  [36, 78],
  [87, 19],
  [218, 16],
  [272, 67],
  [299, 131],
  [299, 193],
  [302, 214],
  [301, 228],
  [299.4, 242],
  [297, 248],
  [294, 243],
  [290, 235],
  [287.6, 234],
  [284, 218],
  [283, 232],
  [278, 239],
  [269, 246],
  [255, 251],
  [245, 252],
  [235, 265],
  [222, 273],
  [202, 283],
  [184, 290],
  [173, 291],
  [155, 290],
  [126, 285],
  [111, 280],
  [102, 268],
  [94, 268],
  [87, 264],
  [80, 251],
  [72, 229],
  [66, 221],
  [54, 201],
  [45, 229],
  [35, 253],
  [35, 228],
  [38, 203],
  [32, 212],
  [27, 226],
  [23, 240],
  [23, 207],
];
mesh("head-face", "head", contour, frontWeights, 4.25, {
  position: frontPoint,
  // The outer drawing extends below the jaw ink into the old collar.
  // Keep the skinned silhouette, sampling only the thin chin line on
  // the rising side. Stop well below the lip and before the ear.
  uv: (x, y) => {
    const edge = 291 - 0.406 * (x - 174);
    const trim = 1.42 * S(173, 185, x) * S(237, 222, x) * S(edge - 8, edge - 1, y);
    return [x / 330, (y - trim) / 752];
  },
});
for (const [k, s] of sides) {
  mesh(
    "temple" + k,
    "head",
    [
      [0, 0],
      [56, 0],
      [56, 275],
      [0, 275],
    ],
    (x, y) => ramp("head", "bang" + k, S(64, 213, y)),
    6,
    {
      path: "strand",
      uv: (x, y) => [x / 56, y / 275],
      color: [0.986, 0.983, 0.997, 1],
      position: (x, y) => {
        const start = s < 0 ? 78 : 243,
          bend = curve(y, [
            [0, 0],
            [62, 4],
            [112, 0],
            [153, -8],
            [193, -18],
            [275, -28],
          ]);
        return sidePoint(start + s * (0.69 * x - 9 + bend), y * 0.758 + (s < 0 ? 155 : 144));
      },
    },
  );
}
bindFace({ bone, mesh, sides, skin, doc, local, newSlot });
bindHands({ sides, skin, doc, mesh, zones });
registerViews({ images, project, slice, sides });
linkArmViews({ skin, doc, zones, newSlot, sides });
// Let a fingertip sit on the chin and in front of the fringe.
const inFront = doc.slots.filter((p) => p.id.startsWith("hand."));
doc.slots = doc.slots.filter((p) => !inFront.includes(p)).concat(inFront);
write("zones.json", JSON.stringify(zones, null, 2));
write("checks/seams.json", JSON.stringify(seams));
// The setup pose is neutral. Animation tracks are offsets, with no frame raster data.

function key(time, ...value) {
  return { time, value, curve: value.flatMap(() => [0.345, 0, 0.655, 1]) };
}
// Native Bone 2D keyed corrections are local to the same FK bones as the UV
// surface. Each clip retains its editable shoulder, elbow and wrist curves.
function elbowCurves(a, k, s) {
  const rot = a.bones["forearm" + k].rotate;
  const frames = [];
  for (let i = 0; i < rot.length - 1; i++) {
    const t0 = rot[i].time,
      t1 = rot[i + 1].time,
      start = rot[i].value[0],
      end = rot[i + 1].value[0];
    const n = Math.ceil(Math.abs(end - start) / 7) || 1;
    // Split the actual rotation cubic. The elbow surface and upper-arm
    // texture must follow the bend during acceleration as well as at keys.
    const [x1, y1, x2, y2] = rot[i].curve || [1 / 3, 1 / 3, 2 / 3, 2 / 3];
    const bez = (a, b, t) => 3 * t * (1 - t) * (a * (1 - t) + b * t) + t * t * t;
    const d = (a, b, t) => a * (1 - t) ** 2 + 2 * (b - a) * t * (1 - t) + (1 - b) * t * t;
    const X = (t) => bez(x1, x2, t),
      Y = (t) => bez(y1, y2, t);
    for (let j = 0; j < n; j++) {
      const u = j / n,
        v = (j + 1) / n,
        dx = (v - u) / (X(v) - X(u)),
        dy = (v - u) / (Y(v) - Y(u));
      frames.push({
        time: lerp(t0, t1, X(u)),
        turn: lerp(start, end, Y(u)),
        curve: [d(x1, x2, u) * dx, d(y1, y2, u) * dy, 1 - d(x1, x2, v) * dx, 1 - d(y1, y2, v) * dy],
      });
    }
  }
  frames.push({ time: rot.at(-1).time, turn: 0 });
  animateViews(a, frames, k, s, (B - A) / deg);
  for (const id of ["upper" + k, "fore" + k]) {
    const m = skin.attachments[id][id];
    const bind = m.weights.map((inf, i) => {
      const x = m.uvs[2 * i] * m.width,
        y = m.uvs[2 * i + 1] * m.height;
      return { inf, ...slice(k, s, x, y) };
    });
    const keys = frames.map(({ time, turn, curve }) => {
      const value = [];
      for (const { inf, d, u } of bind) {
        if (Math.abs(turn) < 1e-7 || Math.abs(d) >= 40) {
          for (const bone of inf) value.push(0, 0);
          continue;
        }
        const goal = jointPoint(s, d, u, turn, id.startsWith("fore"));
        // Preserve a tangent through the elbow-to-wrist transition even
        // when that section is shortened along the line of sight. The
        // axial coordinates have their own arc-length parametrization
        // and must never be eased twice. Only taper the normal component.
        const feather = 1 - S(30, 40, Math.abs(d));
        for (const [key, x, y] of inf) {
          const [tx, ty] = local(key, ...goal);
          value.push(+(tx - x).toFixed(5), +((ty - y) * feather).toFixed(5));
        }
      }
      return { time, value, curve };
    });
    a.deform.base ??= {};
    a.deform.base[id] = { [id]: keys };
  }
}
// Drive the crease in chest space. The upper arm always starts at the
// end of the clavicle. Both sides of the seam share the same fold weights.
function shoulderTrack(a, k, s) {
  const id = "arm" + k;
  const ca = a.bones["clavicle" + k].rotate,
    ab = a.bones[id].rotate;
  const [x, y] = anchor(border(s, 440), 440);
  const sample = (keys, t) => {
    const i = keys.findIndex((f) => f.time >= t);
    if (i === 0) return keys[0].value[0];
    const p = keys[i - 1],
      q = keys[i],
      r = (t - p.time) / (q.time - p.time);
    const [x1, y1, x2, y2] = p.curve || [1 / 3, 1 / 3, 2 / 3, 2 / 3];
    const bez = (a, b, t) => 3 * t * (1 - t) * (a * (1 - t) + b * t) + t * t * t;
    let u = r;
    if (x1 !== 1 / 3 || x2 !== 2 / 3)
      for (let j = 0; j < 4; j++)
        u -=
          (bez(x1, x2, u) - r) /
          (3 * (x1 * (1 - u) ** 2 + 2 * (x2 - x1) * u * (1 - u) + (1 - x2) * u * u));
    return lerp(p.value[0], q.value[0], bez(y1, y2, u));
  };
  const correct = (t) => {
    const c = sample(ca, t) * deg * s,
      lift = sample(ab, t) * deg * s;
    const axis = A + lift + c;
    const dx = 59 * Math.cos(c) + 11 * Math.sin(c) - s * (x - 166);
    const dy = 59 * Math.sin(c) - 11 * Math.cos(c) + (y - 314);
    const offset = dx * Math.cos(axis) + dy * Math.sin(axis);
    const shift = Math.max(0, offset - 14.9) * S(14.9, 16.2, offset);
    const nx = Math.cos(axis),
      ny = Math.sin(axis),
      rise = 2.4;
    const normal = shift / (nx * nx + rise * ny * ny);
    return [normal * rise * ny, -s * normal * nx];
  };
  const times = [...new Set([...ca, ...ab].map((p) => p.time))].sort((a, b) => a - b);
  const keys = [];
  const at = (t) => ({ time: t, value: correct(t) });
  function split(p, q) {
    if (
      q.time - p.time > 0.012 &&
      [0.25, 0.5, 0.75].some((t) => {
        const v = correct(lerp(p.time, q.time, t));
        return v.some((x, j) => Math.abs(lerp(p.value[j], q.value[j], t) - x) > 0.016);
      })
    ) {
      const m = at((p.time + q.time) / 2);
      split(p, m);
      split(m, q);
    } else keys.push(p);
  }
  for (let i = 1; i < times.length; i++) split(at(times[i - 1]), at(times[i]));
  keys.push(at(times.at(-1)));
  if (keys.some((p) => p.value.some((v) => v !== 0))) {
    a.bones["fold" + k] = { translate: keys };
    // Chest-space x is up, y is inward on the character's left.
    a.bones["deltoid" + k] = {
      translate: keys.map(({ time, value: [up, inward] }) => ({
        time,
        value: [0, s * Math.hypot(up, inward) * 0.143],
      })),
    };
  }
}
for (const spec of catalog)
  doc.animations.push(
    makeMotion(spec, {
      newAnimation,
      key,
      sides,
      deg,
      doc,
      bones,
      local,
      shoulderTrack,
      elbowCurves,
    }),
  );
const issues = validateProject(project);
if (issues.length) console.log(issues.slice(0, 6));
assert.deepEqual(issues, []);
const packed = JSON.stringify(
  { bone2d: 1, rigVersion, project, images, ui: { camera: { x: 0, y: 351, zoom: 0.82 } } },
  (k, v) => (typeof v === "number" ? +v.toFixed(9) : v),
);
const restored = JSON.parse(packed);
assert.deepEqual(validateProject(migrateProject(restored.project)), []);
write("musume-base.bone2d", packed);
const data = {
  bone2d: 1,
  rigVersion,
  name,
  skeleton: restored.project.skeleton,
  images,
  smooth: true,
  zones,
  armAngles: armAngles.map(({ name, flex }) => ({ name, flex })),
};
data.catalog = catalog;
write("checks/character.json", JSON.stringify(data));

console.log(
  doc.bones.length,
  "bones",
  doc.slots.length,
  "layers",
  doc.constraints.length,
  "IK",
  packed.length,
);
