// Independent, clean review clips. Reserve the nearest frame for each
// authored boundary. Never append a duplicate at playback or drop frames.
const { spawn, execFileSync } = require("node:child_process");
const { mkdirSync, writeFileSync } = require("node:fs");
const { once } = require("node:events");
const assert = require("node:assert/strict");

function timeline(s) {
  const last = Math.round(s.total * 60) - 1;
  const stamps = s.enter ? [0, s.enter, s.enter + s.hold, s.total] : [0, s.total];
  const stops = stamps.map((t) => Math.round((t / s.total) * last));
  const times = [0];
  for (let i = 1; i < stamps.length; i++) {
    const count = stops[i] - stops[i - 1];
    for (let f = 1; f < count; f++)
      times.push(stamps[i - 1] + ((stamps[i] - stamps[i - 1]) * f) / count);
    times.push(stamps[i]);
  }
  assert.equal(times.length, last + 1);
  return { times, stops };
}

module.exports = async (page) => {
  const catalog = await page.evaluate(() => {
    const { sample, el, data } = rig,
      canvas = document.createElement("canvas");
    canvas.width = 760;
    canvas.height = 854;
    const g = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    window.cleanFrame = ([index, t]) => {
      sample(data.catalog[index], t);
      g.fillStyle = "#eef3fa";
      g.fillRect(0, 0, 760, 854);
      g.drawImage(el, 60, 34, 640, 800);
      return canvas.toDataURL().split(",")[1];
    };
    return data.catalog;
  });
  mkdirSync("videos", { recursive: true });
  const result = {};
  let neutral;
  for (const [index, s] of catalog.entries()) {
    const { times, stops } = timeline(s);
    const file = "videos/" + s.id + ".mp4";
    const at = stops.map((f) => "eq(n," + f + ")").join("+");
    // Each endpoint has independent, fixed-quantizer intra coding. This
    // prevents predictive compression from giving identical poses a shimmer.
    const ff = spawn(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-framerate",
        "60",
        "-vcodec",
        "png",
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-qp",
        "12",
        "-preset",
        "veryfast",
        "-threads",
        "4",
        "-force_key_frames",
        "expr:" + at,
        "-forced-idr",
        "1",
        "-movflags",
        "+faststart",
        file,
      ],
      { stdio: ["pipe", "inherit", "inherit"] },
    );
    const done = once(ff, "close");
    try {
      for (const t of times) {
        const png = Buffer.from(
          await page.evaluate((args) => cleanFrame(args), [index, t]),
          "base64",
        );
        if (!ff.stdin.write(png)) await once(ff.stdin, "drain");
      }
    } finally {
      ff.stdin.end();
    }
    assert.equal((await done)[0], 0);
    const n = 760 * 854 * 3;
    const buf = execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-xerror",
        "-i",
        file,
        "-vf",
        "select='" + at + "'",
        "-fps_mode",
        "passthrough",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
      ],
      { maxBuffer: 10e6 },
    );
    assert.equal(buf.length, n * stops.length);
    const frames = stops.map((_, j) => buf.subarray(n * j, n * (j + 1)));
    neutral ??= frames[0];
    assert(
      frames[0].equals(neutral) && frames.at(-1).equals(neutral),
      s.id + " video endpoint mismatch",
    );
    if (s.enter) assert(frames[1].equals(frames[2]), s.id + " video hold mismatch");
    result[s.id] = {
      count: times.length,
      stops,
      seconds: stops.map((f) => times[f]),
      changedPixels: 0,
    };
    console.log(s.id, times.length, stops.join("/"), "decoded endpoints identical");
  }
  writeFileSync("checks/video-endpoints.json", JSON.stringify(result, null, 2));
};
module.exports.timeline = timeline;
