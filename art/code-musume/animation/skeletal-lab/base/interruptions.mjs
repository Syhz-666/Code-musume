// Regression tests in display space at 144 x 156. Measure each fingertip
// independently. Equal poses on the command frame alone do not catch a kick.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createCharacter, meshWorldVertices } from "../build/helpers.mjs";
import { makePlayer } from "./motion-player.mjs";

const model = JSON.parse(readFileSync("checks/character.json"));
const actor = createCharacter(model),
  p = makePlayer(actor),
  scale = 156 / 800;
const { skeleton: sk } = actor;
const byName = Object.fromEntries(sk.bones.map((b) => [b.data.name, b]));
const markers = Object.keys(byName).filter((k) =>
  /^(?:thumb3|index3|middle3|ring3|little3|wrist|forearm|arm|palm)\./.test(k),
);
const eyelids = sk.slots.filter((s) => /^lash\./.test(s.data.name));
function points() {
  const result = {};
  for (const k of markers) {
    const b = byName[k],
      l = k.includes("3.") ? b.data.length : 0;
    result[k] = [(b.worldX + l * b.a) * scale, (b.worldY + l * b.c) * scale];
  }
  return result;
}
function lids() {
  return eyelids.map((s) => {
    const m = sk.slotAttachment(s),
      v = new Float32Array(m.vertexCount * 2);
    meshWorldVertices(sk, s, m, s.deform, v);
    let sum = 0;
    for (let i = 1; i < v.length; i += 2) sum += v[i];
    return (sum * scale) / m.vertexCount;
  });
}
const norm = ([x, y]) => Math.hypot(x, y);
const sub = ([x, y], [u, v]) => [x - u, y - v];
const distance = (a, b) => norm(sub(a, b));
const maxGap = (a, b) => Math.max(...markers.map((k) => distance(a[k], b[k])));
function bend(a, b, c) {
  const v = sub(b, a),
    w = sub(c, b),
    speed = norm(v),
    after = norm(w);
  const dot = (v[0] * w[0] + v[1] * w[1]) / (speed * after);
  return {
    speed,
    after,
    angle: speed * after > 1e-10 ? (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI : 0,
    kick: distance(v, w),
  };
}
const fixed = {
  thinking: [61 / 60, "thumb3.r"],
  working: [25 / 60, "index3.r"],
  "waiting-permission": [28 / 60, "ring3.l"],
  error: [67 / 120, "middle3.r"],
  sleeping: [17 / 60, "middle3.r"],
};
const report = { fps: 60, clips: {}, frames: 0, trials: 0 };
const worst = (item, values, key) => (values[key] > item[key] ? values : item);
for (const s of model.catalog.filter((s) => s.enter)) {
  const [cue, tip] = fixed[s.id],
    dt = 1 / 60;
  const result = {
    delay: 0,
    travel: { speed: 0 },
    acceleration: { kick: 0 },
    request: { kick: 0 },
    sharp: { angle: 0 },
    turns: 0,
    samples: 0,
  };
  const cuts = new Set([
    cue,
    s.enter - 0.08,
    s.enter - 0.001,
    0.20499,
    0.205,
    0.206,
    ...s.releaseMap.map(([t]) => t).filter((t) => t > dt && t < s.enter),
  ]);
  for (let i = 1; i * dt < s.enter - 1e-6; i++) cuts.add(i * dt);
  for (const t of cuts) {
    p.seek(s.id, t - dt);
    let a = points();
    p.advance(dt);
    let b = points();
    p.change("idle");
    assert(maxGap(points(), b) < 1e-6, s.id + " moved on request");
    let n = 0;
    const track = [];
    do {
      p.advance(dt);
      n++;
      const c = points();
      for (const key of markers) {
        const v = { t, n, key, ...bend(a[key], b[key], c[key]) };
        result.acceleration = worst(result.acceleration, v, "kick");
        result.travel = worst(result.travel, v, "speed");
        if (n === 1) result.request = worst(result.request, v, "kick");
        // Ignore turns where the finger has already come to a gentle stop.
        if (Math.min(v.speed, v.after) > 0.65) result.sharp = worst(result.sharp, v, "angle");
        if (t === cue && key === tip) track.push({ ...v, pos: b[key] });
      }
      a = b;
      b = c;
      assert(n < 95, s.id + " did not settle");
    } while (p.state.id !== "idle");
    if (t === cue) result.trace = track;
    result.turns++;
    result.samples += n;
    result.delay = Math.max(result.delay, n * dt);
  }
  report.clips[s.id] = result;
  report.trials += result.turns;
  report.frames += result.samples;
  const q = result.trace[0];
  console.log(
    s.id,
    "at cue",
    ...[q.speed, q.after, q.angle].map((x) => x.toFixed(2)),
    "max moving angle",
    result.sharp.angle.toFixed(1),
    "max kick",
    result.acceleration.kick.toFixed(2),
    "delay",
    result.delay.toFixed(3),
  );
}
const blink = [];
for (let i = -10; i <= 11; i++) {
  const t = 5.242 + i / 60;
  p.seek("error", t);
  blink.push([t, ...lids()]);
}
report.blink = blink;
writeFileSync(
  "checks/interruptions.json",
  JSON.stringify(report, (_, x) => (typeof x === "number" ? +x.toFixed(7) : x), 2),
);
console.log(report.trials, "interrupted lifts,", report.frames, "recovery frames");
for (const [name, clip] of Object.entries(report.clips)) {
  const at = clip.trace[0];
  assert(at.angle < 30 && at.after <= at.speed + 0.1, name + " kicked on the interruption frame");
  assert(clip.sharp.angle < 50, name + " reversed while still moving quickly");
  assert(clip.delay < 0.8, name + " handoff stalled");
}
for (const j of [1, 2]) {
  const heights = blink.map((row) => row[j]);
  const low = Math.min(...heights);
  assert(Math.abs(heights[10] - low) < 0.1, "half-blink lost its low point");
  assert(
    heights.filter((y) => y < heights[0] - 0.35).length >= 5,
    "blink became a one-frame flash",
  );
  assert(
    Math.max(...heights.slice(1).map((v, i) => Math.abs(v - heights[i]))) < 1.5,
    "eyelid jumped",
  );
}

// Repeat with each source phase of a hold. Sample the lash lines too, so a
// partially closed eye cannot snap back when the user leaves mid-blink.
if (process.argv.includes("--holds")) {
  const sample = () => ({
    ...points(),
    ...Object.fromEntries(lids().map((y, j) => ["lid" + j, [0, y]])),
  });
  const dt = 1 / 60,
    runs = {};
  const save = (out, k, v, field) => {
    if (!out[k] || v[field] > out[k][field]) out[k] = v;
  };
  for (const s of model.catalog.filter((s) => !s.once)) {
    const out = { count: 0, frames: 0, instant: 0 };
    runs[s.id] = out;
    const dest = s.id === "idle" ? "thinking" : "idle";
    // The first sample wraps from the tail of the previous lap. Test all
    // possible exposures up to (but not including) the identical endpoint.
    for (let i = 0; i * dt < s.hold - 1e-7; i++) {
      const t = s.enter + i * dt;
      p.seek(s.id, t - dt + (i ? 0 : s.hold));
      let a = sample();
      p.advance(dt);
      let b = sample();
      p.change(dest);
      const live = sample();
      for (const k of Object.keys(b)) out.instant = Math.max(out.instant, distance(b[k], live[k]));
      out.count++;
      const span =
        s.id === "idle" ? 14 : s.id === "sleeping" ? 18 : s.id === "waiting-permission" ? 11 : 8;
      for (let n = 1; n <= span; n++) {
        p.advance(dt);
        const c = sample();
        out.frames++;
        for (const k of Object.keys(b)) {
          const v = { t, n, k, ...bend(a[k], b[k], c[k]) };
          const group = k.startsWith("lid") ? "eye" : "arm";
          v.reversal = v.angle > 120 ? Math.min(v.speed, v.after) : 0;
          if (n === 1) {
            save(out, group + "FirstKick", v, "kick");
            save(out, group + "FirstReverse", v, "reversal");
          }
          save(out, group + "Reverse", v, "reversal");
          save(out, group + "Move", v, "after");
        }
        a = b;
        b = c;
      }
    }
    console.log(
      s.id,
      out.count,
      "holds",
      out.frames,
      "frames",
      "first turn arm/eye",
      out.armFirstReverse.reversal.toFixed(3),
      out.eyeFirstReverse.reversal.toFixed(3),
      "largest turn",
      out.armReverse.reversal.toFixed(3),
      out.eyeReverse.reversal.toFixed(3),
    );
  }
  writeFileSync("checks/hold-releases.json", JSON.stringify(runs, null, 2));
  for (const [id, r] of Object.entries(runs)) {
    assert(r.instant < 1e-5, id + " changed before the next frame");
    assert(r.armFirstReverse.reversal < 0.16, id + " first arm frame reversed");
    assert(r.eyeFirstReverse.reversal < 0.26, id + " first lid frame reversed");
    assert(Math.max(r.armReverse.reversal, r.eyeReverse.reversal) < 0.5, id + " delayed reversal");
  }
  assert(runs.working.eyeMove.after < 1.65, "typing blink jumped on release");
}
