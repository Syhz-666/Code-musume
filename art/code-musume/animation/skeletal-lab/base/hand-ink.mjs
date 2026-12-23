// Orthographic toon material bake for an angular hand view. The same
// joint locations are used in the native weighted hand meshes. No raw
// video frames enter the rig.
import { clamp, cos, lengths, lerp, rad, sin, skeleton, smooth, surfaces } from "./hand-model.mjs";
export const dim = 64,
  center = 32,
  floor = 58;
export function bake(pose, scale = 6) {
  const rig = skeleton(pose),
    w = dim * scale,
    count = w * w;
  const z = new Float32Array(count).fill(-1e4),
    labels = new Int8Array(count).fill(-1);
  const u = new Float32Array(count),
    v = new Float32Array(count),
    nz = new Float32Array(count);
  let patches = 0;
  const tri = (id, p, q, r) => {
    const ax = (p[0] + center) * scale - 0.5,
      ay = (floor - p[1]) * scale - 0.5;
    const bx = (q[0] - p[0]) * scale,
      by = -(q[1] - p[1]) * scale;
    const cx = (r[0] - p[0]) * scale,
      cy = -(r[1] - p[1]) * scale;
    const det = bx * cy - cx * by;
    if (Math.abs(det) < 1e-6) return;
    const x0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx))),
      x1 = Math.min(w - 1, Math.floor(ax + Math.max(0, bx, cx)));
    const y0 = Math.max(0, Math.ceil(ay + Math.min(0, by, cy))),
      y1 = Math.min(w - 1, Math.floor(ay + Math.max(0, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const s = ((x - ax) * cy - (y - ay) * cx) / det,
          t = ((y - ay) * bx - (x - ax) * by) / det;
        if (s < -0.00001 || t < -0.00001 || s + t > 1.00001) continue;
        const i = y * w + x;
        const val = (k) => p[k] + s * (q[k] - p[k]) + t * (r[k] - p[k]);
        const depth = val(2);
        if (z[i] >= depth) continue;
        z[i] = depth;
        labels[i] = id;
        u[i] = val(3);
        v[i] = val(4);
        nz[i] = val(5);
      }
    patches++;
  };
  surfaces(rig, tri);
  const result = Buffer.alloc(count * 4);
  const pitch = pose[1] * rad,
    roll = pose[0] * rad;
  const palm = smooth(0.1, -0.81, cos(roll)),
    k = (x, y) => Math.exp(-x * x - y * y);
  const pal = labels.map((l) => (l === 6 ? 5 : l));
  // Analytic screen-space coverage of the union of the finger and
  // palm volumes. A sub-unit fillet rounds off the webbing and prevents
  // the joints of individual swept tubes from looking faceted.
  const field = Float32Array.from(labels, (l) => (l < 0 ? 0 : 1)),
    temp = new Float32Array(count);
  const half = Math.max(1, Math.round(scale * 0.53)),
    width = half * 2 + 1;
  function blur(src, out, step, other) {
    for (let line = 0; line < w; line++) {
      const start = line * other;
      let value = 0;
      for (let j = 0; j < half; j++) value += src[start + j * step];
      for (let j = 0; j < w; j++) {
        if (j + half < w) value += src[start + (j + half) * step];
        if (j > half) value -= src[start + (j - half - 1) * step];
        out[start + j * step] = value / width;
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    blur(field, temp, 1, w);
    blur(temp, field, w, 1);
  }
  const stain = new Float32Array(count),
    shade = new Float32Array(count);
  const nbs = [1, -1, w, -w];
  const spread = (p, r, alpha, to) => {
    const range = Math.ceil(r);
    for (let j = -range; j <= range; j++)
      for (let i = -range; i <= range; i++) {
        const a = (i * i + j * j) / (r * r);
        if (a > 1) continue;
        const q = p + i + j * w;
        to[q] = Math.max(to[q], alpha * (a <= 0.25 ? 1 : smooth(1, 0.25, a)));
      }
  };
  const ss = scale * 0.91;
  for (let i = 0; i < count; i++) {
    if (pal[i] === -1) continue;
    const x = i % w,
      y = Math.floor(i / w);
    for (const off of nbs) {
      const q = i + off;
      if (pal[q] === -1) {
        if (y >= floor * scale - 1 && Math.abs(x - center * scale) < 10.5 * scale) continue;

        const web = smooth(0.58, 0.779, field[i]);
        if (web > 0.01) spread(i, scale * 0.535, web * 0.96, stain);
        spread(i, scale * 3.18, 0.68, shade);
      } else if (pal[i] !== pal[q] && z[i] > z[q]) {
        const l = pal[i],
          r = pal[q],
          d = z[i] - z[q];
        const t = l === 0 || r === 0 ? (l === 5 || r === 5 ? 0.39 : 0.28) : 1;
        const d1 = smooth(0.66, 3.86, d);
        const distal = l > 0 && r > 0 && labels[i] !== 6 && labels[q] !== 6;
        const sep = distal ? smooth(-0.6, 3.55, Math.max(v[i], v[q])) : 0;
        const curl = distal ? smooth(31, 58, Math.max(pose[l + 1][1], pose[r + 1][1])) : 1;
        const taper = distal
          ? 0.084 + 0.916 * smooth(-1.1, lerp(10.8, 5.57, curl), Math.max(v[i], v[q]))
          : 0.69;
        const amount = t * Math.max(d1, sep * 0.9 * smooth(0, 0.048, d)) * taper;
        if (amount > 0.05) spread(q, scale * (0.213 + 0.324 * amount), amount, stain);
        if (amount > 0.01) spread(q, scale * 2.26, 0.84 * amount, shade);
      }
    }
  }
  const sample = (i, j) =>
    labels[j] === -1 ? z[i] - 4 : Math.abs(z[i] - z[j]) < 4.2 ? z[j] : z[i];
  const step = Math.max(1, Math.round(ss));
  for (let i = 0; i < count; i++) {
    const id = labels[i],
      coverage = field[i];
    if (coverage < 0.424) continue;
    const x = u[i],
      y = v[i],
      h = nz[i],
      p = i * 4;
    const dx = (sample(i, i + step) - sample(i, i - step)) / ((2 * step) / scale);
    const dy = (sample(i, i + w * step) - sample(i, i - w * step)) / ((2 * step) / scale);
    const light = (1 + 0.23 * dx + 0.29 * dy) / Math.hypot(1, dx, dy);
    const ao = clamp(
      (sample(i, i + step) +
        sample(i, i - step) +
        sample(i, i + w * step) +
        sample(i, i - w * step) -
        4 * z[i]) *
        0.39,
    );
    let detail = 0,
      bounce = 0,
      nail = 0;
    if (id > 0 && id < 6) {
      const len = lengths[id - 1],
        tip = len[0] + len[1] + len[2];
      const back = smooth(0.29, 0.86, h);
      nail = k(x / 0.61, (y - tip + 3.44) / 2.5) * back;
      const flex = smooth(0.15, -0.61, h);
      detail +=
        flex * (k(x * 0.86, (y - len[0]) / 0.31) + k(x * 1.4, (y - len[0] - len[1]) / 0.31)) * 0.13;
      bounce += k(x * 0.75, (tip - y) / 4.62) * 0.218;
    } else if (id === 0) {
      detail =
        palm *
        (0.26 * k((x + 4.4 + 0.39 * (y - 18) + 0.042 * (y - 15) ** 2) / 0.73, (y - 15) / 6.2) +
          0.172 * k((y - 19.7 - 0.06 * x + 0.008 * x * x) / 0.63, x / 8.7));
    }
    const tone = clamp(
      0.51 * (1 - light) +
        0.477 * shade[i] +
        0.157 * ao +
        detail +
        bounce +
        0.088 * smooth(0.98, 0.68, coverage),
    );
    // Close sub-texel gaps along a turning knuckle without painting
    // through webbing or changing the alpha silhouette.
    const line =
      0.55 * stain[i] + 0.1125 * (stain[i - 1] + stain[i + 1] + stain[i - w] + stain[i + w]);
    const ring = clamp(
      Math.max(smooth(0.879, 0.705, coverage) * 0.962, line * 0.899, id === -1 ? 0.91 : 0),
    );
    const c = [lerp(254, 246, tone), lerp(229, 182, tone), lerp(218, 164, tone)];
    for (let j = 0; j < 3; j++) {
      const painted = lerp(c[j], [255, 241, 230][j], nail * 0.99);
      result[p + j] = Math.round(lerp(painted, [121, 61, 45][j], ring));
    }
    result[p + 3] = Math.round(255 * smooth(0.424, 0.554, coverage));
  }
  return { result, w, rig, z, labels };
}
