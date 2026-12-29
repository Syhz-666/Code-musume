import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const dirs = [
  "idle-cutout-v2",
  "thinking-cutout-v3",
  "working-cutout-v4",
  "attention-v1/waiting",
  "notification-cutout-v2/refined",
  "done-cutout-v1/refined",
  "error-cutout-v1/refined",
  "sleeping-cutout-v1/refined",
];
const ff = (args, input) =>
  execFileSync("ffmpeg", ["-loglevel", "error", ...args], { maxBuffer: 22e6, input });
const frames = [
  [1, [0, 26, 35, 40, 46, 56, 82, 132], 73, 247],
  [2, [0, 11, 17, 22, 27, 31, 52, 83], 72, 302],
  [3, [0, 6, 12, 17, 22, 27, 34, 48], 154, 260],
  [4, [4, 12, 19, 28, 35, 48, 79, 87], 214, 193],
  [6, [5, 8, 11, 14, 17, 19, 24, 34], 59, 289],
];
const w = 243,
  h = 245,
  buf = Buffer.alloc(w * h * 8 * 5 * 3);
for (const [r, [i, ids, left, top]] of frames.entries()) {
  const data = ff(
    [
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "-i",
      "-",
      "-vf",
      "crop=" + w + ":" + h + ":" + left + ":" + top,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-",
    ],
    Buffer.concat(
      ids.map((n) =>
        readFileSync(
          "../../frames/workbuddy-" + dirs[i] + "/frames/" + String(n).padStart(4, "0") + ".png",
        ),
      ),
    ),
  );
  for (let p = 0; p < w * h * ids.length; p++) {
    const j = p % (w * h),
      x = (j % w) + Math.floor(p / (w * h)) * w,
      y = Math.floor(j / w) + r * h;
    const a = data[p * 4 + 3] / 255;
    for (let k = 0; k < 3; k++)
      buf[(y * w * 8 + x) * 3 + k] = Math.round(a * data[p * 4 + k] + (1 - a) * (219 + 11 * k));
  }
}
ff(
  [
    "-f",
    "rawvideo",
    "-s",
    w * 8 + "x" + h * 5,
    "-pix_fmt",
    "rgb24",
    "-i",
    "-",
    "-y",
    "review/gesture-source.png",
  ],
  buf,
);
