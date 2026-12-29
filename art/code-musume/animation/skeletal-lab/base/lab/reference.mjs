// Read actual registered frame sequence of each clip for timing measurements.
import { execFileSync as ff } from "node:child_process";
import { readFileSync as read, writeFileSync as write } from "node:fs";

const root = "../../../../../apps/pet/assets/homewear-original/";
const form = JSON.parse(read(root + "musume.json")).forms[0];
const { cellWidth: W, cellHeight: H, columns: C } = form;
const states = [
  "idle",
  "thinking",
  "working",
  "waiting-permission",
  "notification",
  "done",
  "error",
  "sleeping",
];
const cache = new Map();
function source(clip, i) {
  const img = clip.image || form.image;
  if (!cache.has(img))
    cache.set(
      img,
      ff(
        "ffmpeg",
        ["-loglevel", "error", "-i", root + img, "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
        { maxBuffer: 1.5e8 },
      ),
    );
  const bytes = cache.get(img),
    p = clip.row * C + clip.column + i;
  const x0 = (p % C) * W,
    y0 = Math.floor(p / C) * H;
  const at = (x, y) => (x0 + x + (y0 + y) * C * W) * 4;
  // Floating light gray stage. No change to the reference atlas.
  const yr = new Float32Array(W * H),
    r = new Float32Array(W * H),
    b = new Float32Array(W * H);
  for (let y = 22; y < 100; y++)
    for (let x = 35; x < 156; x++) {
      const idx = at(x, y),
        j = x + y * W;
      r[j] = bytes[idx];
      b[j] = bytes[idx + 2];
      yr[j] =
        ((255 - 0.28 * bytes[idx] - 0.51 * bytes[idx + 1] - 0.21 * bytes[idx + 2]) *
          bytes[idx + 3]) /
        255;
    }
  return { at, bytes, yr, r, b };
}
const lerp = (a, b, t) => a + (b - a) * t;
const val = (a, x, y) => {
  const u = x | 0,
    v = y | 0,
    t = x - u,
    r = y - v;
  const i = u + v * W;
  return lerp(lerp(a[i], a[i + 1], t), lerp(a[i + W], a[i + W + 1], t), r);
};
const first = source(form.clips.idle, 0);
const feats = [];
for (let x = 62; x < 132; x++)
  for (let y = 26; y < 85; y++) {
    const i = y * W + x;
    if (x > 71 && x < 120 && y > 45 && y < 80 && !(x > 91 && x < 99 && y < 65)) continue;
    if (
      first.yr[i] > 37 ||
      Math.abs(first.yr[i + 1] - first.yr[i - 1]) + Math.abs(first.yr[i + W] - first.yr[i - W]) > 44
    )
      feats.push([x - 96, y - 64, first.yr[i]]);
  }
function features(f, prev) {
  const cost = ([u, v, rot]) => {
    const c = Math.cos(rot),
      s = Math.sin(rot);
    let sum = 0;
    for (const [x, y, z] of feats)
      sum += Math.min(Math.abs(val(f.yr, 96 + u + x * c - y * s, 64 + v + x * s + y * c) - z), 50);
    return sum;
  };
  let q = prev.slice(),
    best = cost(q);
  for (const step of [1, 0.5, 0.25, 0.125, 0.0625])
    for (let pass = 0; pass < 5; pass++) {
      let progress = false;
      for (const j of [0, 1, 2])
        for (const d of [-1, 1]) {
          const p = q.slice();
          p[j] += (d * step) / (j === 2 ? 23 : 1);
          const err = cost(p);
          if (err < best) {
            q = p;
            best = err;
            progress = true;
          }
        }
      if (!progress) break;
    }
  const [u, v, a] = q,
    c = Math.cos(a),
    s = Math.sin(a);
  const rect = (cx, cy, w, h, weight) => {
    let sum = 0,
      mx = 0,
      my = 0,
      yy = 0,
      xx = 0,
      peak = 0;
    for (let y = cy - h; y <= cy + h; y++)
      for (let x = cx - w; x <= cx + w; x++) {
        const X = 96 + u + (x - 96) * c - (y - 64) * s,
          Y = 64 + v + (x - 96) * s + (y - 64) * c;
        const l = weight(val(f.yr, X, Y), val(f.r, X, Y), val(f.b, X, Y));
        sum += l;
        mx += l * x;
        my += l * y;
        yy += l * y * y;
        xx += l * x * x;
        peak = Math.max(peak, l);
      }
    if (!sum) return [0, cx, cy, 0, 0, 0];
    return [
      sum / 200,
      mx / sum,
      my / sum,
      Math.sqrt(Math.max(0, xx / sum - (mx / sum) ** 2)),
      Math.sqrt(Math.max(0, yy / sum - (my / sum) ** 2)),
      peak,
    ];
  };
  const eye = (cx, cy) => rect(cx, cy, 8, 9, (y) => Math.max(y - 82, 0));
  const pupil = (cx, cy) =>
    rect(cx, cy, 7, 8, (y, r, b) => Math.min(Math.max(0, b - r - 10) * 2, Math.max(y - 20, 0)));
  const l = eye(82, 65),
    r = eye(109, 62),
    i = pupil(82, 65),
    j = pupil(109, 62);
  const lip = rect(96, 76, 5, 4, (y, r, b) => Math.max(y - 37, 0));
  return { q, err: best / feats.length, l, r, i, j, lip };
}
const out = {};
for (const state of states) {
  const rows = [];
  out[state] = rows;
  let t = 0,
    prior = [0, 0, 0];
  for (const ext of ["-enter", "", "-exit"]) {
    const clip = form.clips[state + ext];
    if (!clip) continue;
    for (let i = 0; i < clip.frames; i++) {
      const f = source(clip, i);
      const m = features(f, prior);
      prior = m.q;
      rows.push({ t, idx: i, seg: ext || "hold", ...m });
      t += 1 / clip.fps;
    }
  }
  const eye = (a) => (a.l[0] + a.r[0]) / 2;
  const nums = rows.map(eye);
  const max = Math.max(...nums);
  const dips = rows.flatMap((a, i) => (eye(a) < 0.69 * max ? [i] : []));
  const tab = (n) => Number(n.toFixed(2));
  const speed = (a) => tab((a.q[2] * 180) / Math.PI);
  const ticks = rows.filter((a, i) => !(i % Math.ceil(rows.length / 12)));
  console.log(
    state,
    tab(t),
    "blinks",
    dips[0] !== undefined ? [dips[0], dips.at(-1), dips.length] : [],
    dips.length < 40 ? dips.map((i) => i + "@" + tab(rows[i].t)).join(" ") : "",
  );
  for (const [k, fn] of Object.entries({
    rot: speed,
    x: (a) => a.q[0],
    y: (a) => a.q[1],
    iris: (a) => a.i[0] + a.j[0],
    eyes: eye,
    mouth: (a) => a.lip[0],
  }))
    console.log(k, ticks.map((a) => tab(fn(a))).join(" "));
}
write(
  "source/measurements.json",
  JSON.stringify(out, (k, v) => (typeof v === "number" ? +v.toFixed(5) : v)),
);
