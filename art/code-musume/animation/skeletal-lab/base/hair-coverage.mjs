// The front painting is flattened against white between the two locks above
// the ears. Register BOTH edges in its original UV space. A colour key would
// erase the white reflections on the neighbouring strands. These coordinates
// travel with the skinned front mesh, independently of the hair behind it.
import { execFileSync } from "node:child_process";
import { material } from "./surface.mjs";

// [drawing y, inside of the outside strand, outside of the inside strand]
// x is always ordered from image left to image right. At the tips the two
// edges meet. The interval above the right ear opens below the stroke.
const gaps = [
  [
    [147, 40.1, 40.1],
    [151, 38.56, 41.2],
    [156, 36.84, 40.44],
    [162, 34.85, 39.57],
    [168, 32.99, 38.84],
    [175, 31.38, 38.12],
    [181, 30.34, 37.71],
    [185, 30.02, 36.72],
    [192, 29.91, 34.16],
    [197, 29.89, 32.21],
    [201, 30, 30.77],
    [203, 30.23, 30.23],
  ],
  [
    [167, 291.2, 291.2],
    [173, 291.03, 292.67],
    [178, 290.98, 293.68],
    [183, 292.68, 294.54],
    [188, 294.87, 294.87],
  ],
  [
    [214, 289.54, 289.54],
    [219, 288.56, 290.68],
    [223, 288.34, 291.98],
    [230, 288.1, 293.93],
    [239, 288.05, 295.88],
    [244, 288.09, 296.12],
    [259, 289.33, 292.04],
    [262, 289.88, 289.88],
  ],
];

function opening(row, y) {
  let i = 1;
  while (i < row.length - 1 && row[i][0] < y) i++;
  const a = row[i - 1],
    b = row[i];
  const u = (y - a[0]) / (b[0] - a[0]);
  return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

export function frontMaterial(kit) {
  const w = 330,
    h = 752;
  const src = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    "art/original.png",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-",
  ]);
  if (src.length !== 4 * w * h) throw Error("Re-register front hair on the new painting");
  const holes = Array.from({ length: h }, (_, j) =>
    gaps.filter((g) => j >= g[0][0] && j < g.at(-1)[0]).map((g) => opening(g, j + 0.5)),
  );
  material(
    "front",
    w,
    h,
    (u, v) => {
      const x = Math.floor(u * w),
        y = Math.floor(v * h);
      const i = 4 * (x + w * y);
      const color = [src[i], src[i + 1], src[i + 2]];
      let alpha = src[i + 3];
      // The crown silhouette in the source is binary. Estimate subpixel
      // coverage only on the outside, retaining the original outline pigment.
      if (
        y >= 22 &&
        y < 222 &&
        x >= 4 &&
        x < w - 4 &&
        (!alpha || !src[i - 4 + 3] || !src[i + 4 + 3] || !src[i - 4 * w + 3] || !src[i + 4 * w + 3])
      ) {
        let total = 0,
          ink = 0;
        const edge = [0, 0, 0];
        for (let j = -2; j <= 2; j++)
          for (let k = -2; k <= 2; k++) {
            const p = i + 4 * (w * j + k);
            const wt = (3 - Math.abs(j)) * (3 - Math.abs(k));
            if (!src[p + 3]) continue;
            total += wt;
            if (!alpha) {
              for (let c = 0; c < 3; c++) edge[c] += wt * src[p + c];
              ink += wt;
            }
          }
        alpha = 255 * Math.min(1, Math.max(0, (total / 81 - 0.25) * 2));
        if (ink) for (let c = 0; c < 3; c++) color[c] = edge[c] / ink;
      }
      // The flattened collar has two near-black stroke intersections at
      // the chin. They belong to the old neck, not to the moving jaw. Keep
      // the jaw silhouette but limit those texels to the adjacent ink tone.
      if (y >= 277 && y <= 291 && x >= 126 && x <= 215) {
        const f = Math.min(1, (x - 126) / 17, (215 - x) / 13);
        const gain = Math.max(0, Math.min(1, (177 - color[1]) / 94)) * f;
        const ink = [137, 77, 71];
        for (let c = 0; c < 3; c++) color[c] += (ink[c] - color[c]) * gain;
      }
      for (const [left, right] of holes[y]) {
        const covered = Math.max(0, Math.min(right, x + 1) - Math.max(left, x));
        alpha *= 1 - covered;
      }
      return [...color, alpha];
    },
    kit,
  );
}
