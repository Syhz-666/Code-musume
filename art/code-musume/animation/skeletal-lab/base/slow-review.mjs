// Review copy. Half speed without generated in-betweens: every original
// captured frame of each selected range is shown exactly once at 30 fps.

import assert from "node:assert/strict";
import { execFileSync as ex } from "node:child_process";
import { readFileSync as read, writeFileSync as write } from "node:fs";

const { catalog } = JSON.parse(read("checks/character.json"));
const times = [
  [[3.23, 4.11]],
  [
    [0.35, 1.51],
    [4.61, 5.52],
    [6.2, 6.75],
  ],
  [[0.32, 1.67]],
  [
    [0.14, 0.92],
    [1.84, 2.61],
  ],
  [[0.14, 2.59]],
  [[0.46, 2.02]],
  [
    [0.18, 1.49],
    [4.92, 5.425],
  ],
  [
    [0.08, 0.85],
    [4.36, 4.855],
  ],
];
let frame = 0,
  total = 0;
const table = [];
for (const [i, s] of catalog.entries()) {
  const n = Math.round(s.total * 60);
  for (const [t0, t1] of times[i]) {
    const start = frame + Math.max(0, Math.round((t0 * n) / s.total)),
      stop = frame + Math.min(n, Math.round((t1 * n) / s.total));
    table.push({ id: s.id, start, stop, reviewStart: total / 30 });
    total += stop - start;
  }
  frame += n;
}
const select = table
  .map(({ start, stop }) => "between(n," + start + "," + (stop - 1) + ")")
  .join("+");
const movie = "review/slow.mp4";
ex("ffmpeg", [
  "-nostdin",
  "-v",
  "error",
  "-xerror",
  "-y",
  "-i",
  "inspection.mp4",
  "-vf",
  "select='" + select + "',setpts=N/(30*TB)",
  "-r",
  "30",
  "-an",
  "-c:v",
  "libx264",
  "-crf",
  "14",
  "-preset",
  "fast",
  "-pix_fmt",
  "yuv420p",
  "-movflags",
  "+faststart",
  movie,
]);
const stream = JSON.parse(
  ex("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "stream=nb_frames,duration,r_frame_rate",
    "-of",
    "json",
    movie,
  ]),
).streams[0];
assert.equal(stream.r_frame_rate, "30/1");
assert.equal(Number(stream.nb_frames), total);
assert(Math.abs(Number(stream.duration) - total / 30) < 0.001);
ex("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-i", movie, "-f", "null", "-"]);
write("checks/slow.json", JSON.stringify({ stream, table }, null, 2));
console.log(total, "selected source frames, all played at half speed");
