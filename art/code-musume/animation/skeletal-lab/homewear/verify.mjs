// Compare the final, interpolated world pose against the shipped player.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { makePlayer } from "../base/motion-player.mjs";
import { createCharacter } from "../build/helpers.mjs";
import { example, out } from "./build.mjs";
import { dress } from "./garment.mjs";

const { rig } = example();
// The cloth UVs use pixel coordinates in this RGBA atlas. Catch a resized
// export or a flattened background before inspecting a new recording.
const atlas = Buffer.from(rig.images["pink-pajamas"].split(",")[1], "base64");
assert.equal(atlas.toString("hex", 0, 8), "89504e470d0a1a0a");
assert.deepEqual([atlas.readUInt32BE(16), atlas.readUInt32BE(20), atlas[25]], [1254, 1254, 6]);
assert.ok(readFileSync(new URL("art/prompt.txt", import.meta.url), "utf8").trim());
const source = JSON.parse(
  gunzipSync(
    readFileSync(new URL("../../../../../apps/pet/assets/builtin/base.rig", import.meta.url)),
  ),
);
const model = dress(createCharacter(rig)),
  control = createCharacter(source);
const costume = model.skeleton.slots.filter((v) => v.data.id.startsWith("pj."));
assert.ok(costume.length > 0);
const slots = new Map(model.skeleton.slots.map((v) => [v.data.id, v]));
// Only the central skin swatch is safe to show inside the open lapels.
// The straps sit to either side and the base fabric starts below it.
const inset = model.skeleton.slotAttachment(slots.get("top"));
assert.ok(inset.triangles.length);
for (const vertex of new Set(inset.triangles)) {
  const x = inset.uvs[vertex * 2] * inset.width;
  const y = inset.uvs[vertex * 2 + 1] * inset.height;
  assert.ok(x >= 380 && x <= 517 && y >= 313.99 && y <= 392.01, "Exposed base garment");
}
const stable = control.skeleton.slots.filter(
  (v) => !/^(shorts|thigh|shin|upper|fore)\b/.test(v.data.id),
);
assert.deepEqual(rig.skeleton.animations, source.skeleton.animations);
assert.deepEqual(rig.skeleton.bones, source.skeleton.bones);
const result = {
  version: rig.rigVersion,
  bones: rig.skeleton.bones.length,
  samples: 0,
  clips: {},
  interruptions: [],
};
function checkPose() {
  for (const [i, b] of model.skeleton.bones.entries()) {
    const other = control.skeleton.bones[i];
    for (const k of ["worldX", "worldY", "a", "b", "c", "d"])
      assert.equal(b[k], other[k], b.data.id);
  }
  for (const v of stable) {
    const match = slots.get(v.data.id);
    assert.equal(match.attachmentName, v.attachmentName);
    assert.deepEqual(match.color, v.color);
  }
  for (const v of costume) {
    assert.equal(v.deform.length, model.skeleton.slotAttachment(v).deformLength);
    assert.ok(v.color[3] >= 0 && v.color[3] <= 1);
  }
  for (const side of [".r", ".l"]) {
    let transmission = 1;
    const order = model.skeleton.drawOrder;
    const lock = order.indexOf(slots.get("temple" + side));
    for (let i = 0; i < 4; i++) {
      const id = "pj.sleeve" + side + i;
      const sleeve = slots.get(id);
      for (const part of [sleeve, slots.get(id + ".cap"), slots.get(id + ".rim")]) {
        const layer = order.indexOf(part);
        assert.ok(layer >= 0 && layer < lock, "Face-framing hair split by " + part.data.id);
      }
      assert.equal(slots.get(id + ".rim").deform, sleeve.deform);
      assert.equal(slots.get(id + ".cap").deform, sleeve.deform);
      transmission *= 1 - sleeve.color[3];
    }
    assert.ok(transmission < 0.08, "Sleeve lost coverage in a pose transition");
  }
  result.samples++;
}
function snapshot() {
  const values = [];
  for (const slot of costume) {
    if (!slot.data.id.match(/\.cap|\.rim|\.inside/)) {
      values.push(slot.color[3]);
      if (!slot.data.id.match(/sleeve\.[rl][123]/)) values.push(...slot.deform);
    }
  }
  return Float32Array.from(values);
}
function distance(a, b) {
  let peak = 0;
  for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i] - b[i]));
  return peak;
}
const a = makePlayer(model),
  b = makePlayer(control);
function sample(id, t) {
  a.seek(id, t);
  b.seek(id, t);
  checkPose();
  return snapshot();
}
const start = sample("idle", 0);
for (const spec of rig.catalog) {
  const { id, total, enter, hold } = spec;
  const first = sample(id, 0);
  const count = Math.round(total * 60);
  let peak = 0,
    previous = first,
    at = 0;
  for (let n = 1; n <= count; n++) {
    const current = sample(id, (total * n) / count);
    const d = distance(previous, current);
    assert.ok(Number.isFinite(d));
    if (d > peak) {
      peak = d;
      at = n;
    }
    previous = current;
  }
  const endGap = Math.max(distance(first, start), distance(previous, start));
  const held = sample(id, enter);
  const loopGap = distance(held, sample(id, enter + hold));
  result.clips[id] = { count, endGap, loopGap, peak, at };
  assert.ok(endGap < 0.01 && loopGap < 0.01, JSON.stringify(result.clips[id]));
  a.seek(id, 0);
  b.seek(id, 0);
  for (let i = 0; i < 3; i++) {
    for (const p of [a, b]) p.advance(hold + (i === 0 ? enter : 0));
    checkPose();
    assert.ok(distance(snapshot(), held) < 0.01);
    assert.equal(a.state.id, id);
    assert.ok(Math.abs(a.clock - enter) < 1e-5);
    assert.equal(a.laps, i + 1);
  }
}
for (const [from, t, to] of [
  ["thinking", 0.94, "working"],
  ["thinking", 1.08, "idle"],
  ["thinking", 3, "working"],
  ["working", 0.57, "thinking"],
  ["working", 1.8, "idle"],
  ["idle", 2.4, "thinking"],
]) {
  let last = sample(from, t);
  a.change(to);
  b.change(to);
  assert.equal(distance(last, snapshot()), 0);
  let peak = 0;
  for (let i = 0; i < 100; i++) {
    a.advance(1 / 60);
    b.advance(1 / 60);
    checkPose();
    const next = snapshot();
    peak = Math.max(peak, distance(last, next));
    last = next;
    if (a.state.id === to && !a.transitioning) break;
  }
  assert.equal(a.state.id, to);
  assert.ok(!a.transitioning);
  assert.ok(Number.isFinite(peak));
  result.interruptions.push({ from, t, to, peak });
}
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "geometry.json"), JSON.stringify(result, null, 2));
console.log(result);
