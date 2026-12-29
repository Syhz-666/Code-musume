// Decode the delivered MP4s as an independent final pass. Contact sheets are
// drawn from the encoded stream, never from cached images of the live page.

import assert from "node:assert/strict";
import { execFileSync as run } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const { catalog } = JSON.parse(readFileSync("checks/character.json"));
const report = {};
const full = process.argv[2] !== "motion";
const cuts = [];
let frames = 0;
for (const [i, s] of catalog.entries()) {
  const count = Math.round(s.total * 60);
  cuts.push((t) => framesAtStart + Math.min(count - 1, Math.round((t * count) / s.total)));
  const framesAtStart = frames;
  frames += count;
  check("videos/" + s.id + ".mp4", 760, 854, count);
}
function check(name, w, h, n) {
  const j = JSON.parse(
    run("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,width,height,nb_frames,duration,r_frame_rate",
      "-of",
      "json",
      name,
    ]),
  );
  assert.equal(j.streams.length, 1);
  const v = j.streams[0];
  report[name] = v;
  assert.equal(v.codec_name, "h264");
  assert.equal(v.width, w);
  assert.equal(v.height, h);
  assert.equal(v.r_frame_rate, "60/1");
  assert.equal(Number(v.nb_frames), n);
  assert(Math.abs(Number(v.duration) - n / 60) < 0.001);
  run("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-i", name, "-f", "null", "-"], {
    stdio: "inherit",
  });
  console.log(name, n, "frames OK");
}
function grid(source, grids) {
  const branches = grids.map((_, i) => "[img" + i + "]").join("");
  const filters = ["[0:v]split=" + grids.length + branches],
    args = [];
  for (const [i, [file, times, cols, w, h, crop]] of grids.entries()) {
    assert.equal(new Set(times).size, times.length);
    assert.equal(times.length % cols, 0);
    times.forEach((n, k) => {
      assert(n >= 0 && n < frames && (k === 0 || times[k - 1] < n));
    });
    const select = times.map((n) => "eq(n\\," + n + ")").join("+");
    filters.push(
      "[img" +
        i +
        "]select=" +
        select +
        "," +
        (crop ? "crop=" + crop + "," : "") +
        "scale=" +
        w +
        ":" +
        h +
        ":flags=lanczos,tile=" +
        cols +
        "x" +
        times.length / cols +
        "[out" +
        i +
        "]",
    );
    args.push("-map", "[out" + i + "]", "-frames:v", "1", file);
  }
  run(
    "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-xerror",
      "-y",
      "-i",
      source,
      "-filter_complex",
      filters.join(";"),
      ...args,
    ],
    { stdio: "inherit" },
  );
}
const posters = catalog.map((s, i) => cuts[i](s.poster));
check("motions.mp4", 760, 854, frames);
grid("motions.mp4", [["checks/video.png", posters, 4, 332, 374]]);
if (full) {
  check("inspection.mp4", 1280, 720, frames);
  const at = (i, list) => list.map(cuts[i]);
  const runup = (i, start, step, n) =>
    Array.from({ length: n }, (_, j) => cuts[i](start + j * step));
  const eyes = ["idle", "thinking", "working", "waiting-permission", "done", "error", "sleeping"];
  const face = [
    ...at(0, [3.3, 3.45, 3.53, 3.9, 4.05, 7.56]),
    ...at(1, [4.64, 4.75, 4.8, 5.2, 5.33, 5.42]),
    ...at(2, [0.49, 0.58, 0.63, 0.69, 0.78, 4.49]),
    ...at(3, [1.94, 2.02, 2.17, 2.37, 2.45, 2.59]),
    ...at(5, [0.58, 0.68, 0.81, 1.35, 1.7, 1.88]),
    ...at(6, [0.35, 0.42, 0.56, 2.5, 5.24, 5.34]),
    ...at(7, [0.18, 0.33, 0.55, 2.3, 4.62, 4.77]),
  ];
  assert.equal(face.length, eyes.length * 6);
  grid("inspection.mp4", [
    ["checks/film.png", posters, 2, 624, 352],
    [
      "review/film-turn.png",
      [
        ...runup(3, 0.14, 0.047, 14),
        ...runup(3, 4.41, 0.032, 14),
        ...runup(4, 0.18, 0.046, 14),
        ...runup(4, 2.03, 0.05, 14),
      ],
      7,
      204,
      134,
      "394:252:442:426",
    ],
    [
      "review/film-chin.png",
      [
        ...runup(1, 0.3, 0.077, 14),
        ...runup(1, 6.26, 0.036, 14),
        ...runup(2, 0.29, 0.042, 14),
        ...runup(2, 1.27, 0.041, 14),
        ...runup(6, 0.33, 0.08, 14),
      ],
      7,
      204,
      134,
      "394:252:442:426",
    ],
    ["review/film-eyes.png", face, 3, 474, 148, "814:254:22:114"],
  ]);
  writeFileSync("checks/media.json", JSON.stringify(report, null, 2));
}
