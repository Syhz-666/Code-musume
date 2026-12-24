// Work in a non-rotating coordinate frame tied to the face, never screen space.
import { closeSync, openSync, readFileSync as read, readSync, writeFileSync } from "node:fs";

const {
  pts,
  face: [W, H, X, Y],
} = JSON.parse(read("lab/offsets.json"));
const v = process.argv[2] || "reference",
  fd = openSync("lab/eyes-" + v + ".rgb", "r"),
  rgb = Buffer.alloc(W * H * 3);
const avg = (a) => a.reduce((n, x) => n + x, 0) / a.length;
const med = (a) => (a.length ? a.sort((u, v) => u - v)[a.length >> 1] : null);
const get = (x, y) => 3 * ((y - Y) * W + (x - X));
const val = (p) => 0.25 * rgb[p] + 0.54 * rgb[p + 1] + 0.21 * rgb[p + 2];
const cut = (edge, p, d) =>
  edge + 0.5 - (d * (135 - val(p))) / (val(p - d * 3 * W) - val(p) + 1e-6);
function analyze(left) {
  const R = !left,
    mid = R ? 111 : 216,
    centreY = R ? 220 : 205,
    dir = R ? 1 : -1;
  const wing = R ? 82 : 242,
    range = R ? 56 : 55;
  let rows = [],
    rim = [],
    blueArea = 0,
    ink = 0;
  for (let j = -17; j <= range + 5; j++) {
    const x = wing + j * dir;
    let high = null,
      low = null,
      hiBlue = null,
      loBlue = null,
      tip = 0;
    for (let y = centreY - 33; y <= centreY + 29; y++) {
      const p = get(x, y),
        c = val(p),
        r = rgb[p],
        g = rgb[p + 1],
        b = rgb[p + 2];
      if (c < 135 && g < 140 && r < 176) {
        high ??= cut(y, p, 1);
        low = cut(y, p, -1);
        ink += Math.max(0, 135 - c) / 100;
      }
      if (y > centreY - 24 && c < 194 && b - r > 15 && b - g >= 3 && b >= 40) {
        if (high === null && Math.abs(x - mid) > 23) continue;
        hiBlue ??= y;
        loBlue = y;
        tip++;
        blueArea++;
        rows[y] ??= [];
        rows[y].push(x);
      }
    }
    rim.push({ x, high, low, hiBlue, loBlue, tip });
  }
  // Thin one-pixel ink wisps and glow are excluded from the eyelid envelope.
  const line = (j, k, r = 2) =>
    med(
      rim
        .slice(Math.max(0, 17 + j - r), 17 + j + r + 1)
        .map((p) => p[k])
        .filter((z) => Number.isFinite(z)),
    );
  const profile = (k) => [-10, -5, 0, 7, 14, 21, 28, 35, 42, 49, 55].map((j) => line(j, k));
  const upper = profile("high"),
    lower = profile("low");
  const dark = rim.filter((p) => p.high !== null && p.low - p.high > 1);
  const inner = R ? 121 : 211;
  const mids = rows.flatMap((list, y) => {
    const clean = list.filter((x) => Math.abs(x - inner) < 23);
    if (clean.length < 16 || y < centreY - 7 || y > centreY + 13) return [];
    const a = Math.min(...clean),
      b = Math.max(...clean);
    return [[(a + b + 1) * 0.5, y + 0.5, b - a + 1]];
  });
  // Catchlight = compact bright spot surrounded on all sides by dark iris.
  const white = [];
  for (let y = centreY - 19; y <= centreY + 10; y++)
    for (let x = inner - 11; x <= inner + 11; x++) {
      const p = get(x, y),
        c = val(p);
      if (c < 137 || rgb[p + 2] < 128) continue;
      let q = 0,
        d = 0;
      for (const i of [-1, 0, 1])
        for (const j of [-1, 0, 1]) {
          if (!i && !j) continue;
          const u = val(get(x + i * 5, y + j * 5));
          if (u < 126) q++;
          d += u;
        }
      if (q >= 6 || (q >= 5 && c - d / 8 > 120)) white.push([x + 0.5, y + 0.5, (c - 125) * q * q]);
    }
  const sum = white.reduce((n, r) => n + r[2], 0);
  const shine =
    white.length >= 2 ? [0, 1].map((j) => white.reduce((n, p) => n + p[j] * p[2], 0) / sum) : null;
  const blues = rim.filter((p) => p.tip >= 3 && Math.abs(p.x - inner) < 23);
  const peak = med(
    blues.filter((p) => p.hiBlue !== null && Math.abs(p.x - inner) < 12).map((p) => p.loBlue),
  );
  const radius = mids.length ? med(mids.map((d) => d[2])) * 0.5 : null;
  const centre = mids.length > 2 ? med(mids.map((d) => d[0])) : null;
  // Lower iris hue and brightest point are separate from eye aperture.
  let wx = 0,
    wy = 0,
    total = 0;
  for (let y = centreY - 8; y < centreY + 17; y++)
    for (let x = inner - 11; x <= inner + 11; x++) {
      const p = get(x, y),
        ring = rgb[p + 2] - rgb[p];
      if (ring < 9 || ring > 65 || val(p) > 67) continue;
      const a = (67 - val(p)) ** 2;
      wx += a * (x + 0.5);
      wy += a * (y + 0.5);
      total += a;
    }
  const pupil = total >= 3800 ? [wx / total, wy / total] : null;
  // A dark-centroid measurement alone follows the lashes when looking
  // up. Measure the transition into the pale lower reflection separately
  // from the coloured iris-to-cheek boundary. Ignore isolated glints.
  const edge = [],
    rimY = [],
    cy = R ? 223 : 210,
    cx = R ? 120 : 212;
  for (let x = cx - 6; x <= cx + 6; x++) {
    let prev, lastBlue, light, skin;
    for (let y = cy - 7; y <= cy + 23; y++) {
      const j = get(x, y);
      const grey = 0.24 * rgb[j] + 0.58 * rgb[j + 1] + 0.18 * rgb[j + 2];
      const blue = rgb[j + 2] - rgb[j];
      if (y >= cy - 5 && y < cy + 18 && prev < 128 && grey >= 128)
        light = y - 0.5 + (128 - prev) / (grey - prev);
      if (y >= cy + 6 && grey > 140 && lastBlue > 12 && blue <= 12)
        skin = y - 0.5 + (lastBlue - 12) / (lastBlue - blue);
      prev = grey;
      lastBlue = blue;
    }
    if (light != null) edge.push(light);
    if (skin != null) rimY.push(skin);
  }
  const centerThickness = med(
    rim
      .slice(30, 64)
      .filter((p) => p.low !== null)
      .map((p) => p.low - p.high),
  );
  return {
    upper,
    lower,
    start: dark[0]?.x,
    end: dark.at(-1)?.x,
    centerThickness,
    blueArea,
    ink,
    centre,
    radius,
    peak,
    shine,
    pupil,
    darkEdge: med(edge),
    lowerRim: med(rimY),
  };
}
const res = pts.map((q, i) => {
  readSync(fd, rgb, 0, rgb.length, i * rgb.length);
  return { ...q, r: analyze(false), l: analyze(true) };
});
closeSync(fd);
writeFileSync(
  "lab/features-" + v + ".json",
  JSON.stringify(res, (k, x) => (typeof x === "number" ? +x.toFixed(4) : x)),
);
console.log(v, res.length);
