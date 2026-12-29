import assert from "node:assert/strict";
import {
  delta,
  diff,
  dist,
  eyelids,
  flags,
  fullPose,
  gap,
  integrity,
  newActor,
  player,
  pose,
  sample,
  screen,
  snapshot,
  spec,
  vmax,
  whole,
  write,
} from "./common.mjs";

const dt = 1 / 60,
  records = [],
  batch = [];
const focus = {
  whole: undefined,
  face: /lash|pupil|lip-line|iris/,
  hand: /3\.|wrist|palm/,
  body: /arm|chest|hips|neck|shin|ankle|head|crown|chin|Tip|bang/,
};
const measure = (a, b) =>
  Object.fromEntries(Object.entries(focus).map(([k, reg]) => [k, diff(a, b, reg)]));
function probe(s, t, target, span) {
  player.repeat(false);
  player.seek(s.id, t - dt);
  const src = fullPose();
  player.advance(dt);
  const before = fullPose(),
    old = flags();
  player.change(target.id);
  const instant = fullPose(),
    jump = measure(before, instant),
    attach = flags()
      .map((x, i) => (x !== old[i] ? i : -1))
      .filter((i) => i >= 0);
  const next = [];
  let a = src,
    b = before;
  for (let j = 1; j <= span; j++) {
    player.advance(dt);
    const c = fullPose();
    const accel = diff(delta(c, b), delta(b, a));
    next.push({ j, accel, step: measure(c, b), id: player.state.id, t: player.clock });
    a = b;
    b = c;
  }
  const result = {
    s: s.id,
    t,
    target: target.id,
    jump,
    attach,
    first: next[0],
    peak: {},
    accel: vmax(next, (r) => r.accel.d),
  };
  for (const [k] of Object.entries(focus)) {
    const best = vmax(next, (r) => r.step[k].d);
    result.peak[k] = { ...best.step[k], j: best.j };
  }
  return result;
}
for (const s of spec.filter((s) => !s.once)) {
  const times = Array.from(
    { length: Math.floor(s.hold * 12) },
    (_, i) => s.enter + (i + 1) / 12,
  ).filter((t) => t < s.enter + s.hold - 0.00001);
  const dst = s.id === "idle" ? spec[1] : spec[0];
  for (const t of times)
    records.push(
      probe(
        s,
        t,
        dst,
        s.id === "idle" ? 14 : s.id === "sleeping" ? 18 : s.id === "waiting-permission" ? 11 : 7,
      ),
    );
  const rows = records.filter((r) => r.s === s.id);
  const peak = (key) => vmax(rows, (r) => r.peak[key].d);
  const mi = vmax(rows, (r) => r.jump.whole.d);
  console.log(
    s.id,
    "instant",
    mi.jump.whole.px,
    "att",
    rows.filter((r) => r.attach.length).length,
    "first",
    vmax(rows, (r) => r.first.step.whole.px).first.step.whole.px.toFixed(3),
    "face",
    peak("face").t.toFixed(3),
    peak("face").peak.face.px.toFixed(4),
    "before move",
    peak("body").peak.body.px.toFixed(3),
    "hand",
    peak("hand").peak.hand.px.toFixed(3),
  );
  const peakBy = (k, f) => {
    const { s, t, target, peak, first, jump, attach, accel } = vmax(rows, f);
    return { s, t, target, peak, first, jump, attach, accel };
  };
  batch.push({
    id: s.id,
    count: rows.length,
    maxInstant: mi.jump.whole,
    attachmentChanges: rows.filter((r) => r.attach.length).length,
    fastestFace: peakBy("face", (r) => r.peak.face.d),
    maxFirst: peakBy("first", (r) => r.first.step.whole.d),
    fastestTorso: peakBy("body", (r) => r.peak.body.d),
  });
}
const queue = [];
for (const s of spec.filter((s) => s.once))
  for (const initial of spec.filter((t) => t !== s))
    for (const final of spec.filter((t) => t !== initial && t !== s)) {
      player.repeat(false);
      player.seek(s.id, 0.15);
      player.change(initial.id);
      player.advance(0.2);
      player.change(final.id);
      player.advance(s.total - 0.35 - dt);
      assert.equal(player.state.id, s.id);
      assert.equal(player.target.id, final.id);
      const before = fullPose();
      player.advance(dt);
      assert.equal(player.state.id, final.id);
      assert(Math.abs(player.clock) < 1e-6);
      const chosen = fullPose();
      player.seek(final.id, 0);
      const err = diff(chosen, fullPose());
      assert(err.d < 1e-5);
      queue.push({
        from: s.id,
        middle: initial.id,
        target: final.id,
        step: diff(before, chosen),
        error: err,
      });
    }
console.log("mix probes", records.length, "queues", queue.length);
write("arbitrary.json", { batch, queue });
