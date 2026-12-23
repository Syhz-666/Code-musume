// Verify the delivered three-way movie, not just the unencoded model.
// Each panel must still contain the actor throughout the whole take.

import assert from "node:assert/strict";
import { execFileSync as run, spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync as read, writeFileSync as write } from "node:fs";

const { catalog } = JSON.parse(read("checks/character.json"));
const file = "comparison.mp4",
  slow = "review/neck-slow.mp4";
const frames = catalog.map((s) => Math.round(s.total * 60));
const start = frames.map((n, i) => frames.slice(0, i).reduce((s, x) => s + x, 0));
const count = frames.reduce((s, n) => s + n, 0);
function number(i, t) {
  return start[i] + Math.min(frames[i] - 1, Math.round((t * frames[i]) / catalog[i].total));
}
const ff = (args, video = file) =>
  run("ffmpeg", ["-v", "error", "-xerror", "-y", "-i", video, ...args], { stdio: "inherit" });
function probe(path, n, width, height, rate) {
  const {
    streams: [v],
  } = JSON.parse(
    run("ffprobe", [
      "-loglevel",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=codec_name,width,height,nb_frames,duration,r_frame_rate",
      "-of",
      "json",
      path,
    ]),
  );
  assert.equal(v.codec_name, "h264");
  assert.equal(v.width, width);
  assert.equal(v.height, height);
  assert.equal(+v.nb_frames, n);
  assert.equal(v.r_frame_rate, rate + "/1");
  assert(Math.abs(+v.duration - n / rate) < 0.002);
  return v;
}
const report = {
  film: probe(file, count, 1440, 948, 60),
  clips: catalog.map((s, i) => ({
    id: s.id,
    frame: start[i],
    count: frames[i],
    seconds: start[i] / 60,
  })),
};
const proc = spawn(
  "ffmpeg",
  [
    "-v",
    "error",
    "-xerror",
    "-i",
    file,
    "-vf",
    "crop=1440:416:0:180,scale=360:104:flags=area",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-",
  ],
  { stdio: ["ignore", "pipe", "inherit"] },
);
const done = once(proc, "close");
const size = 360 * 104 * 3,
  buffer = Buffer.alloc(size);
let offset = 0,
  n = 0;
const least = [Infinity, Infinity, Infinity],
  worst = [0, 0, 0];
for await (const block of proc.stdout) {
  let k = 0;
  while (k < block.length) {
    const amount = Math.min(size - offset, block.length - k);
    block.copy(buffer, offset, k, k + amount);
    offset += amount;
    k += amount;
    if (offset !== size) continue;
    for (let i = 0; i < 3; i++) {
      let skin = 0;
      for (let v = 22; v <= 63; v++)
        for (let u = -22; u <= 22; u++) {
          const j = 3 * (v * 360 + Math.round(62.5 + 117.5 * i) + u);
          if (buffer[j] > 145 && buffer[j] - buffer[j + 2] > 8 && buffer[j + 1] > 82) skin++;
        }
      if (skin < least[i]) {
        least[i] = skin;
        worst[i] = n;
      }
      assert(skin > 200, "missing subject in column " + i + " at " + n);
    }
    n++;
    offset = 0;
  }
}
assert.equal((await done)[0], 0);
assert.equal(offset, 0);
assert.equal(n, count);
report.panels = { count: n, minimumSkinPixels: least, worstFrames: worst };
const poses = [
  [0, 0],
  [0, 3.5],
  [0, 7.54],
  [1, 2.3],
  [2, 0.379],
  [2, 2.13],
  [3, 1.85],
  [4, 1.16],
  [5, 1.17],
  [6, 1.16],
  [7, 1.65],
  [7, 3.125],
];
const select = poses.map(([i, t]) => "eq(n," + number(i, t) + ")").join("+");
ff([
  "-vf",
  "select='" + select + "',crop=1440:368:0:230,scale=840:214:flags=lanczos,tile=2x6",
  "-frames:v",
  "1",
  "checks/encoded-neck.png",
]);
// Keep all exposures. This supplementary close-up plays three extracts at
// half speed, using the same crop origin throughout all three panels.
const ranges = [
  [0, 1.75, 4.8],
  [5, 0, catalog[5].total],
  [7, 0.61, 4.46],
];
let slowN = 0;
const fragments = ranges.map(([i, s, t]) => {
  const lo = number(i, s),
    hi = number(i, t);
  slowN += hi - lo + 1;
  return "between(n," + lo + "," + hi + ")";
});
const rule = "[0:v]select='" + fragments.join("+") + "',setpts=N/(30*TB),crop=1440:682:0:0[v]";
ff([
  "-filter_complex",
  rule,
  "-map",
  "[v]",
  "-an",
  "-r",
  "30",
  "-c:v",
  "libx264",
  "-crf",
  "14",
  "-pix_fmt",
  "yuv420p",
  "-preset",
  "veryfast",
  "-movflags",
  "+faststart",
  slow,
]);
report.slow = probe(slow, slowN, 1440, 682, 30);
ff(["-f", "null", "-"], slow);
write("checks/comparison.json", JSON.stringify(report, null, 2));
console.log(report.film, report.panels, report.slow);
