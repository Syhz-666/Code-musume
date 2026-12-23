// Offline instrument. Project the actual registered exposures into a fixed
// face coordinate system so a head roll cannot be mistaken for a saccade.

import { execFileSync } from "node:child_process";
import { closeSync, openSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import cuts from "../project-frames.cjs";

const { all, registration, stages } = cuts;
const dim = [224, 138, 54, 144],
  [W, H, x0, y0] = dim;
const head = openSync("lab/eyes-reference.rgb", "w");
const frame = openSync("lab/action-reference.rgb", "w");
const pts = [];
let neutral;
const width = 414,
  height = 324,
  X = -40,
  Y = 227;
for (const [i, entries] of all.entries()) {
  const first = cuts.path(i, 0),
    size = readFileSync(first),
    w = size.readUInt32BE(16),
    h = size.readUInt32BE(20);
  const count =
    1 +
    Math.max(
      ...entries
        .flat()
        .filter((q) => q.i === i)
        .map((q) => q.n),
    );
  const N = w * h * 4,
    keep = new Set(
      entries
        .flat()
        .filter((q) => q.i === i)
        .map((q) => q.n),
    );
  const frames = new Map();
  for (let start = 0; start < count; start += 24) {
    const n = Math.min(24, count - start);
    const raw = execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-start_number",
        String(start),
        "-i",
        first.slice(0, -8) + "%04d.png",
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
    for (let f = 0; f < n; f++)
      if (keep.has(start + f))
        frames.set(start + f, { pixels: raw.subarray(f * N, (f + 1) * N), w, h });
  }
  if (i === 0) neutral = frames.get(0);
  for (const [index, parts] of entries.entries()) {
    const {
      q: [u, v, th],
      t,
    } = stages[i][index];
    const c = Math.cos(th),
      s = Math.sin(th),
      face = Buffer.alloc(3 * W * H),
      body = Buffer.alloc(3 * width * height);
    for (const { i: id, n, f } of parts) {
      const { pixels: r, w, h } = id === i ? frames.get(n) : neutral;
      const [rw, l, top] = registration[id],
        sx = w / (rw * 3.82),
        sy = h / (201 * 3.82);
      const ox = ((96.5 - l) * w) / rw,
        oy = ((64.5 - top) * h) / 201;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const dx = x + x0 + 0.5 - 166,
            dy = y + y0 + 0.5 - 213;
          const xx = ox + (u * 3.82 + dx * c - dy * s) * sx - 0.5,
            yy = oy + (v * 3.82 + dx * s + dy * c) * sy - 0.5;
          const a = Math.floor(xx),
            b = Math.floor(yy),
            p = 4 * (a + b * w),
            rx = xx - a,
            ry = yy - b;
          for (let k = 0; k < 3; k++) {
            const v1 = r[p + k] * (1 - rx) + r[p + k + 4] * rx,
              v2 = r[p + w * 4 + k] * (1 - rx) + r[p + w * 4 + k + 4] * rx;
            const z = (x + y * W) * 3 + k;
            face[z] = Math.min(255, face[z] + Math.round(f * (v1 * (1 - ry) + v2 * ry)));
          }
        }
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const a = Math.floor(ox + (x + X + 0.5 - 166) * sx),
            b = Math.floor(oy + (y + Y + 0.5 - 213) * sy),
            p = 4 * (a + b * w);
          const alpha = a < 0 || a >= w || b < 0 || b >= h ? 0 : r[p + 3] / 255;
          for (let k = 0; k < 3; k++) {
            const z = (x + y * width) * 3 + k;
            body[z] = Math.min(
              255,
              body[z] +
                Math.round(
                  f *
                    ((alpha ? r[p + k] * alpha : 0) +
                      (1 - alpha) * (k === 0 ? 224 : k === 1 ? 235 : 247)),
                ),
            );
          }
        }
    }
    pts.push({ i, index, t, q: [u, v, th] });
    writeSync(head, face);
    writeSync(frame, body);
  }
  console.log(i, cuts.names[i], entries.length);
}
closeSync(head);
closeSync(frame);
writeFileSync("lab/offsets.json", JSON.stringify({ pts, face: dim, body: [width, height, X, Y] }));
