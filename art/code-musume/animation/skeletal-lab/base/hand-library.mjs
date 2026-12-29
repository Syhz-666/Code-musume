// Pose-dependent illustration library. Only angle samples, independent
// of duration or frame rate. Both left and right hand use a single atlas.
import { execFileSync as exec } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { bake, center, dim, floor } from "./hand-ink.mjs";
import { action, lerp, smooth } from "./hand-model.mjs";

// Extra knots only where the thumb crosses the palm, the hand turns
// edge-on or the keys obscure one another. Neither durations nor rendered
// frame counts influence these angular samples.
const palmTurn = [
  0, 0.07, 0.13, 0.169, 0.206, 0.24, 0.275, 0.31, 0.346, 0.38, 0.415, 0.45, 0.475, 0.5, 0.52, 0.539,
  0.555, 0.585, 0.62, 0.655, 0.69, 0.72, 0.75, 0.783, 0.815, 0.848, 0.88, 0.94, 1,
];
export const views = {
  hand: [0],
  chin: [0, 0.19, 0.37, 0.5, 0.565, 0.63, 0.73, 0.82, 0.9, 1],
  keys: [
    0, 0.16, 0.29, 0.42, 0.54, 0.63, 0.67, 0.71, 0.75, 0.79, 0.825, 0.86, 0.895, 0.93, 0.952, 0.971,
    0.986, 1,
  ],
  heart: [0, 0.23, 0.49, 0.73, 1],
  open: palmTurn,
  wave: palmTurn,
};
export const angles = (name, t) =>
  !t
    ? "hand"
    : t === 1
      ? name
      : (name === "wave" && t <= 0.52 ? "open" : name) + "-" + Math.round(1000 * t);
const set = new Map();
for (const [name, knots] of Object.entries(views))
  for (const t of knots) {
    const id = angles(name, t);
    if (!set.has(id)) set.set(id, { name, t, id, index: set.size, pose: action(name, t) });
  }
export const library = Array.from(set.values());
const grid = 8,
  rate = 6,
  tile = dim * rate,
  width = tile * grid,
  height = tile * Math.ceil(set.size / grid);
export function uv(item, u, v) {
  const col = item.index % grid,
    row = Math.floor(item.index / grid);
  return [(tile * col + rate * (u + center)) / width, (tile * row + rate * (floor - v)) / height];
}
const program = (args, input) =>
  exec("ffmpeg", ["-v", "error", ...args], { input, maxBuffer: 64e6 });
const decode = (f) => program(["-i", f, "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);
export function registerHands({ images, project }) {
  const path = "art/hand-angles.png",
    stamp = "art/hand-angles.build";
  const hash = createHash("sha256");
  for (const src of ["hand-library.mjs", "hand-model.mjs", "hand-ink.mjs", "art/body.png"])
    hash.update(readFileSync(src));
  const sig = hash.digest("hex");
  if (!existsSync(path) || !existsSync(stamp) || readFileSync(stamp, "utf8") !== sig) {
    const data = Buffer.alloc(width * height * 4),
      skin = decode("art/body.png");
    const wrist = (u, j) => {
      const x = Math.max(0, Math.min(886, 142 - u / 0.306 - 0.5)),
        x0 = Math.floor(x);
      return [829, 830].reduce((sum, y) => {
        const b = (y * 887 + x0) * 4 + j;
        return sum + lerp(skin[b], skin[b + 4], x - x0) * 0.5;
      }, 0);
    };
    for (const item of library) {
      const { result, w } = bake(item.pose, rate * 2);
      const ox = (item.index % grid) * tile,
        oy = Math.floor(item.index / grid) * tile;
      // Area sampling in premultiplied space. Match the seam to the last
      // painted row on the existing forearm, including anti-alias coverage.
      for (let y = 0; y < tile; y++)
        for (let x = 0; x < tile; x++) {
          const i = ((oy + y) * width + ox + x) * 4,
            j = (y * 2 * w + x * 2) * 4;
          const u = (x + 0.5) / rate - center,
            v = floor - (y + 0.5) / rate;
          const strip = smooth(4.85, 0.25, v),
            p = [j, j + 4, j + 4 * w, j + 4 * w + 4];
          let a = 0;
          for (const px of p) a += result[px + 3];
          if (v < -2.6) continue;
          const aw = strip ? Math.max(0, wrist(u, 3)) : 0,
            alpha = lerp(a / 4, aw, strip);
          if (alpha < 2) continue;
          data[i + 3] = Math.min(255, Math.round(alpha * 1.012));
          for (let c = 0; c < 3; c++) {
            let sum = 0;
            for (const px of p) sum += result[px + c] * result[px + 3];
            data[i + c] = Math.round(lerp(sum / 4, strip ? wrist(u, c) * aw : 0, strip) / alpha);
          }
        }
    }
    program(
      ["-f", "rawvideo", "-s", width + "x" + height, "-pix_fmt", "rgba", "-i", "-", "-y", path],
      data,
    );
    writeFileSync(stamp, sig);
  }
  images.hands = "data:image/png;base64," + readFileSync(path).toString("base64");
  project.images.push({ name: "hands", id: "tex_hands", width, height });
}
