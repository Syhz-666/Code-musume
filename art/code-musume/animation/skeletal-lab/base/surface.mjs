// UV materials for the animated face and the rounded fingers. The skin
// sampler is the same V3 painted blank head, modulated for the lighting of
// the base rig. The edge of the material feathers over the cheek hatching.
import { execFileSync as exec } from "node:child_process";

const clamp = (t) => Math.max(0, Math.min(1, t));
const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const lerp = (a, b, t) => a + t * (b - a);
const curve = (a, t) => {
  let j = 1;
  while (j < a.length - 1 && a[j][0] < t) j++;
  const [m, n] = a[j - 1],
    [p, q] = a[j];
  return lerp(n, q, clamp((t - m) / (p - m)));
};
const add = (a, b, t) => a.map((v, j) => lerp(v, b[j], t));
export function material(name, w, h, shade, { images, project }) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        c = shade((x + 0.5) / w, (y + 0.5) / h);
      for (let j = 0; j < 4; j++) data[i + j] = Math.round(Math.max(0, Math.min(255, c[j] ?? 255)));
    }
  const bytes = exec(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      w + "x" + h,
      "-i",
      "-",
      "-f",
      "image2pipe",
      "-c:v",
      "png",
      "-",
    ],
    { input: data, maxBuffer: 18e6 },
  );
  images[name] = "data:image/png;base64," + bytes.toString("base64");
  project.images.push({ id: "tex_" + name, name, width: w, height: h });
}
// The under-chin contact shade belongs to the skinned throat. Use the
// existing body alpha so the shadow cannot fall on hair behind the neck.
// Leave the shared row at 314 identical to the top of the torso.
export function neckMaterial(kit, body, w) {
  const h = 316;
  material(
    "throat-tone",
    w,
    h,
    (u, v) => {
      const x = Math.floor(w * u),
        y = Math.floor(h * v);
      const i = 4 * (y * w + x),
        alpha = body[i + 3];
      const shade = smooth(310, 282, y - 0.0015 * (x - 448) ** 2) * smooth(313, 304, y);
      const gain = shade * smooth(161, 237, body[i]) * smooth(53, 38, Math.abs(x - 448.5));
      return [
        body[i],
        body[i + 1] * (1 - 0.171 * gain),
        body[i + 2] * (1 - 0.19 * gain),
        alpha < 12 ? 0 : alpha > 245 ? 255 : alpha,
      ];
    },
    kit,
  );
}

export function faceMaterials(kit) {
  const src = exec(
    "ffmpeg",
    ["-v", "error", "-i", "art/02-head-skin.png", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
    { maxBuffer: 10e6 },
  );
  material(
    "visage",
    840,
    540,
    (u, v) => {
      const x = 60 + 210 * u,
        y = 154 + 135 * v;
      const idx =
        4 * (Math.round(420 + (x - 166) * 1.93) + 1254 * Math.round(295 + (y - 200) * 1.66));
      const pigment = [src[idx] + 1, src[idx + 1] + 1, src[idx + 2] + 1.85];
      const mix = add([254, 238, 229], pigment, 0.4);
      const blush = (cx, cy) => Math.exp(-((x - cx) ** 2 / 660 + (y - cy) ** 2 / 370));
      const tone = add(mix, [255, 211, 199], clamp(blush(115, 250) + blush(221, 232)));
      const hl = Math.exp(-((x - 166) ** 2 / 139 + (y - 237) ** 2 / 79));
      const base = add(tone, [255, 247, 243], hl * 0.29);
      const right = x < 145;
      const outer = right
        ? curve(
            [
              [176, 106],
              [187, 99],
              [199, 91],
              [208, 83.6],
              [214, 82.42],
              [219, 82.08],
              [223, 82.2],
              [226, 83.35],
              [230, 85.4],
              [236, 88.99],
              [244, 93.43],
              [251, 97.95],
            ],
            y,
          )
        : curve(
            [
              [165, 211],
              [174, 222],
              [184, 238],
              [194, 242],
              [208, 241],
              [220, 235],
              [233, 225],
            ],
            y,
          );
      const distance = right ? x - outer : outer - x;
      const bottom = right
        ? curve(
            [
              [80, 228],
              [95, 239],
              [107, 242],
              [119, 243.2],
              [139, 237.4],
              [151, 224],
            ],
            x,
          )
        : curve(
            [
              [181, 209],
              [188, 218],
              [198, 227],
              [215, 227.8],
              [229, 225],
              [243, 213],
            ],
            x,
          );
      const top = right
        ? curve(
            [
              [75, 213],
              [100, 188],
              [117, 184],
              [132, 185],
              [144, 196],
            ],
            x,
          )
        : curve(
            [
              [180, 189],
              [195, 175],
              [210, 170],
              [228, 172],
              [243, 185],
              [258, 190],
            ],
            x,
          );
      // Hair locks continue past the eye. Their light and dark edges use a
      // strip perpendicular to the hair line, independent of lid openness.
      const shade = clamp(Math.max(smooth(0, 9, 7 - distance), smooth(0, 10, 187 - y) * 0.24));
      const warm = add(base, [249, 181, 162], shade * 0.54);
      const fall = smooth(-0.6, -2.24, distance),
        shadow = smooth(-11, -3, distance);
      const hair = add(
        add([252, 249, 251], [211, 209, 229], shadow * 0.55),
        [140, 104, 118],
        smooth(-5, -1.55, distance) * 0.84,
      );
      // Join the hairline to the painted ear, instead of continuing the
      // white fringe into the cheek when the outer lid retracts.
      const ear = right ? smooth(221.7, 226.7, y) * smooth(80.98, 83.83, x) : 0;
      const border = add(hair, [246, 183, 164], ear);
      const contour = right ? smooth(207, 220, y) * smooth(239, 231, y) : 0;
      const line = Math.exp(-((distance + 0.55) ** 2) / 0.94) * contour;
      const edge = add(add(warm, border, fall), [144, 67, 65], line * 0.91);
      const lashWing = right
        ? smooth(204, 209, y) * smooth(228, 224.56, y) * smooth(65, 73, x)
        : smooth(174, 180, y) * smooth(208, 198, y) * smooth(263, 253, x);
      const cover =
        smooth(bottom + 6, bottom + 1.4, y) *
        smooth(top - 3, top + 1.6, y) *
        Math.max(smooth(-7 + 4.7 * ear, -2 + 0.55 * ear, distance), lashWing);
      const a = cover * (right ? smooth(148, 140.5, x) : smooth(177, 186, x));
      const mouth = smooth(27, 20, Math.abs(x - 171)) * smooth(244, 249, y) * smooth(282, 276, y);
      const ink = add(edge, base, mouth);
      return [...ink, 255 * Math.max(a, mouth)];
    },
    kit,
  );
  // Sample the same illustrated iris atlas with the navy upper shadow and
  // cool translucent lower crescent of the homewear close-ups. The pupil
  // and limbal edge remain visible as the catchlights move independently.
  const parts = exec(
    "ffmpeg",
    ["-v", "error", "-i", "art/03-face-features.png", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
    { maxBuffer: 10e6 },
  );
  material(
    "iris-field",
    268,
    284,
    (u, v) => {
      const dx = 2 * u - 1,
        dy = 2 * v - 1,
        r = Math.hypot(dx, dy);
      const f = Math.min(1, 0.963 / Math.max(r, 0.0001));
      // Maintain the painted iris edge. A slightly rounder pupil leaves room
      // for the pale lower reflection when the character looks down.
      const centre = 1 - smooth(0.21, 0.58, r);
      const x = 304 + 113.2 * dx * f * (1 - 0.061 * centre),
        y = 757.5 + 116.7 * dy * f * (1 + 0.155 * centre);
      const i = (Math.floor(y) * 1024 + Math.floor(x)) * 4;
      const rgb = [0, 1, 2].map((k) => {
        const a = lerp(parts[i + k], parts[i + k + 4], x % 1);
        const b = lerp(parts[i + k + 4096], parts[i + k + 4100], x % 1);
        return lerp(a, b, y % 1);
      });
      const p = smooth(0.43, 0.74, v),
        q = smooth(0.29, 0.56, v);
      const vals = [0.813 - 0.245 * q, 0.742 - 0.13 * q, 0.781 - 0.109 * q];
      const dye = rgb.map((c, i) => c * lerp(vals[i], [0.9, 0.9, 0.968][i], smooth(0.55, 0.88, v)));
      // Two distinct reflections on the lower half of the cornea. The
      // crescent rises at either side of the pupil and stops at the ink rim.
      const shade = smooth(0.49, 0.36, r);
      const inner = Math.hypot(dx * 1.069, (dy - 0.772) * 1.087);
      const sky = smooth(0.84, 0.71, inner) * smooth(0.99, 0.77, r) * (1 - 0.55 * shade);
      const glaze = add(dye, [128, 158, 201], 0.665 * sky);
      const pin = smooth(0.685, 0.57, inner) * smooth(1.05, 0.96, r) * smooth(0.26, 0.37, dy);
      // Pale lower reflection in the PNG master, brightest at the centre.
      const lit = add(glaze, [200, 223, 247], (0.907 - 0.21 * dx * dx) * pin);
      // The top third of the original iris is violet-grey. A sharp dark
      // radial break separates it from the lower blue band. Keep the
      // reflection inside the iris, independently of the pupil below.
      const arc = smooth(-0.09, 0.02, dy + 0.44 * dx * dx);
      const cap = 1 - smooth(-0.22, -0.16, dy - 0.15 * dx * dx);
      const upper = add(lit, [69, 58, 91], 0.66 * cap);
      const warm = add(upper, [38, 32, 55], 0.43 * (1 - cap) * (1 - arc));
      const pupil = smooth(1.049, 0.87, Math.hypot(dx / 0.268, (dy - 0.009) / 0.349));
      const gleam = Math.exp(-((dx + 0.02) ** 2 / 0.014 + (dy + 0.136) ** 2 / 0.024));
      const centreInk = add([9, 15, 34], [51, 47, 79], gleam);
      const detail = add(warm, centreInk, pupil * 0.962);
      const ring = smooth(0.808, 0.921, r) * (0.976 - 0.65 * p * smooth(0.51, 0.95, dy));
      return add(detail, add([11, 4, 23], [29, 32, 57], p), ring);
    },
    kit,
  );
  // The upper iris changes colour as it moves into the lid shadow.
  // Leave the pupil, limbal line, lower reflection and highlights exposed.
  material(
    "iris-glaze",
    134,
    142,
    (u, v) => {
      const dx = 2 * u - 1,
        dy = 2 * v - 1;
      const rim = smooth(0.94, 0.73, Math.hypot(dx, dy));
      const core = smooth(0.19, 0.38, Math.hypot(dx, 0.82 * dy));
      const shade = smooth(0.19, -0.23, dy + 0.28 * dx * dx) * smooth(-0.97, -0.55, dy);
      return [111, 100, 91, 255 * rim * shade * (0.42 + 0.58 * core)];
    },
    kit,
  );
  // Blush tint is driven by the expression envelope, below the lashes.
  material(
    "blush",
    172,
    112,
    (u, v) => {
      const r = (u - 0.5) ** 2 * 4 + (v - 0.5) ** 2 * 4;
      return [251, 112, 112, 255 * (1 - smooth(0, 0.99, r ** 0.65))];
    },
    kit,
  );
  material(
    "lip-shade",
    122,
    34,
    (u, v) => [150, 58, 63, (122 + 115 * (Math.abs(u - 0.5) * 2) ** 2) * (1 - 0.52 * v)],
    kit,
  );
  material(
    "lid-shadow",
    190,
    96,
    (u, v) => [103, 74, 88, 58 * smooth(1, 0.75, v) * (1 - u * 0.34)],
    kit,
  );
  material(
    "corner-ink",
    182,
    80,
    (u, v) => {
      const ink = add([62, 6, 15], [202, 47, 44], smooth(0.02, 0.78, u));
      return [...ink, 255 * (1 - 0.57 * smooth(0.39, 1, u))];
    },
    kit,
  );
  material(
    "lash-ink",
    270,
    96,
    (u, v) => {
      const t = clamp((u - 0.16) / 0.84);
      const ends = clamp(smooth(0.43, 0.028, t) + smooth(0.7, 1, t));
      const hue = add([14, 6, 13], [101, 14, 22], ends * 0.82);
      const glimmer = Math.exp(-((t - 0.53) ** 2 / 0.052 + (v - 0.36) ** 2 / 0.026));
      return [...add(hue, [122, 117, 134], glimmer * 0.38), 255 * smooth(-0.04, 0.123, u)];
    },
    kit,
  );
}
