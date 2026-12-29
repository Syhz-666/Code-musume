// Measure the actual collared shirt, not the face trajectory. All units
// are displacements from the common neutral, +x right / +y down, 3.82
// units per registered atlas pixel. Only used to analyze the reference.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { catalog } from "../motions.mjs";
import cuts from "../project-frames.cjs";

const { all, names, registration, stages } = cuts;
const counts = all.map(
  (rows, i) =>
    1 +
    Math.max(
      ...rows
        .flat()
        .filter((p) => p.i === i)
        .map((p) => p.n),
    ),
);
const median = (a) => a.slice().sort((a, b) => a - b)[a.length >> 1];
const clip = (x, l, h) => Math.max(l, Math.min(h, x));
const points = {
  // Two shoulders, outer lapels, throat and V. A raised arm can cover
  // any one of these. Reserve the outer shoulders and chin for validation.
  LS: [151, 319, 17, 16],
  RS: [254, 318, 18, 16],
  L: [166, 339, 16, 18],
  R: [243, 336, 15, 17],
  centre: [205, 359, 23, 17],
  chest: [202, 373, 14, 19],
  collar: [205, 314, 27, 16],
  pocket: [242, 387, 22, 23],
  // Waist and hip. The outer hem moves with the sleeves, not the legs.
  belt: [202, 451, 18, 21],
  hem: [203, 502, 22, 20],
  hemL: [154, 502, 23, 13],
  hemR: [247, 502, 23, 13],
  K1: [202, 563, 17, 29],
  K2: [199, 624, 15, 17],
  cuffL: [157, 688, 34, 16],
  cuffR: [243, 688, 34, 16],
  // Crown / chin landmarks are independent diagnostics for nod and scale.
  chin: [205, 292, 20, 10],
  root: [198, 59, 25, 28],
};
const W = 456,
  H = 770,
  X = 23;
function normalized(raw, w, seq) {
  const [sx, l, top] = registration[seq],
    scale = ((105 / 400) * w) / sx,
    x0 = ((44 - l) * w) / sx,
    y0 = Math.round(((8 - top) * 768) / 201);
  const calc = (x, y) => 4 * (y * w + x);
  const im = new Float32Array(W * H),
    to = (x, y) => y * W + x + X;
  const pixel = (p) =>
    raw[p + 3] < 28
      ? 0
      : ((245 - 0.2 * raw[p] - 0.61 * raw[p + 1] - 0.19 * raw[p + 2]) * raw[p + 3]) / 255;
  for (let y = 0; y < 715; y++) {
    if (y + y0 < 0) continue;
    for (let x = 97; x < 304; x++) {
      if (y < 5 || (y > 103 && y < 245)) continue;
      const s = (x + 0.5) * scale + x0 - 0.5,
        v = Math.floor(s),
        a = s - v;
      const p = calc(v, y + y0);
      im[to(x, y)] = clip((1 - a) * pixel(p) + a * pixel(p + 4), -6, 170);
    }
  }
  // Robust contours on the outside of the white legs, feet and cuffs.
  const edge = (low, hi, side) => {
    const border = [];
    for (let y = low; y <= hi; y++)
      for (let i = 104; i >= 15; i--) {
        if (raw[calc(Math.round((200 + i * side) * scale + x0), y + y0) + 3] > 168) {
          border.push(200 + i * side);
          break;
        }
      }
    return median(border);
  };
  function fingers(side) {
    const mask = [];
    for (let x = 51; x < 111; x++) {
      const u = Math.round((200 + side * (200 - x)) * scale + x0);
      for (let y = 559; y >= 464; y--) {
        const i = calc(u, y + y0);
        if (raw[i + 3] < 180 || raw[i] - raw[i + 2] < 16) continue;
        mask.push([200 + side * (200 - x), y]);
        break;
      }
    }
    if (mask.length < 8) return null;
    const end = mask.sort((a, b) => b[1] - a[1]).slice(0, 14);
    return [median(end.map((a) => a[0])), median(end.map((a) => a[1]))];
  }
  const leg = [535, 590, 639, 705].map((y) => [-1, 1].map((k) => edge(y - 7, y + 7, k)));
  return { im, leg, wrists: [fingers(-1), fingers(1)] };
}
function template(im, x, y, rx, ry) {
  const samples = [];
  for (let j = -ry; j <= ry; j += 2)
    for (let i = -rx; i <= rx; i += 2) {
      const p = (y + j) * W + x + i + X;
      samples.push([
        p,
        im[p],
        Math.abs(im[p + 1] - im[p - 1]) + Math.abs(im[p + W] - im[p - W]) + im[p] * 0.21,
      ]);
    }
  const dense = samples.sort((a, b) => b[2] - a[2]);
  const coarse = dense
    .slice(0, 42)
    .concat(dense.filter((p, i) => i > 42 && i % 13 === 0).slice(0, 26));
  return [coarse, dense].map((a) => {
    const avg = a.reduce((s, q) => s + q[1], 0) / a.length;
    const norm = Math.sqrt(a.reduce((s, q) => s + (q[1] - avg) ** 2, 0)) || 1;
    return {
      p: Int32Array.from(a.map((q) => q[0])),
      ref: Float32Array.from(a.map((q) => (q[1] - avg) / norm)),
    };
  });
}
function score(im, t, x, y) {
  const xx = Math.floor(x),
    yy = Math.floor(y),
    dx = x - xx,
    dy = y - yy,
    shift = xx + yy * W;
  const { p, ref } = t;
  let den = 0,
    s = 0,
    m = 0;
  for (let j = 0; j < p.length; j++) {
    const i = p[j] + shift;
    const v =
      (im[i] + dx * (im[i + 1] - im[i])) * (1 - dy) +
      (im[i + W] + dx * (im[i + W + 1] - im[i + W])) * dy;
    s += v * ref[j];
    den += v * v;
    m += v;
  }
  return s / Math.sqrt(Math.max(1, den - (m * m) / p.length));
}
function flow(im, [coarse, fine], hint, global = false) {
  const [u, v] = hint,
    prior = Math.max(0, hint[2] ?? 1);
  let x = 0,
    y = 0,
    best = -100;
  const px = Math.round(u),
    py = Math.round(v);
  const penalty = (i, j) =>
    0.00044 * ((i - u) ** 2 + (j - v) ** 2) * (0.55 + prior) + 0.00004 * (i * i + j * j);
  const test = (t, i, j) => {
    const c = score(im, t, i, j) - penalty(i, j);
    if (c > best) {
      x = i;
      y = j;
      best = c;
    }
  };
  const n = global ? 16 : 6;
  for (let j = -n; j <= n; j += 2) for (let i = -n; i <= n; i += 2) test(coarse, px + i, py + j);
  if (best < 0.47 && !global) {
    for (let j = -16; j <= 16; j += 2) for (let i = -14; i <= 14; i += 2) test(coarse, i, j);
  }
  best = -100;
  for (const [n, h] of [
    [2, 1],
    [1, 0.5],
    [1, 0.25],
  ]) {
    const ox = x,
      oy = y;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) test(fine, ox + i * h, oy + j * h);
  }
  return [x, y, best + penalty(x, y)];
}
const tracks = [];
let anchors;
for (let i = 0; i < counts.length; i++) {
  const frames = [];
  const s = cuts.path(i, 0),
    size = readFileSync(s),
    w = size.readUInt32BE(16),
    h = size.readUInt32BE(20);
  if (h !== 768) throw Error("Unexpected height " + h);
  const count = counts[i],
    N = w * h * 4;
  for (let start = 0; start < count; start += 26) {
    const n = Math.min(26, count - start);
    const raw = execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-start_number",
        String(start),
        "-i",
        s.slice(0, -8) + "%04d.png",
        "-frames:v",
        String(n),
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-",
      ],
      { maxBuffer: N * (n + 1) },
    );
    for (let f = 0; f < n; f++) {
      const { im, leg, wrists } = normalized(raw.subarray(f * N, (f + 1) * N), w, i);
      anchors ??= Object.fromEntries(
        Object.entries(points).map(([key, p]) => [key, template(im, ...p)]),
      );
      const last = frames.at(-1) || {},
        out = { leg, wrists };
      for (const [id, t] of Object.entries(anchors)) {
        const hit = flow(im, t, last[id] || [0, 0, 0.23], !frames.length);
        out[id] = hit;
      }
      frames.push(out);
    }
  }
  tracks.push(frames);
  console.log(names[i], count, "exposures");
}
const merge = (weighted) => {
  if (typeof weighted[0][1] === "number") return weighted.reduce((s, [w, v]) => s + v * w, 0);
  if (weighted.some((q) => q[1] == null)) return null;
  if (Array.isArray(weighted[0][1]))
    return weighted[0][1].map((v, k) => merge(weighted.map(([w, q]) => [w, q[k]])));
  return Object.fromEntries(
    Object.keys(weighted[0][1]).map((k) => [k, merge(weighted.map(([w, q]) => [w, q[k]]))]),
  );
};
const aligned = Object.fromEntries(
  stages.map((rows, i) => [
    catalog[i].id,
    rows.map(({ t, q }, n) => ({ t, q, ...merge(all[i][n].map((p) => [p.f, tracks[p.i][p.n]])) })),
  ]),
);
writeFileSync(
  "source/body-tracks.json",
  JSON.stringify(aligned, (k, v) => (typeof v === "number" ? +v.toFixed(5) : v)),
);
