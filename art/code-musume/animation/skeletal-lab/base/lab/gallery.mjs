import { execFileSync as ex } from "node:child_process";
import { readFileSync as read, writeFileSync as write } from "node:fs";

const names = [
  "idle-cutout-v2",
  "thinking-cutout-v3",
  "working-cutout-v4",
  "attention-v1/waiting",
  "notification-cutout-v2/refined",
  "done-cutout-v1/refined",
  "error-cutout-v1/refined",
  "sleeping-cutout-v1/refined",
];
const groups = [
  [0, 0, 0],
  [0, 87, 87 / 24],
  [1, 106, 60 / 48 + 46 / 24],
  [2, 60, 1.75],
  [3, 52, 37 / 44 + 16 / 24],
  [3, 70, 37 / 44 + 34 / 24],
  [4, 26, 22 / 24],
  [5, 54, 34 / 24],
  [6, 36, 1.375],
  [7, 63, 64 / 24],
];
const dims = [
  [105, 44, 8],
  [105, 45, 8],
  [103, 46, 7],
  [109, 42, 7],
  [120, 44, 8],
  [106, 42, 8],
  [108, 42, 8],
  [102, 46, 7],
];
const src = groups.map(([i, n, sec], j) => {
  const f = "../../frames/workbuddy-" + names[i] + "/frames/" + String(n).padStart(4, "0") + ".png";
  const [w, left, top] = dims[i];
  const raw = read(f),
    width = raw.readUInt32BE(16),
    height = raw.readUInt32BE(20);
  const x = Math.round(((96.5 - left) / w) * width),
    y = Math.round(((64.5 - top) / 201) * height);
  const file = "source/detail-" + j + ".png";
  ex("ffmpeg", [
    "-v",
    "error",
    "-i",
    f,
    "-vf",
    "crop=304:290:" + (x - 152) + ":" + (y - 123),
    "-frames:v",
    "1",
    "-y",
    file,
  ]);
  return { i, n, sec, file, name: names[i], width, height, x, y };
});
write("source/detail.json", JSON.stringify(src, null, 2));
