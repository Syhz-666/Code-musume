// The control path must depend on elapsed time, not the most recent
// request, a previous sample's time step or the display's refresh rate.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createCharacter } from "../../build/helpers.mjs";
import { makePlayer } from "../motion-player.mjs";

const data = JSON.parse(readFileSync("checks/character.json"));
const actor = createCharacter(data),
  p = makePlayer(actor);
const rates = [[1 / 24], [1 / 30], [1 / 60], [1 / 120], [0.011, 0.032, 0.008, 0.017, 0.021]];
function play(s, t, span, steps, rapid) {
  p.seek(s.id, t);
  p.change("working" === s.id ? "thinking" : "working");
  let n = 0,
    left = span;
  while (left > 1e-8) {
    const d = Math.min(steps[n++ % steps.length], left);
    p.advance(d);
    left -= d;
    if (rapid && n === 1) {
      p.change("done");
      p.change("idle");
    }
  }
  return {
    clip: p.state.id,
    clock: p.clock,
    slots: actor.skeleton.slots.map((s) => s.attachmentName),
    bones: actor.skeleton.bones.flatMap((b) => [b.worldX, b.worldY, b.a, b.b, b.c, b.d]),
  };
}
let cases = 0,
  peak = 0;
for (const s of data.catalog.filter((x) => x.enter)) {
  for (const t of [
    0.07,
    0.195,
    0.209,
    0.45 * s.enter,
    0.69 * s.enter,
    0.84 * s.enter,
    s.enter - 0.03,
    s.poster,
  ]) {
    for (const span of [0.0625, 0.117, 0.19, 0.264, 0.36, 0.77]) {
      const anchor = play(s, t, span, [span], false);
      for (const rate of rates) {
        const q = play(s, t, span, rate, false);
        assert.equal(q.clip, anchor.clip);
        assert(Math.abs(q.clock - anchor.clock) < 1e-6);
        assert.deepEqual(q.slots, anchor.slots);
        const error = Math.max(...q.bones.map((x, i) => Math.abs(x - anchor.bones[i])));
        assert(error < 0.0001, [s.id, t, span, rate, error].join("/"));
        peak = Math.max(error, peak);
        cases++;
      }
    }
    for (const rate of rates) {
      const q = play(s, t, 0.83, rate, true);
      assert.equal(q.clip, "idle");
      cases++;
    }
  }
  // Interrupt a full repeat after the arm has already started lowering.
  p.repeat(true);
  p.seek(s.id, 0);
  p.advance(s.enter + s.hold + 0.12);
  const clock = p.clock;
  p.change("idle");
  p.advance(0.012);
  assert(Math.abs(p.clock - clock - 0.012) < 1e-6);
  p.repeat(false);
}
console.log(cases, "cadence and retargeting checks, largest transform error", peak);
writeFileSync("checks/interrupt-rates.json", JSON.stringify({ cases, peak, rates }));
