// Delivery checks for the close-up and the state-change reel, independent
// of the renderer. All images must post-date the actual exported rig.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";

const get = (p) => JSON.parse(readFileSync("checks/" + p + ".json"));
const output = {};
const rigTime = statSync("checks/character.json").mtimeMs;
function fresh(file) {
  const info = statSync(file);
  assert(info.size > 0 && info.mtimeMs >= rigTime - 1000, "stale output " + file);
}
for (const title of [
  "validation",
  "timing",
  "eyelids",
  "continuity",
  "strain",
  "body",
  "finger-interruptions",
  "jaw-profile",
  "anatomy",
  "angles",
  "neck-coverage",
  "observed",
  "handoffs",
  "slow",
  "media",
  "comparison",
  "mouth",
]) {
  fresh("checks/" + title + ".json");
}
for (const file of [
  "preview.html",
  "comparison.mp4",
  "motions.mp4",
  "inspection.mp4",
  "musume-base.bone2d",
  "facial-change.png",
  "expressions.png",
  "hands.png",
  "desktop-size.png",
  "neck-comparison.png",
  "board.png",
  "detail.png",
  "review/thinking.png",
  "review/eyes.png",
  "review/blink.png",
  "review/switch.png",
  "review/palm.png",
  "review/slow.mp4",
  "review/neck-slow.mp4",
  "checks/film.png",
  "checks/handoffs.png",
  "checks/encoded-neck.png",
  "checks/ui.png",
])
  fresh(file);
for (const key of Object.keys(get("validation").clips)) fresh("videos/" + key + ".mp4");
const probe = (file, n, w, h, rate) => {
  fresh(file);
  const {
    streams: [v],
  } = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,width,height,nb_frames,duration,r_frame_rate",
      "-of",
      "json",
      file,
    ]),
  );
  assert.equal(v.width, w);
  assert.equal(v.height, h);
  assert.equal(v.codec_name, "h264");
  assert.equal(+v.nb_frames, n);
  assert.equal(v.r_frame_rate, rate + "/1");
  assert(Math.abs(+v.duration - n / rate) < 0.001);
  output[file] = v;
};
const handoffs = get("handoffs");
probe("review/handoffs.mp4", handoffs.total, 1120, 764, 60);
execFileSync("ffmpeg", ["-v", "error", "-xerror", "-i", "review/handoffs.mp4", "-f", "null", "-"]);
const movie = "review/thinking.mp4",
  count = Math.round(get("validation").clips.thinking.duration * 60);
probe(movie, count, 1440, 948, 30);
// Verify both panels contain face pixels for the entire shot and register
// the main beats in the saved stream, including a half-closed exposure.
const w = 180,
  h = 118,
  N = w * h * 3;
const raw = execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-xerror",
    "-i",
    movie,
    "-vf",
    "scale=180:118:flags=area",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ],
  { maxBuffer: N * (count + 2) },
);
assert.equal(raw.length, N * count);
const lo = [Infinity, Infinity],
  turns = [0, 0];
for (let n = 0; n < count; n++)
  for (let k = 0; k < 2; k++) {
    let skin = 0,
      change = 0;
    for (let y = 23; y <= 83; y++)
      for (let x = 12; x <= 77; x++) {
        const j = n * N + 3 * (y * w + x + 88 * k);
        if (raw[j] >= 150 && raw[j] - raw[j + 2] > 11 && raw[j + 1] > 70) skin++;
        if (n) change += Math.abs(raw[j + 1] - raw[j + 1 - N]);
      }
    lo[k] = Math.min(lo[k], skin);
    if (change > 180) turns[k]++;
  }
assert(
  lo.every((n) => n > 180),
  "Missing face in support comparison",
);
assert(
  turns.every((n) => n > 50),
  "Static support comparison",
);
output[movie].minimumFacePixels = lo;
output[movie].changingFrames = turns;
const which = [45, 55, 62, 66, 69, 75, 141, 284, 285, 300, 323, 362, 380, 383, 385, 389, 393, 404];
const select = which.map((n) => "eq(n," + n + ")").join("+");
execFileSync("ffmpeg", [
  "-v",
  "error",
  "-xerror",
  "-y",
  "-i",
  movie,
  "-vf",
  "select='" + select + "',crop=1440:540:0:124,scale=542:204:flags=lanczos,tile=2x9",
  "-frames:v",
  "1",
  "checks/encoded-thinking.png",
]);
const blinks = get("timing");
assert.equal(Object.keys(blinks).length, 8);
output.maxTimingDifference = Math.max(...Object.values(blinks).map((p) => p.onsetDelta));
output.contacts = get("finger-interruptions").length;
output.interruptions = handoffs.audit.length;
writeFileSync("checks/export.json", JSON.stringify(output, null, 2));
console.log(output);
