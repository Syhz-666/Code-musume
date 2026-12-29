import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createCharacter, meshWorldVertices, validateProject } from "../build/helpers.mjs";
import { checkWrists, inspectWrist, recordWrist } from "./lab/wrist-audit.mjs";
import { makePlayer } from "./motion-player.mjs";
import registry from "./versions.json" with { type: "json" };

const data = JSON.parse(readFileSync("checks/character.json")),
  file = JSON.parse(readFileSync("musume-base.bone2d"));
const rigVersion = registry.labels[registry.current];
assert.match(rigVersion, /^v\d+\.\d+\.\d+$/);
assert.equal(file.rigVersion, rigVersion);
assert.equal(data.rigVersion, rigVersion);
assert.equal(file.project.version, 1, "Bone 2D format version");
assert.equal(data.name, file.project.name);
assert.equal(data.name, data.skeleton.name);
assert(data.name.includes(rigVersion));
assert.deepEqual(validateProject(file.project), []);
assert.deepEqual(data.skeleton, file.project.skeleton);
assert.deepEqual(data.images, file.images);
// Test the embedded material, not the authoring mask. Both edges of each
// opening are painted white, so alpha alone inside a broad erase is not enough.
function checkHair() {
  const rgba = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", "pipe:0", "-pix_fmt", "rgba", "-f", "rawvideo", "-"],
    {
      input: Buffer.from(file.images.front.split(",")[1], "base64"),
    },
  );
  assert.equal(rgba.length, 330 * 752 * 4);
  const alpha = (x, y) => rgba[(330 * y + x) * 4 + 3];
  const gaps = [
    [39, 152],
    [38, 157],
    [37, 162],
    [36, 170],
    [34, 178],
    [32, 187],
    [31, 193],
    [292, 178],
    [290, 223],
    [292, 235],
  ];
  const strands = [
    [31, 170],
    [30, 175],
    [29, 183],
    [29, 190],
    [40, 175],
    [289, 178],
    [286, 228],
    [297, 235],
  ];
  for (const pt of gaps) assert.equal(alpha(...pt), 0, "opaque hair gap at " + pt);
  for (const pt of strands) assert(alpha(...pt) > 200, "erased hair at " + pt);
  return { transparent: gaps.length, solid: strands.length };
}
const a = createCharacter(data),
  sk = a.skeleton;
a.update(0);
const slots = new Map(sk.slots.map((s) => [s.data.name, s]));
const points = (id) => {
  const slot = slots.get(id),
    att = sk.slotAttachment(slot);
  if (!att) return [];
  const v = new Float32Array(att.vertexCount * 2);
  meshWorldVertices(sk, slot, att, slot.deform, v);
  return v;
};
// A vertical head bone alone cannot detect a tilt painted into the face.
// Measure the sockets and the actual deformed mesh in world space (Y up).
const lineAngle = (r, l) => (Math.atan2(r.y - l.y, l.x - r.x) * 180) / Math.PI;
function center(id) {
  const v = points(id);
  assert(v.length > 0, id + " missing");
  let x = 0,
    y = 0;
  for (let i = 0; i < v.length; i += 2) {
    x += v[i];
    y += v[i + 1];
  }
  return { x: (2 * x) / v.length, y: (2 * y) / v.length };
}
function headPose() {
  const r = a.bone("socket.r"),
    l = a.bone("socket.l"),
    h = a.bone("expression");
  const roll = lineAngle(r, l);
  return {
    roll,
    bias: Math.abs(roll - (90 - a.bone("head").rotation)),
    offset: Math.hypot((r.x + l.x) / 2 - h.x, (r.y + l.y) / 2 - h.y),
  };
}
// Resolve both sights in the head's local axes. A screen-space check would
// mistake an intentional head tilt for vertical eye divergence.
function eyePair() {
  const angle = (a.bone("expression").rotation * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const relative = (p, o) => ({
    x: (p.x - o.x) * cos + (p.y - o.y) * sin,
    y: (p.x - o.x) * sin - (p.y - o.y) * cos,
  });
  return [".r", ".l"].map((k) => {
    const iris = a.bone("iris" + k);
    return {
      ...relative(iris, a.bone("socket" + k)),
      light: relative(center("catchlight" + k), iris),
    };
  });
}
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
function neutralHead(label, angle = 0) {
  const p = headPose();
  const pupil = lineAngle(center("pupil.r"), center("pupil.l"));
  const lashes = lineAngle(center("lash.r"), center("lash.l"));
  const m = center("lip-line"),
    h = a.bone("expression"),
    th = (h.rotation * Math.PI) / 180;
  const mouth = (m.x - h.x) * Math.cos(th) + (m.y - h.y) * Math.sin(th);
  assert(
    Math.abs(p.roll - angle) < 1e-5 && p.bias < 1e-5 && p.offset < 1e-5,
    label + " tilted eye line",
  );
  assert(
    Math.abs(pupil - angle) < 0.05 && Math.abs(lashes - angle) < 0.6,
    label + " tilted eye meshes",
  );
  assert(Math.abs(mouth) < 0.5, label + " mouth off center");
  const [r, l] = eyePair();
  // The PNG has different exposed widths and reflected highlights. Test
  // the actual separation, not symmetry of two mirrored eye cutouts.
  const separation = distance(center("pupil.r"), center("pupil.l"));
  assert(separation > 93 && separation < 97, label + " resting pupil span");
  assert(
    r.light.x > 0 && l.light.x < 0 && r.light.y < 0 && l.light.y < 0,
    label + " misplaced highlights",
  );
  return { ...p, pupil, lashes, mouth, separation, inward: r.x - l.x, level: r.y - l.y };
}
const bind = neutralHead("bind pose");
// Independent landmark measurement of the PNG first exposure.
const firstAngle = (-Math.atan2(15.17, 106.57) * 180) / Math.PI;
const player = makePlayer(a);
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
const report = {
  rigVersion,
  bind,
  hairSamples: checkHair(),
  bones: sk.bones.length,
  slots: sk.slots.length,
  clips: {},
  frames: 0,
  tests: [],
};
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
  const start = seek(0);
  neutralHead(s.id + " start", firstAngle);
  const finish = seek(s.total);
  neutralHead(s.id + " end", firstAngle);
  player.seek(s.id, s.poster);
  const poster = headPose();
  const row = {
    duration: s.total,
    posterRoll: poster.roll,
    maxRollBias: 0,
    maxEyeOffset: 0,
    maxIrisGap: 0,
    maxGazeSplit: 0,
    neutral: Math.max(diff(start, base), diff(finish, base)),
    loop: s.exit ? diff(seek(s.enter), seek(s.enter + s.hold)) : 0,
    joint: 0,
    feet: 0,
    wrists: 0,
    wristProfile: {},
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
    const pose = headPose();
    row.maxRollBias = Math.max(row.maxRollBias, pose.bias);
    row.maxEyeOffset = Math.max(row.maxEyeOffset, pose.offset);
    const [r, l] = eyePair();
    row.maxGazeSplit = Math.max(
      row.maxGazeSplit,
      Math.hypot(r.x - l.x - bind.inward, r.y - l.y - bind.level),
    );
    const top = points("top");
    const frame = [".r", ".l"].map((k, j) => {
      row.maxIrisGap = Math.max(row.maxIrisGap, distance(a.bone("iris" + k), center("pupil" + k)));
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
      recordWrist(
        row.wristProfile,
        k,
        inspectWrist(a, k, fore, palm, slots.get("hand" + k).attachmentName),
        f,
      );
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
    // A long-lived real state holds the last pose without looping. The next
    // event leaves it immediately, while an early event waits for the ending.
    player.seek(s.id, s.poster);
    player.advance(s.total, true);
    assert.equal(player.state.id, s.id);
    assert(!player.transitioning);
    const end = snap();
    player.advance(0.5, true);
    assert.equal(diff(end, snap()), 0);
    player.change("idle");
    assert(player.transitioning);
    player.advance(0.04, true);
    assert.equal(player.state.id, "idle");
    player.seek(s.id, s.poster);
    player.change("working");
    player.change("thinking");
    player.advance(s.total - s.poster - 0.04);
    assert.equal(player.state.id, s.id);
    player.advance(0.08);
    assert.equal(player.state.id, "thinking");
  }
  console.log(s.id, JSON.stringify({ ...row, wristProfile: undefined }));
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
  assert(row.maxRollBias < 1e-5 && row.maxEyeOffset < 1e-5, name + " head registration");
  assert(row.maxIrisGap < 0.0001, name + " iris pivot drift");
  assert(row.maxGazeSplit < 0.02, name + " eyes diverged");
  assert(row.joint < 0.0001 && row.feet < 0.001, name + " connection");
  assert(row.neutral < 0.001 && row.loop < 0.001, name + " boundary");
  checkWrists(name, row.wristProfile);
  assert(row.wrists < 0.001 && row.shoulders < 0.001, name + " skin seams");
  assert(!row.release || row.release < 0.001, name + " release");
}
console.log(report.frames, "frames", report.tests.length, "directed transitions");
