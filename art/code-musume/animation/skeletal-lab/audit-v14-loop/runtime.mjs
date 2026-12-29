import assert from "node:assert/strict";
import {
  actor,
  delta,
  diff,
  dist,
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

integrity();
const ref = newActor(),
  dt = 1 / 60;
const seek = (s, t, full = false) => {
  player.repeat(full);
  player.seek(s.id, t);
  return pose();
};
const at = (s, t) => {
  ref.player.seek(s.id, t);
  return pose(ref.actor);
};
const angle = (a, b) => {
  const m = Math.hypot(...a) * Math.hypot(...b);
  return m > 1e-10
    ? (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / m))) * 180) / Math.PI
    : null;
};
function turn(p, b, a) {
  const vx = delta(b, p),
    vy = delta(a, b),
    v = diff(vx, vy),
    k = v.part;
  return {
    ...v,
    before: Math.hypot(...vx[k]) * screen,
    after: Math.hypot(...vy[k]) * screen,
    angle: angle(vx[k], vy[k]),
    vectors: [vx[k].map((x) => x * screen), vy[k].map((x) => x * screen)],
  };
}
const cycles = [];
function lapTest(s, full, rate) {
  const sec = full ? s.total : s.hold,
    pre = full ? 0 : s.enter,
    cap = sec + pre;
  seek(s, 0, full);
  let total = 0,
    lap = 0,
    frame = 0,
    largestError = 0,
    maxTimeError = 0;
  const events = [];
  while (lap < 3) {
    const d = rate ? 1 / rate : [0.009, 0.012, 0.018, 0.022, 0.016, 0.035, 0.013, 0.021][frame % 8];
    const next = pre + sec * (lap + 1);
    const before = total + d >= next - 1e-7 ? pose() : null;
    player.advance(d);
    total += d;
    frame++;
    if (before) {
      lap++;
      const clock = total - sec * lap;
      const err = diff(pose(), at(s, clock));
      largestError = Math.max(largestError, err.d);
      events.push({ frame, t: player.clock, lap, step: diff(before, pose()), poseError: err });
      assert(err.d < 1e-4, s.id + " incorrect wrap pose " + JSON.stringify(err));
      assert.deepEqual(flags(), flags(ref.actor));
    }
    const timeError = Math.abs(player.clock - (total - lap * sec));
    maxTimeError = Math.max(maxTimeError, timeError);
    assert(timeError < 1e-6, s.id + ": " + player.clock + " expected " + (total - lap * sec));
    if (!full) assert.equal(player.laps, lap);
    assert.equal(player.state.id, s.id);
    assert(player.clock <= cap + 1e-6);
  }
  cycles.push({
    id: s.id,
    full,
    rate: rate || "irregular",
    frame,
    lap,
    maxTimeError,
    largestError,
    events,
  });
}
for (const s of spec) {
  for (const rate of [30, 60, 120, 0]) {
    if (!s.once) lapTest(s, false, rate);
    lapTest(s, true, rate);
  }
}
console.log(
  "cycles",
  cycles.length,
  "wraps",
  cycles.reduce((n, c) => n + c.lap, 0),
  "frames",
  cycles.reduce((n, c) => n + c.frame, 0),
  "clock",
  Math.max(...cycles.map((c) => c.maxTimeError)),
);
const pairs = [],
  arrival = [],
  turns = [];
for (const s of spec) {
  const end = Array.from({ length: 17 }, (_, i) => sample(s, s.total - (i * dt) / 16));
  for (const t of spec)
    if (t !== s) {
      const steps = end.map((p, i) => ({
        ...diff(p, sample(t, ((16 - i) * dt) / 16)),
        phase: i / 16,
      }));
      const actual = turn(end[16], end[0], sample(t, dt));
      pairs.push({
        from: s.id,
        to: t.id,
        closed: diff(end[0], at(t, 0)),
        peak: vmax(steps),
        turn: actual,
      });
      assert(pairs.at(-1).closed.d < 1e-6);
      for (const [phase, time] of [
        ["typical", s.poster],
        ...(s.enter
          ? [
              ["entry", s.enter * 0.68],
              ["release", s.enter + s.hold + s.exit * 0.4],
            ]
          : []),
      ]) {
        const before = seek(s, time);
        player.change(t.id);
        const now = pose(),
          instant = diff(before, now);
        assert(instant.d < 1e-4, s.id + "->" + t.id + " " + JSON.stringify(instant));
        let steps = 0,
          last = now,
          head = null;
        const changes = [];
        const poseSnap = [];
        do {
          const prev = player.state.id;
          player.advance(dt);
          steps++;
          const next = pose();
          const move = diff(last, next);
          if (prev !== player.state.id) head = { frame: steps, step: move, t: player.clock };
          if (steps === 1) poseSnap.push(move);
          changes.push(move);
          last = next;
          assert(steps < 225, "missing " + t.id);
        } while (player.state.id !== t.id);
        assert.equal(player.target.id, t.id);
        if (s.once) assert(steps * dt >= s.total - time - 1e-6);
        if (s.id !== "idle") {
          const err = diff(pose(), at(t, player.clock));
          assert(err.d < 1e-5, s.id + "->" + t.id + " pose mismatch " + JSON.stringify(err));
        }
        arrival.push({
          from: s.id,
          to: t.id,
          phase,
          time,
          instant,
          delay: steps * dt,
          switch: head,
          firstStep: poseSnap[0],
          peak: vmax(changes),
        });
      }
    }
}
console.log(
  "pairs",
  pairs.length,
  "largest sampled junction",
  vmax(pairs, (v) => v.peak.d).peak,
  "arrivals",
  arrival.length,
  "instant",
  vmax(arrival, (v) => v.instant.d).instant,
);
for (const s of spec.filter((s) => s.enter)) {
  const next = spec[0];
  const scan = (t) => {
    const prev = seek(s, t - dt);
    player.advance(dt);
    const p = pose(),
      normal = at(s, t + dt);
    player.change(next.id);
    const instant = diff(p, pose());
    player.advance(dt);
    const after = pose();
    return {
      t,
      instant,
      change: turn(prev, p, after),
      normal: turn(prev, p, normal),
      step: diff(p, after),
    };
  };
  const entry = Array.from({ length: Math.floor(s.enter * 120) - 2 }, (_, i) =>
    scan((i + 2) / 120),
  ).filter((x) => x.t < s.enter - 1e-6);
  const hold = Array.from({ length: Math.ceil(s.hold * 30) }, (_, i) => scan(s.enter + i / 30));
  const describe = (rows) => ({
    samples: rows.length,
    worst: vmax(rows, (v) => v.change.d),
    maxInstant: vmax(rows, (r) => r.instant.d).instant,
    maxStep: vmax(rows, (r) => r.step.d).step,
  });
  const row = { id: s.id, entry: describe(entry), hold: describe(hold), mid: scan(s.enter * 0.65) };
  turns.push(row);
  const w = row.entry.worst,
    o = row.hold.worst;
  console.log(
    s.id,
    w.t.toFixed(3),
    w.change.part,
    ...[w.change.before, w.change.after, w.change.angle, w.normal.px, o.change.px].map((x) =>
      x.toFixed(3),
    ),
    "hold",
    o.change.part,
  );
}
write("runtime.json", { cycles, pairs, arrival, turns });
