// Check every exposure of the labeled reel against the original V14 take.
// Input motion timings and all hand drawings must survive the change.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const json = (p) => JSON.parse(readFileSync(p));
const prior = json("../base-v14/checks/character.json");
const now = json("checks/character.json");
assert.deepEqual(now.images, prior.images, "texture library changed");
const record = { frames: 0, clips: {} };
const w = 112,
  h = 202,
  stride = w * h * 3;
function pixels(file) {
  return execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-xerror",
      "-i",
      file,
      "-vf",
      "crop=420:778:170:40,scale=112:202:flags=area",
      "-pix_fmt",
      "rgb24",
      "-fps_mode",
      "passthrough",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 48 * 1024 ** 2 },
  );
}
for (const [i, s] of now.catalog.entries()) {
  const old = prior.catalog[i],
    { releaseMap, ...metadata } = s;
  assert.deepEqual(metadata, old);
  if (s.enter) assert(releaseMap.length >= 3);
  const a = prior.skeleton.animations[i],
    b = now.skeleton.animations[i];
  for (const k of ["hand.l", "hand.r"])
    assert.deepEqual(a.slots[k], b.slots[k], s.id + " changed hand attachment timeline");
  const same = isDeepStrictEqual(a, b);
  if (!["working", "error", "sleeping"].includes(s.id)) assert(same, "unexpected edit to " + s.id);
  const count = Math.round(s.total * 60);
  const from = pixels("../base-v14/videos/" + s.id + ".mp4"),
    to = pixels("review/reel/" + s.id + ".mp4");
  assert.equal(from.length, count * stride);
  assert.equal(to.length, count * stride);
  const stats = {
    count,
    unchangedAnimation: same,
    peakDifference: 0,
    peakStep: 0,
    minArea: Infinity,
    errors: [],
  };
  for (let f = 0; f < count; f++) {
    let diff = 0,
      area = 0,
      step = 0;
    for (let j = f * stride; j < (f + 1) * stride; j += 3) {
      if (to[j] < 205 || to[j + 1] < 205 || to[j + 2] < 205) area++;
      for (let c = j; c < j + 3; c++) {
        diff += Math.abs(from[c] - to[c]);
        if (f) step += Math.abs(to[c] - to[c - stride]);
      }
    }
    stats.minArea = Math.min(stats.minArea, area);
    if (diff / stride > stats.peakDifference) {
      stats.peakDifference = diff / stride;
      stats.maxDiffAt = f;
    }
    if (step / stride > stats.peakStep) {
      stats.peakStep = step / stride;
      stats.fastest = f;
    }
    stats.errors.push(+(diff / stride).toFixed(5));
  }
  assert(stats.minArea > 1000, s.id + " blank frame");
  record.frames += count;
  record.clips[s.id] = stats;
  console.log(
    s.id,
    count,
    "authored track unchanged",
    same,
    "peak mean color difference",
    stats.peakDifference.toFixed(3),
    "at",
    stats.maxDiffAt,
  );
}
assert.equal(record.frames, 2536);
writeFileSync("checks/compare-frames.json", JSON.stringify(record, null, 2));
