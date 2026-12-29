// Compare the final, interpolated world pose against the shipped player.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { makePlayer } from "../base/motion-player.mjs";
import { createCharacter, meshWorldVertices } from "../build/helpers.mjs";
import { example, out } from "./build.mjs";
import { dress } from "./garment.mjs";

const { rig } = example();
assert.equal(rig.catalog.length, 8);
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
assert.deepEqual(rig.catalog, source.catalog, "All eight original takes must keep their timing");
const model = dress(createCharacter(rig)),
  control = createCharacter(source);
const costume = model.skeleton.slots.filter((v) => v.data.id.startsWith("pj."));
assert.ok(costume.length > 0);
const slots = new Map(model.skeleton.slots.map((v) => [v.data.id, v]));
const neckSlot = slots.get("neck");
const neckMesh = model.skeleton.slotAttachment(neckSlot);
const neckVertices = new Float32Array(2 * neckMesh.vertexCount);
const neckEdge = [406, 653].map((x) =>
  neckMesh.uvs.findIndex(
    (u, i) =>
      i % 2 === 0 &&
      Math.round(u * neckMesh.width) === x &&
      Math.round(neckMesh.uvs[i + 1] * neckMesh.height) === 275,
  ),
);
assert.ok(neckEdge.every((i) => i >= 0));
// The whole torso survives a wardrobe change, with all its original bone
// influences. Neither side of the neck joint may sample the old outfit.
const torso = Buffer.from(rig.images.torso.split(",")[1], "base64");
assert.deepEqual([torso.readUInt32BE(16), torso.readUInt32BE(20), torso[25]], [1061, 1482, 6]);
for (const id of ["neck", "top"]) {
  const mesh = rig.skeleton.skins[0].attachments[id][id];
  const base = source.skeleton.skins[0].attachments[id][id];
  assert.equal(mesh.path, "torso");
  assert.deepEqual(mesh.weights, base.weights);
  assert.deepEqual(mesh.triangles, base.triangles);
  assert.equal(mesh.uvs.length, base.uvs.length);
  assert.ok(mesh.uvs.every((v) => v >= 0 && v <= 1));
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
  for (const slot of model.skeleton.drawOrder) {
    if (slot.attachmentName && model.skeleton.slotAttachment(slot)?.path === "body")
      assert.match(slot.data.id, /^(instep|toe)\.[rl]$/, "Only the feet use the old body atlas");
  }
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
  meshWorldVertices(model.skeleton, neckSlot, neckMesh, neckSlot.deform, neckVertices);
  for (const side of [".r", ".l"]) {
    let transmission = 1;
    const order = model.skeleton.drawOrder;
    const panel = slots.get("pj.blouse" + side);
    const back = slots.get(panel.data.id + ".back");
    assert.ok(
      order.indexOf(back) >= 0 && order.indexOf(back) < order.indexOf(neckSlot),
      "Back collar crosses the neck",
    );
    assert.equal(back.deform, panel.deform, "Collar layers separated");
    const front = model.skeleton.slotAttachment(panel).triangles;
    const join = 2 * front[0];
    const anchor = neckEdge[side === ".r" ? 0 : 1];
    const root = model.skeleton.bones[0];
    assert.ok(
      Math.hypot(
        panel.deform[join] + root.worldX - neckVertices[anchor],
        panel.deform[join + 1] + root.worldY - neckVertices[anchor + 1],
      ) < 1,
      "Lapel slipped off the neck contour",
    );
    const shade = slots.get("pj.shade" + side);
    assert.ok(
      order.indexOf(slots.get("top")) < order.indexOf(shade) &&
        order.indexOf(shade) < order.indexOf(panel),
      "Lapel shadow must be between torso and blouse",
    );
    // The front starts partway down the shared collar grid.
    const shadeStride = 2 * model.skeleton.slotAttachment(shade).triangles[5];
    const panelStride = 2 * (front[5] - front[0]);
    assert.ok(shadeStride > 0 && panelStride > 0);
    for (let i = 0, p = 0; i < shade.deform.length; i += shadeStride, p += panelStride) {
      assert.equal(shade.deform[i], panel.deform[p], "Shadow drifted away from collar");
      assert.equal(shade.deform[i + 1], panel.deform[p + 1], "Shadow shifted vertically");
    }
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
    if (!slot.data.id.match(/\.cap|\.rim|\.inside|\.back/)) {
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
// Both strokes of the outward wave use the creased sleeve, with the
// inside of the fold facing the elbow. The waiting palm shows only the
// foreshortened cuff at its hold, never a straight stripe over the lining.
for (const t of [0.84, 1.62]) {
  sample("notification", t);
  const bent = slots.get("pj.sleeve.l2");
  const flat = slots.get("pj.sleeve.l0");
  assert.ok(bent.color[3] > 0.95 && flat.color[3] === 0);
  const stride =
    model.skeleton.slotAttachment(bent).triangles[5] -
    model.skeleton.slotAttachment(bent).triangles[0];
  const elbow = 2 * stride * 48;
  for (const axis of [0, 1])
    assert.equal(bent.deform[elbow + axis], flat.deform[elbow + 2 * (stride - 1) + axis]);
}
sample("waiting-permission", 1.86);
assert.equal(slots.get("pj.sleeve.l3").color[3], 1);
assert.equal(slots.get("pj.sleeve.l2").color[3], 0);
sample("idle", 0);
// At rest the V and first button must keep their painted vertical spacing.
// Use the UV rows bracketing the button too, so a local lift cannot hide
// beneath the first visible button or change the pocket height.
for (const side of [".r", ".l"]) {
  const panel = slots.get("pj.blouse" + side);
  const { uvs, height } = model.skeleton.slotAttachment(panel);
  for (const row of [252, 280, 310]) {
    const index = uvs.findIndex((v, i) => i % 2 === 1 && Math.abs(v * height - row) < 0.01);
    assert.ok(index > 0);
    const expected = 294 + (row - 104) * 0.431;
    assert.ok(
      Math.abs(729 - panel.deform[index] - expected) < 0.01,
      "Raised pajama front at row " + row,
    );
  }
}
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
  if (spec.once) {
    // The wave and smile play to completion and naturally return to idle.
    // Check them at playback speed too, without inventing a hold interval.
    result.clips[id] = { count, endGap, peak, at, once: true };
    assert.ok(endGap < 0.01, id + " did not end in neutral");
    sample(id, 0);
    for (const p of [a, b]) p.advance(total);
    checkPose();
    assert.equal(a.state.id, "idle");
    assert.equal(a.laps, 0);
    assert.ok(distance(snapshot(), start) < 0.01);
    continue;
  }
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
  ["waiting-permission", 0.46, "working"],
  ["waiting-permission", 2.28, "error"],
  ["working", 2.1, "waiting-permission"],
  ["error", 0.84, "sleeping"],
  ["error", 2.4, "done"],
  ["sleeping", 0.46, "notification"],
  ["sleeping", 2.42, "thinking"],
  ["notification", 0.5, "working"],
  ["done", 0.56, "sleeping"],
]) {
  let last = sample(from, t);
  const clip = a.state;
  if (clip.once) {
    for (const p of [a, b]) p.change("error");
  }
  a.change(to);
  b.change(to);
  assert.equal(distance(last, snapshot()), 0);
  let peak = 0;
  for (let i = 0; i < Math.ceil((clip.total - t + 1) * 60); i++) {
    a.advance(1 / 60);
    b.advance(1 / 60);
    checkPose();
    if (clip.once && t + (i + 1) / 60 < clip.total - 1e-6) {
      assert.equal(a.state.id, from, "One-shot interrupted");
      assert.ok(Math.abs(a.clock - t - (i + 1) / 60) < 1e-5);
      assert.equal(a.target.id, to);
    }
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
