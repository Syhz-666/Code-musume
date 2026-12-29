// Check every exposure of the labeled reel against the V19 take.
// Input motion timings and all hand drawings must survive the change.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { createCharacter } from "../../build/helpers.mjs";

const json = (p) => JSON.parse(readFileSync(p));
const prior = json("../base-v19/checks/character.json");
const now = json("checks/character.json");
const changed = (x, y) =>
  [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(
    (k) => !isDeepStrictEqual(x[k], y[k]),
  );
assert.deepEqual(changed(prior.images, now.images), [], "texture change");
assert.deepEqual(
  prior.skeleton.bones,
  now.skeleton.bones.filter((b) => !b.name.startsWith("carpus.")),
);
assert.deepEqual(prior.skeleton.slots, now.skeleton.slots);
for (const name of changed(prior.skeleton.skins[0].attachments, now.skeleton.skins[0].attachments))
  assert(/^(hand|fore)\.[rl](-|$)/.test(name), "unexpected mesh change: " + name);
// Sample twice per exported frame, also checking the motion between
// exposures. A local finger track alone cannot detect a moved hand.
const [oldActor, newActor] = [prior, now].map(createCharacter);
const delta = (a, b) => ((a - b + 540) % 360) - 180;
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
function sample(actor, k) {
  const f = actor.bone("forearm" + k),
    p = actor.bone("palm" + k);
  const tips = ["little", "ring", "middle", "index", "thumb"].map((d) => {
    const b = actor.bone(d + "3" + k),
      r = (b.rotation * Math.PI) / 180;
    return { x: b.x + b.length * Math.cos(r), y: b.y + b.length * Math.sin(r) };
  });
  return { elbow: f, wrist: actor.bone("wrist" + k), bend: delta(p.rotation, f.rotation), tips };
}
function checkMotion(spec) {
  const both = [oldActor, newActor],
    out = {};
  for (const a of both) a.play(spec.id, { loop: false, mix: 0 });
  for (let j = 0; j < Math.ceil(spec.total * 120); j++) {
    for (const a of both) a.update(j ? 1 / 120 : 0);
    for (const k of [".l", ".r"]) {
      const [a, b] = both.map((actor) => sample(actor, k));
      out[k] ??= {
        oldBend: 0,
        bend: 0,
        oldStep: 0,
        step: 0,
        elbow: 0,
        wrist: 0,
        tips: 0,
        contact: 0,
      };
      const w = out[k];
      w.oldBend = Math.max(w.oldBend, Math.abs(a.bend));
      w.bend = Math.max(w.bend, Math.abs(b.bend));
      if (j) {
        w.oldStep = Math.max(w.oldStep, Math.abs(a.bend - w.prevA));
        w.step = Math.max(w.step, Math.abs(b.bend - w.prevB));
      }
      w.prevA = a.bend;
      w.prevB = b.bend;
      w.elbow = Math.max(w.elbow, distance(a.elbow, b.elbow));
      w.wrist = Math.max(w.wrist, distance(a.wrist, b.wrist));
      const drift = b.tips.map((p, i) => distance(p, a.tips[i]));
      w.tips = Math.max(w.tips, ...drift);
      if (spec.id === "thinking" && k === ".r" && j / 120 >= 1.134 && j / 120 <= 6.355)
        w.contact = Math.max(w.contact, ...drift.slice(-2));
    }
  }
  for (const [side, w] of Object.entries(out)) {
    delete w.prevA;
    delete w.prevB;
    const label = spec.id + side;
    if (w.oldBend < 10) assert(w.tips < 1e-6 && w.elbow < 1e-6, label + " passive arm moved");
    else assert(w.bend < 0.84 * w.oldBend, label + " bend not reduced");
    assert(w.step <= w.oldStep + 0.05, label + " faster wrist reversal");
    assert(w.wrist < 4 && w.tips < 3.5 && w.elbow < 8, label + " hand pose lost");
    assert(w.contact < 0.1, label + " jaw contact moved");
  }
  return out;
}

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
  // Allow the two new bisectors, the arm solve and its elbow surfaces.
  // This includes the shoulder cover but never the clavicle, hand pose,
  // digits, neck, face, expression, gaze, hair, spine or leg animation.
  const bones = changed(a.bones, b.bones),
    slots = changed(a.slots, b.slots),
    skin = changed(a.deform.base, b.deform.base);
  for (const k of bones) {
    assert(
      /^(arm|forearm|elbowRim|wrist|bend|inside|upperDepth|depth|fold|deltoid|carpus)\.[lr]$/.test(
        k,
      ),
      s.id + " changed " + k,
    );
    if (/^(arm|forearm|wrist)\./.test(k)) {
      const cues = (track) => track.bones[k].rotate.map((p) => p.time);
      assert.deepEqual(cues(a), cues(b), s.id + " lost arm keys");
    }
  }
  for (const k of slots)
    assert(/^(upper|fore)\.[lr]-(bend|unfold|wave)$/.test(k), s.id + " changed slot " + k);
  for (const k of skin) assert(/^(upper|fore)\.[lr]$/.test(k), s.id + " changed skin " + k);
  for (const k of changed(a, b))
    assert(["bones", "slots", "deform"].includes(k), s.id + " changed " + k);
  const motion = checkMotion(s);
  const count = Math.round(s.total * 60);
  const from = pixels("../base-v19/review/reel/" + s.id + ".mp4"),
    to = pixels("review/reel/" + s.id + ".mp4");
  assert.equal(from.length, count * stride);
  assert.equal(to.length, count * stride);
  const stats = {
    count,
    motion,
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
