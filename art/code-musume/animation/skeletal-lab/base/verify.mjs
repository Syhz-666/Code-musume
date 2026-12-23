import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createCharacter, meshWorldVertices, validateProject } from "../build/helpers.mjs";
import { makePlayer } from "./motion-player.mjs";

const data = JSON.parse(readFileSync("checks/character.json")),
  file = JSON.parse(readFileSync("musume-base.bone2d"));
assert.deepEqual(validateProject(file.project), []);
assert.deepEqual(data.skeleton, file.project.skeleton);
assert.deepEqual(data.images, file.images);
const a = createCharacter(data),
  sk = a.skeleton;
const player = makePlayer(a);
const slots = new Map(sk.slots.map((s) => [s.data.name, s]));
const points = (id) => {
  const slot = slots.get(id),
    att = sk.slotAttachment(slot);
  if (!att) return [];
  const v = new Float32Array(att.vertexCount * 2);
  meshWorldVertices(sk, slot, att, slot.deform, v);
  return v;
};
const snap = () => [
  ...sk.bones.flatMap((b) => [b.worldX, b.worldY, b.a, b.b, b.c, b.d]),
  ...sk.slots.flatMap((s) => [...s.color, s.attachmentName, ...s.deform]),
];
const diff = (v, w) => {
  if (v.length !== w.length) return 9999;
  let max = 0;
  for (let i = 0; i < v.length; i++)
    if (v[i] !== w[i]) {
      if (typeof v[i] !== "number" || typeof w[i] !== "number") return 9998;
      max = Math.max(Math.abs(v[i] - w[i]), max);
    }
  return max;
};
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const report = { bones: sk.bones.length, slots: sk.slots.length, clips: {}, frames: 0, tests: [] };
// Find matching shoulder vertices by their source texture coordinates.
const paintedEdge = (id) => {
  const m = data.skeleton.skins[0].attachments[id][id];
  return new Map(
    Array.from({ length: m.hull }, (_, i) => [m.uvs.slice(2 * i, 2 * i + 2).join(","), 2 * i]),
  );
};
const chestEdge = paintedEdge("top");
const shoulderSeams = [".r", ".l"].map((k) =>
  [...paintedEdge("upper" + k)]
    .filter(
      ([p]) =>
        chestEdge.has(p) &&
        Number(p.split(",")[1]) * data.skeleton.skins[0].attachments.top.top.height < 440.01,
    )
    .map(([p, i]) => [i, chestEdge.get(p)]),
);
for (const pairs of shoulderSeams) assert.equal(pairs.length, 22);
const base = snap(),
  feet = ["toe.l", "toe.r"].map(points);
function check(s) {
  const seek = (t) => {
    player.seek(s.id, t);
    return snap();
  };
  const start = seek(0),
    finish = seek(s.total);
  const row = {
    duration: s.total,
    neutral: Math.max(diff(start, base), diff(finish, base)),
    loop: s.exit ? diff(seek(s.enter), seek(s.enter + s.hold)) : 0,
    joint: 0,
    feet: 0,
    wrists: 0,
    shoulders: 0,
    maxHandStep: 0,
  };
  report.clips[s.id] = row;
  const samples = Math.ceil(s.total * 60);
  let h = null;
  player.seek(s.id, 0);
  for (let f = 0; f < samples; f++) {
    if (f) a.update(1 / 60);
    report.frames++;
    const top = points("top");
    const frame = [".r", ".l"].map((k, j) => {
      for (const [parent, child] of [
        ["clavicle", "arm"],
        ["arm", "forearm"],
        ["forearm", "wrist"],
        ["wrist", "palm"],
      ]) {
        const p = a.bone(parent + k),
          q = a.bone(child + k);
        const phi = (p.rotation * Math.PI) / 180;
        row.joint = Math.max(
          row.joint,
          Math.hypot(p.x + p.length * Math.cos(phi) - q.x, p.y + p.length * Math.sin(phi) - q.y),
        );
      }
      const arm = points("upper" + k);
      for (const [u, v] of shoulderSeams[j])
        row.shoulders = Math.max(
          row.shoulders,
          Math.hypot(arm[u] - top[v], arm[u + 1] - top[v + 1]),
        );
      row.feet = Math.max(row.feet, diff(feet[1 - j], points("toe" + k)));
      const fore = points("fore" + k),
        palm = points("hand" + k),
        m = sk.slotAttachment(slots.get("fore" + k));
      const def = data.skeleton.skins[0].attachments["fore" + k]["fore" + k],
        base = def.hull / 2;
      const gap = (i, j) =>
        Math.hypot(fore[(base + i) * 2] - palm[j * 2], fore[(base + i) * 2 + 1] - palm[j * 2 + 1]);
      const reversed = gap(0, 0) > gap(0, 22);
      for (let i = 0; i <= 22; i++)
        row.wrists = Math.max(row.wrists, gap(i, reversed ? 22 - i : i));
      const p = a.bone("palm" + k);
      if (h) row.maxHandStep = Math.max(row.maxHandStep, distance(p, h[j]));
      return p;
    });
    h = frame;
  }
  if (s.exit) {
    player.seek(s.id, s.enter);
    const expected = snap();
    for (let round = 1; round <= 3; round++) {
      player.advance(s.hold);
      assert.equal(player.laps, round);
      assert(diff(snap(), expected) < 1e-4, s.id + " hold");
    }
    player.seek(s.id, s.enter + s.hold);
    assert.equal(player.phase(), "收势");
    player.advance(0.01);
    assert(player.clock > s.enter + s.hold);
    player.advance(s.exit);
    assert.equal(player.state.id, "idle");
    player.seek(s.id, s.enter * 0.5);
    const before = snap();
    player.change("idle");
    assert.equal(diff(snap(), before), 0);
    player.advance(0.02);
    assert(player.clock > s.enter * 0.5, s.id + " must carry forward before lowering");
    player.advance(1.6);
    assert.equal(player.state.id, "idle");
    player.seek(s.id, s.poster);
    const v = snap();
    player.change("idle");
    row.release = diff(v, snap());
    player.advance(1.1);
    assert.equal(player.state.id, "idle");
  } else if (s.once) {
    player.seek(s.id, s.poster);
    player.change("working");
    player.change("thinking");
    player.advance(s.total - s.poster - 0.04);
    assert.equal(player.state.id, s.id);
    player.advance(0.08);
    assert.equal(player.state.id, "thinking");
  }
  console.log(s.id, JSON.stringify(row));
}
assert.deepEqual(
  a.animations,
  data.catalog.map((s) => s.id),
);
for (const s of data.catalog) check(s);
for (const s of data.catalog) {
  for (const t of data.catalog) {
    if (s === t) continue;
    player.seek(s.id, s.poster);
    player.change(t.id);
    player.advance(s.once ? s.total - s.poster + 0.05 : s.exit ? s.exit + 0.06 : 0.18);
    assert.equal(player.state.id, t.id, s.id + " -> " + t.id);
    report.tests.push(s.id + " -> " + t.id);
  }
}
player.reel();
for (const s of data.catalog) {
  assert.equal(player.state.id, s.id);
  player.advance(s.total);
}
assert.equal(player.reelMode, false);
assert.equal(player.state.id, "idle");
player.seek("thinking", 0.71);
player.change("working");
player.advance(0.06);
player.change("notification");
player.change("waiting-permission");
player.advance(0.65);
assert.equal(player.state.id, "waiting-permission");
player.seek("working", 0.75);
const signs = [];
for (let i = 0; i < 220; i++) {
  const r = a.bone("palm.r"),
    l = a.bone("palm.l");
  assert(l.x > r.x && r.x < 0 && l.x > 0, "typing hands crossed");
  if (Math.abs(l.y - r.y) > 3 && Math.sign(l.y - r.y) !== signs.at(-1))
    signs.push(Math.sign(l.y - r.y));
  player.advance(1 / 60);
}
assert(signs.length >= 14, "typing alternation");
for (const [clip, expected] of [
  ["thinking", "chin.r"],
  ["working", "keys.r"],
  ["waiting-permission", "open.l"],
  ["notification", "wave.l"],
  ["error", "heart.r"],
]) {
  player.seek(clip, data.catalog.find((s) => s.id === clip).poster);
  assert.equal(slots.get("hand" + expected.slice(-2)).attachmentName, expected);
}
writeFileSync("checks/validation.json", JSON.stringify(report, null, 2));
for (const [name, row] of Object.entries(report.clips)) {
  assert(row.joint < 0.0001 && row.feet < 0.001, name + " connection");
  assert(row.neutral < 0.001 && row.loop < 0.001, name + " boundary");
  assert(row.wrists < 0.001 && row.shoulders < 0.001, name + " skin seams");
  assert(!row.release || row.release < 0.001, name + " release");
}
console.log(report.frames, "frames", report.tests.length, "directed transitions");
