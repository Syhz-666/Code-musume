import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const fps = 60;
export const save = (path, data) => writeFileSync(path, Buffer.from(data, "base64"));
function ffmpeg(...args) {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args], {
    windowsHide: true,
    stdio: "inherit",
  });
}

export function reviewTakes(specs, motions, cuts) {
  return [
    ...motions.map((i) => ({
      i,
      id: specs[i].id,
      count: Math.ceil(specs[i].total * fps - 1e-7) + 1,
    })),
    ...cuts.map(([id, i, changes, tail]) => ({
      i,
      id,
      changes,
      count: changes.at(-1)[0] + Math.round(tail * fps) + 1,
    })),
    ...motions
      .filter((i) => !specs[i].once)
      .map((i) => ({
        i,
        id: specs[i].id + "-loop",
        loops: 3,
        count: Math.ceil(3 * specs[i].hold * fps - 1e-7),
      })),
  ];
}

export async function recordPairs(page, out, takes, single) {
  // Keep the lossless pairs available for the artist. All movies are
  // derived from the same numbered frames, without motion interpolation.
  for (const take of takes) {
    const { id, count } = take;
    if (single && id !== single) continue;
    console.log("Drawing", id, count);
    const frames = join(out, "frames", id);
    mkdirSync(frames, { recursive: true });
    for (let start = 0; start < count; start += 6) {
      const images = await page.evaluate(
        ([take, start, n]) =>
          Array.from({ length: n }, (_, k) => window.renderPair(take, start + k)),
        [take, start, Math.min(count - start, 6)],
      );
      for (const [k, data] of images.entries())
        save(join(frames, String(start + k).padStart(4, "0") + ".png"), data);
    }
    ffmpeg(
      "-framerate",
      String(fps),
      "-i",
      join(frames, "%04d.png"),
      "-frames:v",
      String(count),
      "-an",
      "-c:v",
      "libx264",
      "-crf",
      "13",
      "-preset",
      "veryfast",
      "-threads",
      "4",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      join(out, id + ".mp4"),
    );
  }
}

export function assemble(out, name, subset) {
  const list = join(out, name + ".txt");
  // MP4 container durations are rounded to milliseconds. Use the
  // exact frame count at each join so the 60 Hz clock stays uniform.
  const entries = subset.map(
    ({ id, count }) => "file '" + id + ".mp4'\nduration " + (count / fps).toFixed(6) + "\n",
  );
  writeFileSync(list, entries.join(""));
  const movie = join(out, name + ".mp4");
  ffmpeg("-f", "concat", "-i", list, "-c:v", "copy", "-movflags", "+faststart", movie);
  if (name === "compare")
    ffmpeg(
      "-i",
      movie,
      "-c:v",
      "copy",
      "-bsf:v",
      "setts=pts=2*PTS:dts=2*DTS:duration=2*DURATION,h264_metadata=tick_rate=" + fps,
      "-movflags",
      "+faststart",
      join(out, "compare-half.mp4"),
    );
}
