// Regression guard for a floating head. Exercise the exported skeleton and
// its real animation mixer. Do not infer continuity from the input curves.

import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createCharacter } from "../build/helpers.mjs";
import { makePlayer } from "./motion-player.mjs";

const read = (f) => JSON.parse(readFileSync(f));
const reference = read("source/body-tracks.json");
const here = read("checks/character.json");
const rad = Math.PI / 180;
const stats = (xs) => ({
  rms: Math.sqrt(xs.reduce((n, x) => n + x * x, 0) / xs.length),
  p95: [...xs].sort((a, b) => a - b)[Math.floor(0.95 * xs.length)],
  max: Math.max(...xs),
});
const tip = (b) => [
  b.x + b.length * Math.cos(rad * b.rotation),
  b.y + b.length * Math.sin(rad * b.rotation),
];
const join = (b, c) => {
  const [x, y] = tip(b);
  return Math.hypot(c.x - x, c.y - y);
};
const fixed = (v) => JSON.stringify(v, (k, x) => (typeof x === "number" ? +x.toFixed(7) : x), 2);
const pins = new WeakMap();
function load(file = here) {
  const a = createCharacter(file);
  pins.set(a, { ".l": a.bone("ankle.l"), ".r": a.bone("ankle.r"), head: a.bone("head") });
  return a;
}
const log = (...xs) => console.log(...xs.map((v) => (typeof v === "number" ? v.toFixed(3) : v)));
const schema = () => ({
  samples: 0,
  waist: 0,
  chest: 0,
  neck: 0,
  skull: 0,
  knee: 0,
  ankle: 0,
  skullScale: 0,
  shoulder: 0,
  legs: 0,
  pin: 0,
});
function audit(actor, out) {
  const [pelvis, waist, chest, neck, skull] = ["hips", "waist", "chest", "neck", "head"].map((n) =>
    actor.bone(n),
  );
  const record = (name, v) => {
    out[name] = Math.max(out[name], v);
    assert(Number.isFinite(v), name);
  };
  out.samples++;
  record("waist", join(pelvis, waist));
  record("chest", join(waist, chest));
  record("neck", join(chest, neck));
  record("skull", join(neck, skull));
  record("skullScale", Math.abs(skull.length - pins.get(actor).head.length));
  for (const k of [".l", ".r"]) {
    const [u, v, w, clavicle, arm] = ["thigh", "shin", "ankle", "clavicle", "arm"].map((n) =>
      actor.bone(n + k),
    );
    const anchor = pins.get(actor)[k];
    record("pin", Math.hypot(w.x - anchor.x, w.y - anchor.y));
    record("knee", join(u, v));
    record("ankle", join(v, w));
    record("shoulder", join(clavicle, arm));
    record("legs", Math.abs(Math.abs(v.x) - 28));
  }
}
function locations(a) {
  const head = a.bone("expression"),
    collar = a.bone("neck"),
    hem = a.bone("hips");
  return [head.x, 516 - head.y, -head.rotation, collar.x, 417 - collar.y, hem.x, 255 - hem.y];
}
function compare(a) {
  const results = {};
  for (const s of a.data.catalog) {
    const rec = schema();
    a.play(s.id, { mix: 0, loop: false });
    let peak = 0,
      lastRoll,
      contactSpeed = 0;
    for (let j = 0; j <= Math.ceil(s.total * 120); j++) {
      a.update(Math.min(s.total, j / 120) - a.time);
      const prev = rec.skull;
      audit(a, rec);
      const roll = a.bone("expression").rotation;
      if (s.id === "thinking" && a.time >= 1.13 && a.time <= s.enter)
        contactSpeed = Math.max(contactSpeed, Math.abs(roll - lastRoll) * 120);
      lastRoll = roll;
      if (rec.skull > prev) peak = a.time;
    }
    const differences = { eye: [], roll: [], collar: [], hem: [], relative: [] },
      examples = [];
    a.play(s.id, { mix: 0, loop: false });
    const png = a.data.skeleton.bones.some((b) => b.name === "crown");
    for (const r of reference[s.id]) {
      a.update(Math.max(0, r.t - a.time));
      // Compare the real eye pivot to the painted eye midpoint, rotated
      // around the tracking origin. Legacy V13 used the origin itself.
      const t = r.q[2];
      const target = [
        r.q[0] * 3.82 + (png ? -3.125 * Math.cos(t) - 0.345 * Math.sin(t) : 0),
        r.q[1] * 3.82 + (png ? -3.125 * Math.sin(t) + 0.345 * Math.cos(t) : 0),
        (t - (png ? Math.atan2(15.17, 106.57) : 0)) / rad,
        ...r.collar.slice(0, 2),
        ...r.hem.slice(0, 2),
      ];
      const actual = locations(a);
      const [ex, ey, roll, cx, cy, px, py] = actual.map((v, j) => v - target[j]);
      differences.eye.push(Math.hypot(ex, ey));
      differences.roll.push(Math.abs(roll));
      differences.collar.push(Math.hypot(cx, cy));
      differences.hem.push(Math.hypot(px, py));
      differences.relative.push(Math.hypot(ex - cx, ey - cy));
      examples.push({ t: r.t, target, actual });
    }
    const scores = Object.fromEntries(Object.entries(differences).map(([k, d]) => [k, stats(d)]));
    const peaks = Object.fromEntries(
      Object.entries(differences).map(([k, d]) => [k, examples[d.indexOf(scores[k].max)].t]),
    );
    const readouts =
      s.id === "idle"
        ? [1, 2, 3, 3.5, 4.5, 5.3, 7.5, 9.75]
        : s.id === "done"
          ? [0.2, 0.54, 1.17, 2.1]
          : [s.enter, s.poster, s.enter + s.hold];
    const points = readouts.map((t) =>
      examples.reduce((u, v) => (Math.abs(u.t - t) < Math.abs(v.t - t) ? u : v)),
    );
    results[s.id] = { join: rec, peak, exposures: examples.length, scores, peaks, points };
    if (s.id === "thinking" && png) results[s.id].contactDegreesPerSecond = contactSpeed;
  }
  return results;
}
const data = {
  units:
    "330x752 bind space. 3.82 units per sprite pixel. y down, degrees CW. Displacement order: eye x y roll, collar x y, hem x y.",
  current: compare(load()),
};
const prev = "../base-v13/checks/character.json";
if (existsSync(prev)) {
  data.prior = compare(load(read(prev)));
  writeFileSync("source/baseline13.json", fixed(data.prior));
} else data.prior = read("source/baseline13.json");
console.log(
  "clip | skull gap 13,19 | rms collar 13,19 | rms eye-collar 13,19 | rms eye,roll,hem | max ankle,knee travel",
);
for (const [id, v] of Object.entries(data.current)) {
  const prev = data.prior[id];
  log(
    id,
    prev.join.skull,
    v.join.skull,
    prev.scores.collar.rms,
    v.scores.collar.rms,
    prev.scores.relative.rms,
    v.scores.relative.rms,
    v.scores.eye.rms,
    v.scores.roll.rms,
    v.scores.hem.rms,
    v.join.ankle,
    v.join.legs,
  );
}
const a = load(),
  player = makePlayer(a);
const sw = { ...schema(), tests: 0, peakStep: 0, instantChange: 0 };
for (const s of here.catalog)
  for (const d of here.catalog) {
    if (s === d) continue;
    const steps =
      s.id === "idle"
        ? [3.5, 7.54]
        : s.enter
          ? [s.enter * 0.45, s.poster, s.enter + s.hold * 0.72]
          : [s.poster];
    for (const t of steps) {
      player.seek(s.id, t);
      const from = locations(a);
      player.change(d.id);
      audit(a, sw);
      let before = locations(a);
      sw.instantChange = Math.max(sw.instantChange, ...before.map((v, j) => Math.abs(v - from[j])));
      for (let j = 0; j < 260; j++) {
        player.advance(1 / 120);
        audit(a, sw);
        const now = locations(a);
        const step = Math.hypot(now[0] - before[0], now[1] - before[1]);
        if (step > sw.peakStep) {
          sw.peakStep = step;
          sw.worst = [s.id, t, d.id, j];
        }
        before = now;
        if (player.state.id === d.id && player.clock > 0.25) break;
      }
      assert.equal(player.state.id, d.id);
      sw.tests++;
    }
  }
// Interrupt the incoming action while the old idle is still being mixed.
const fast = { ...schema(), tests: 0, instantChange: 0, peakStep: 0 };
for (const s of here.catalog.filter((s) => s.enter)) {
  for (const t of [0, 0.008, 0.033, 0.08, 0.12, 0.168, 0.199]) {
    for (const goal of ["idle", s.id, "done"]) {
      player.seek("idle", 3.5);
      player.change(s.id);
      player.advance(t);
      const before = locations(a);
      player.change("notification");
      player.change(goal);
      let last = locations(a);
      fast.instantChange = Math.max(
        fast.instantChange,
        ...last.map((v, j) => Math.abs(v - before[j])),
      );
      for (let j = 0; j < 28; j++) {
        player.advance(1 / 120);
        audit(a, fast);
        const next = locations(a),
          step = Math.hypot(next[0] - last[0], next[1] - last[1]);
        if (step > fast.peakStep) {
          fast.peakStep = step;
          fast.worst = [s.id, t, goal, j];
        }
        last = next;
      }
      assert.equal(player.state.id, goal);
      fast.tests++;
    }
  }
}
data.transitions = sw;
data.interrupted = fast;
log("transitions", sw.tests, sw.peakStep, "rapid", fast.tests, fast.peakStep);
writeFileSync("checks/continuity.json", fixed(data));
for (const [id, s] of Object.entries(data.current)) {
  const tracks = here.skeleton.animations.find((d) => d.name === id).bones;
  for (const name of ["waist", "chest", "neck", "head"])
    assert(!tracks[name].translate, id + " detached " + name);
  for (const k of ["eye", "collar", "hem", "relative"])
    assert(s.scores[k].rms < 1, id + " " + k + " reference drift");
  assert(s.scores.roll.rms < 0.6, id + " roll");
  // Head-local comparisons cancel out both errors. Check the actual
  // pose at every PNG exposure in the fixed camera too.
  assert(s.scores.eye.max < 0.5 * 3.82, id + " eye axis moved by half a sprite pixel");
  assert(s.scores.roll.max < (id === "thinking" ? 1.3 : 0.7), id + " head tilt drift");
  if (id === "thinking")
    assert(s.contactDegreesPerSecond < 26, "head accelerated into chin contact");
}
for (const r of [...Object.values(data.current).map((v) => v.join), sw, fast]) {
  for (const k of ["waist", "chest", "neck", "skull", "skullScale", "knee", "shoulder"])
    assert(r[k] < 0.0001, k + " detached " + r[k]);
  // The Bone 2D two-bone solver treats axis ratios within EPS=1e-5
  // as uniform. Bound its lateral residual by actual distal projection
  // b * sin(phi) * EPS, plus coordinate roundoff. The ankle target itself
  // is fixed in world space independently of that approximation.
  const eps = 1e-5,
    phi = Math.atan2(12, 113) + Math.atan2(12, 112);
  const lateral = Math.hypot(112, 12) * Math.sin(phi) * eps;
  assert(r.pin < 1e-8, "unpinned ankle");
  assert(r.ankle < lateral + 0.000025, "ankle IK exceeded numerical tolerance");
  assert(r.legs < 5, "sideways knee slip");
}
for (const r of [sw, fast])
  assert(r.instantChange < 0.0001 && r.peakStep < 2, "head jumped during interruption");
console.log("Continuous spine, grounded legs and reference movement verified.");
