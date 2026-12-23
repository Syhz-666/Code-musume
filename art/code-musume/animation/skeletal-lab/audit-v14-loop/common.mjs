import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { makePlayer } from "../base-v14/motion-player.mjs";
import { createCharacter, meshWorldVertices, validateProject } from "../build/helpers.mjs";
export const dir = "../base-v14/",
  load = (name) => JSON.parse(readFileSync(name));
export const data = load(dir + "checks/character.json"),
  spec = data.catalog;
export const write = (name, v) =>
  writeFileSync(
    name,
    JSON.stringify(
      v,
      (k, x) => (typeof x === "number" && Number.isFinite(x) ? Number(x.toPrecision(9)) : x),
      2,
    ),
  );
export const eps = 1e-8,
  screen = 0.195;
export const newActor = () => {
  const actor = createCharacter(data);
  return { actor, player: makePlayer(actor) };
};
export const { actor, player } = newActor();
export const sample = (s, t) => {
  player.seek(s.id, t);
  return pose();
};
export function integrity() {
  const file = load(dir + "musume-base.bone2d");
  assert.deepEqual(validateProject(file.project), []);
  assert.deepEqual(file.project.skeleton, data.skeleton);
  assert.deepEqual(file.images, data.images);
  const html = readFileSync(dir + "preview.html", "utf8");
  assert(
    html.includes(
      readFileSync(dir + "checks/character.json", "utf8").replace(/<\/script/gi, "<\\/script"),
    ),
  );
  assert(
    html.includes(
      readFileSync(dir + "motion-player.mjs", "utf8")
        .replace("export function makePlayer", "function makePlayer")
        .replace(/<\/script/gi, "<\\/script"),
    ),
  );
}
const flat = (bone, x = 0, y = 0) => [
  bone.worldX + x * bone.a + y * bone.b,
  bone.worldY + x * bone.c + y * bone.d,
];
const bones = Object.fromEntries(actor.skeleton.bones.map((b) => [b.data.name, b]));
const slots = Object.fromEntries(actor.skeleton.slots.map((s) => [s.data.name, s]));
export function pose(live = actor) {
  const cur =
    live === actor ? bones : Object.fromEntries(live.skeleton.bones.map((b) => [b.data.name, b]));
  const p = {
    head: flat(cur.expression),
    chin: flat(cur.expression, 0, -78),
    crown: flat(cur.expression, 0, 188),
    neck: flat(cur.neck),
    chest: flat(cur.chest),
    hips: flat(cur.hips),
  };
  for (const k of [".r", ".l"]) {
    for (const id of ["arm", "forearm", "wrist", "palm", "iris", "shin", "ankle"])
      p[id + k] = flat(cur[id + k]);
    for (const id of ["hairTip", "bang", "index3", "middle3", "thumb3", "little3", "ring3"]) {
      const b = cur[id + k];
      p[id + k] = flat(b, b.data.length);
    }
  }
  return p;
}
export const dist = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
export function diff(a, b, pattern) {
  let d = 0,
    part = null;
  for (const k in a)
    if (!pattern || pattern.test(k)) {
      const v = dist(a[k], b[k]);
      if (v > d) {
        d = v;
        part = k;
      }
    }
  return { d, part, px: d * screen };
}
export const delta = (a, b) =>
  Object.fromEntries(Object.keys(a).map((k) => [k, [a[k][0] - b[k][0], a[k][1] - b[k][1]]]));
export const vmax = (rows, fn = (p) => p.d) => rows.reduce((a, b) => (fn(b) > fn(a) ? b : a));
export const flags = (a = actor) => a.skeleton.slots.map((s) => s.attachmentName);
export function snapshot() {
  const sk = actor.skeleton,
    vertices = {};
  for (const s of sk.slots) {
    const m = sk.slotAttachment(s);
    if (!m || !m.vertexCount || s.color[3] <= 0.000001) continue;
    const v = new Float32Array(m.vertexCount * 2);
    meshWorldVertices(sk, s, m, s.deform, v);
    assert(v.every(Number.isFinite));
    vertices[s.data.name] = v;
  }
  return {
    p: pose(),
    vertices,
    opacity: Object.fromEntries(sk.slots.map((s) => [s.data.name, s.color[3]])),
    b: sk.bones.flatMap((b) => [b.worldX, b.worldY, b.a, b.b, b.c, b.d]),
    slots: sk.slots.flatMap((s) => [...s.color, ...s.deform]),
    att: flags(),
    order: sk.drawOrder.map((s) => s.data.name),
  };
}
export function arrayGap(a, b) {
  assert.equal(a.length, b.length);
  let peak = 0;
  for (let j = 0; j < a.length; j++) peak = Math.max(peak, Math.abs(a[j] - b[j]));
  return peak;
}
export function meshgap(a, b, nearby = false) {
  let d = 0,
    part = null,
    points = 0;
  for (const k of Object.keys(a.vertices)) {
    const u = a.vertices[k],
      v = b.vertices[k];
    if (!v && nearby && b.opacity[k] <= 0.000001) continue;
    if (!v || v.length !== u.length) throw Error("mesh mismatch " + k);
    points += u.length / 2;
    for (let i = 0; i < u.length; i += 2) {
      const q = (u[i] - v[i]) ** 2 + (u[i + 1] - v[i + 1]) ** 2;
      if (q > d) {
        d = q;
        part = k;
      }
    }
  }
  const fade = vmax(
    Object.keys(a.opacity).map((k) => ({ part: k, d: Math.abs(a.opacity[k] - b.opacity[k]) })),
  );
  return { d: Math.sqrt(d), part, points, fade };
}
export function gap(a, b) {
  assert.deepEqual(a.att, b.att);
  assert.deepEqual(a.order, b.order);
  assert.deepEqual(Object.keys(a.vertices), Object.keys(b.vertices));
  return {
    bones: arrayGap(a.b, b.b),
    slots: arrayGap(a.slots, b.slots),
    mesh: meshgap(a, b),
    joints: diff(a.p, b.p),
  };
}
export function whole(s, t) {
  player.seek(s.id, t);
  return snapshot();
}
export function eyelids() {
  const out = {};
  for (const id of ["lash.r", "lash.l", "pupil.r", "pupil.l", "lip-line"]) {
    const s = slots[id],
      m = actor.skeleton.slotAttachment(s);
    if (!m) continue;
    const v = new Float32Array(m.vertexCount * 2);
    meshWorldVertices(actor.skeleton, s, m, s.deform, v);
    let x = 0,
      y = 0;
    for (let i = 0; i < v.length; i += 2) {
      x += v[i];
      y += v[i + 1];
    }
    out[id] = [x / m.vertexCount, y / m.vertexCount];
  }
  return out;
}
export const fullPose = () => ({ ...pose(), ...eyelids() });
