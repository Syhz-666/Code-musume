import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dir, load, spec, write } from "./common.mjs";

const pixels = load("pixels.json");
const video = [];
const w = 450,
  h = 778;
function compare(a, b) {
  let any = 0,
    changed10 = 0,
    max = 0,
    mae = 0,
    rmse = 0;
  for (let i = 0; i < a.length; i += 3) {
    const r = Math.abs(a[i] - b[i]),
      g = Math.abs(a[i + 1] - b[i + 1]),
      z = Math.abs(a[i + 2] - b[i + 2]);
    const d = Math.max(r, g, z);
    max = Math.max(max, d);
    if (d) any++;
    if (d > 10) changed10++;
    mae += r + g + z;
    rmse += r * r + g * g + z * z;
  }
  return { any, changed10, max, mae: mae / a.length, rmse: Math.sqrt(rmse / a.length) };
}
for (const [i, s] of spec.entries()) {
  const file = dir + "videos/" + s.id + ".mp4";
  const meta = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=nb_frames,width,height,avg_frame_rate",
      "-of",
      "json",
      file,
    ]),
  ).streams[0];
  const n = Number(meta.nb_frames);
  assert.equal(n, Math.round(s.total * 60));
  assert.equal(meta.avg_frame_rate, "60/1");
  assert.equal(meta.width, 760);
  assert.equal(meta.height, 854);
  const pick = [0, 1, n - 2, n - 1],
    k = (s.enter / s.total) * n,
    m = ((s.enter + s.hold) / s.total) * n;
  if (!s.once) pick.push(Math.round(k), Math.min(n - 1, Math.round(m)));
  const take = [...new Set(pick)].sort((a, b) => a - b);
  const selection = take.map((f) => "eq(n," + f + ")").join("+");
  const buf = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-xerror",
      "-i",
      file,
      "-vf",
      "select='" + selection + "',crop=450:778:155:39:exact=1",
      "-fps_mode",
      "passthrough",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 20 * 1024 ** 2 },
  );
  assert.equal(buf.length, take.length * w * h * 3);
  const get = (n) => {
    const j = take.indexOf(n);
    return buf.subarray(j * w * h * 3, (j + 1) * w * h * 3);
  };
  const row = {
    id: s.id,
    n,
    interval: s.total / n,
    rawLast: pixels[i].exportEnd,
    decoded: {
      join: compare(get(0), get(n - 1)),
      opening: compare(get(0), get(1)),
      closing: compare(get(n - 2), get(n - 1)),
    },
    loopSamples: s.once
      ? null
      : { ideal: [k, m], frames: pick.slice(4), diff: compare(get(pick[4]), get(pick[5])) },
  };
  video.push(row);
  console.log(
    s.id,
    n,
    row.rawLast.mini.changed,
    "pixels / decoded",
    row.decoded.join.any,
    row.decoded.join.changed10,
    "MAE",
    ...[row.decoded.join.mae, row.decoded.opening.mae, row.decoded.closing.mae].map((x) =>
      x.toFixed(4),
    ),
  );
}
write("video.json", video);
