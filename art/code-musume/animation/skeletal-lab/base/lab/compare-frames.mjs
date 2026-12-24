// Check every exposure of the labeled reel against the V18 take.
// Input motion timings and all hand drawings must survive the change.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const json = (p) => JSON.parse(readFileSync(p));
const prior = json("../base-v18/checks/character.json");
const now = json("checks/character.json");
const changed = (x, y) =>
  [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(
    (k) => !isDeepStrictEqual(x[k], y[k]),
  );
for (const path of changed(prior.images, now.images))
  assert(
    [
      "front",
      "visage",
      "iris-field",
      "corner-ink",
      "lash-ink",
      "iris-glaze",
      "throat-tone",
    ].includes(path),
    "unexpected texture change: " + path,
  );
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
  assert.deepEqual(s, prior.catalog[i], s.id + " timing or release map changed");
  const a = prior.skeleton.animations[i],
    b = now.skeleton.animations[i];
  // Preserve the gaze/eyelid cues, including the low point of the
  // half-blink, even when the new iris motion adds intermediate drawings.
  for (const side of [".r", ".l"])
    for (const part of ["iris", "lid"]) {
      const id = part + side,
        times = new Set(b.bones[id].translate.map((p) => p.time));
      for (const { time } of a.bones[id].translate) {
        assert(times.has(time), s.id + " missing " + id + " cue at " + time);
      }
    }
  const bones = changed(a.bones, b.bones),
    slots = changed(a.slots, b.slots),
    skin = changed(a.deform.base, b.deform.base);
  // Only the face and the skin under the jaw can change. The actual neck
  // bone, tilt, hair, mouth opening schedule, limbs and hand tracks must
  // still agree exactly, including every authored key and release path.
  const smile = s.id === "done";
  const eyes = s.id === "thinking" || smile;
  for (const k of bones)
    assert(
      (eyes && /^(arc-(out|crest|in)|lid|lower|lash-depth|wing|glint|iris)\.[lr]$/.test(k)) ||
        (s.id === "thinking" && /^pigment\.[lr]$/.test(k)) ||
        (smile &&
          [
            "bridge",
            "jawline",
            "malar.r",
            "malar.l",
            "throat",
            "smile",
            "corners",
            "brow.r",
            "brow.l",
          ].includes(k)),
      s.id + " changed " + k,
    );
  for (const k of slots)
    assert(
      /^reflection\.[lr]$/.test(k) ||
        (eyes && /^(canthus|fan|flick|crease|crease-glow|cheek)\.[lr]$/.test(k)),
      s.id + " changed slot " + k,
    );
  assert.deepEqual(a.deform, b.deform, s.id + " changed deform track");
  for (const k of changed(a, b)) assert(["bones", "slots"].includes(k), s.id + " changed " + k);
  const count = Math.round(s.total * 60);
  const from = pixels("../base-v18/review/reel/" + s.id + ".mp4"),
    to = pixels("review/reel/" + s.id + ".mp4");
  assert.equal(from.length, count * stride);
  assert.equal(to.length, count * stride);
  const stats = {
    count,
    bones,
    slots,
    skin,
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
    "timing, eye cues and hand drawings preserved",
    "peak mean color difference",
    stats.peakDifference.toFixed(3),
    "at",
    stats.maxDiffAt,
  );
}
assert.equal(record.frames, 2536);
writeFileSync("checks/compare-frames.json", JSON.stringify(record, null, 2));
