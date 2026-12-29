// Inspect actual solved phalanges during state interruptions, including
// re-targeting a release and leaving a repeated thinking loop.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createCharacter } from "../../build/helpers.mjs";
import { makePlayer } from "../motion-player.mjs";

const read = (p) => JSON.parse(readFileSync(p));
const a = createCharacter(read("checks/character.json")),
  player = makePlayer(a);
const chin = read("checks/body.json").current.chin;
const dist = (p, q) => Math.hypot(...p.map((v, j) => v - q[j]));
const rad = Math.PI / 180;
function fingers() {
  const h = a.bone("expression"),
    theta = h.rotation * rad,
    C = Math.cos(theta),
    S = Math.sin(theta);
  return ["index", "thumb", "middle", "ring", "little"].map((name) => {
    const b = a.bone(name + "3.r");
    const x = b.x + b.length * Math.cos(b.rotation * rad),
      y = b.y + b.length * Math.sin(b.rotation * rad);
    const u = x - h.x,
      v = y - h.y;
    return { name, x, y, head: [166 + C * u + S * v, 213 + S * u - C * v] };
  });
}
const rows = [];
const jump = (prev, next) =>
  Math.max(...prev.map(({ x, y }, j) => Math.hypot(x - next[j].x, y - next[j].y)));
const cues = [
  0.806, 0.875, 0.93, 1, 1.075, 1.121, 1.155, 1.215, 1.25, 1.39, 1.62, 2.3, 3.5, 4.83, 4.921, 5.2,
  5.41, 6.11, 6.24, 6.25, 6.303, 6.41,
];
for (const t of cues)
  for (const repeat of [false, true]) {
    if (repeat && !(t >= 1.25 && t < 6.25)) continue;
    player.seek("thinking", t);
    if (repeat) player.advance(15);
    const before = fingers();
    player.change("working");
    let prev = fingers(),
      instant = jump(before, prev),
      peak = 0,
      contact = 0;
    const holding = t >= 1.25 && t < 6.25;
    for (let j = 1; j <= 158 && player.state.id === "thinking"; j++) {
      if (j === 7) {
        player.change("error");
        player.change("waiting-permission");
        instant = Math.max(instant, jump(prev, fingers()));
      }
      player.advance(1 / 120);
      const now = fingers();
      peak = Math.max(peak, jump(prev, now));
      if (holding && j <= 12)
        for (const f of now.slice(0, 2))
          contact = Math.max(contact, dist(f.head, chin[f.name].median));
      prev = now;
    }
    assert.equal(player.state.id, "waiting-permission");
    rows.push({ t, repeat, instant, peak, contact: holding ? contact : null });
  }
writeFileSync("checks/finger-interruptions.json", JSON.stringify(rows, null, 2));
for (const key of ["instant", "peak", "contact"])
  console.log(key, rows.toSorted((u, v) => v[key] - u[key])[0]);
assert(
  rows.every((r) => r.instant < 1e-4),
  "tip jumped on request",
);
assert(
  rows.every((r) => r.contact == null || r.contact < 0.42),
  "hand slipped during transition to release",
);
console.log(rows.length, "interruptions verified");
