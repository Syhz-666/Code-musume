// Only count triangles whose mapped texture covers visible pixels. A mirrored
// hand uses reversed winding by design. Test each UV-to-world Jacobian directly.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createCharacter, meshWorldVertices } from "../build/helpers.mjs";
import { checkWrists, inspectWrist, recordWrist } from "./lab/wrist-audit.mjs";
import { makePlayer } from "./motion-player.mjs";

const data = JSON.parse(readFileSync("checks/character.json"));
const actor = createCharacter(data),
  sk = actor.skeleton,
  defs = data.skeleton.skins[0].attachments;
const alphas = {};
for (const k of Object.keys(data.images)) {
  alphas[k] = execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", "-", "-vf", "alphaextract", "-f", "rawvideo", "-"],
    {
      input: Buffer.from(data.images[k].split(",")[1], "base64"),
      maxBuffer: 16000000,
    },
  );
}
const metrics = {},
  cache = new Map(),
  bind = new Map();
for (const s of sk.slots) {
  const m = sk.slotAttachment(s);
  if (!m || m.kind !== "mesh") continue;
  const v = new Float32Array(m.vertexCount * 2);
  meshWorldVertices(sk, s, m, s.deform, v);
  bind.set(s.attachmentName, v);
}
function triangles(m) {
  if (cache.has(m.name)) return cache.get(m.name);
  const { uvs: uv, triangles: tr, width: w, height: h } = m,
    alpha = alphas[m.path],
    visible = [];
  const coverage = (x, y) => alpha[Math.floor(y * h) * w + Math.floor(x * w)] || 0;
  for (let i = 0; i < tr.length; i += 3) {
    const a = tr[i] * 2,
      b = tr[i + 1] * 2,
      c = tr[i + 2] * 2;
    let det = (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1]);
    // Angular views are mirrored about the wrist. Their UV lattice has
    // the same ordering for every angle. Facial materials use shading UVs
    // instead of shape UVs, so test with the undeformed vertex winding.
    if (m.path === "hands") {
      if (m.name.endsWith(".l")) det = -det;
    } else if (m.path === "strand" && m.name === "temple.r") det = -det;
    else if (
      [
        "features",
        "lash-ink",
        "visage",
        "lid-shadow",
        "corner-ink",
        "iris-field",
        "blush",
        "lip-shade",
      ].includes(m.path) ||
      m.name.startsWith("wisp") ||
      m.name === "forelock"
    ) {
      const z = bind.get(m.name);
      det = -((z[b] - z[a]) * (z[c + 1] - z[a + 1]) - (z[c] - z[a]) * (z[b + 1] - z[a + 1]));
    }
    const u = (uv[a] + uv[b] + uv[c]) / 3,
      v = (uv[a + 1] + uv[b + 1] + uv[c + 1]) / 3;
    const cov = Math.max(
      coverage(u, v),
      coverage(uv[a], uv[a + 1]),
      coverage(uv[b], uv[b + 1]),
      coverage(uv[c], uv[c + 1]),
    );
    if (cov >= 30) visible.push({ a, b, c, det, u, v });
  }
  cache.set(m.name, visible);
  return visible;
}
function sample(stat) {
  const arms = {};
  const { issues } = stat,
    f = stat.frames++;
  for (const s of sk.slots) {
    const m = defs[s.data.name][s.attachmentName];
    if (!m || !alphas[m.path] || s.color[3] < 0.001) continue;
    const att = sk.slotAttachment(s),
      v = new Float32Array(att.vertexCount * 2);
    meshWorldVertices(sk, s, att, s.deform, v);
    if (stat.wristProfile && /^(fore|hand)\.[lr]$/.test(s.data.name))
      arms[s.data.name] = { v, name: s.attachmentName };
    for (const tri of triangles(m)) {
      const { a, b, c, det } = tri;
      const area = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1]);
      stat.trianglesTested++;
      if (area * det >= 0) {
        issues[m.name] ??= {
          count: 0,
          firstFrame: f,
          firstUV: [tri.u * m.width, tri.v * m.height],
        };
        const issue = issues[m.name];
        issue.count++;
        stat.inversions++;
      }
    }
  }
  if (stat.wristProfile)
    for (const k of [".l", ".r"]) {
      const fore = arms["fore" + k],
        hand = arms["hand" + k];
      recordWrist(stat.wristProfile, k, inspectWrist(actor, k, fore.v, hand.v, hand.name), f);
    }
}
for (const clip of actor.animations) {
  actor.play(clip, { loop: true, mix: 0 });
  actor.update(0);
  const stat = { frames: 0, trianglesTested: 0, inversions: 0, issues: {} };
  for (
    let f = 0;
    f < Math.ceil(data.catalog.find((c) => c.id === clip).total * 60);
    f++, actor.update(1 / 60)
  )
    sample(stat);
  metrics[clip] = stat;
}
// Angle-dependent hand attachments and short foreshortening blends must
// also keep their winding between the authored takes.
const player = makePlayer(actor);
for (const s of data.catalog.filter((c) => c.enter)) {
  const stat = { frames: 0, trianglesTested: 0, inversions: 0, issues: {} };
  stat.wristProfile = {};
  metrics[s.id + "-turn"] = stat;
  for (let j = 1; j / 60 < s.enter; j++) {
    player.seek(s.id, j / 60);
    player.change("idle");
    for (let i = 0; player.state.id !== "idle"; i++) {
      assert(i < 90, "stalled exit");
      player.advance(1 / 60);
      sample(stat);
    }
  }
}
console.log(JSON.stringify(metrics));
writeFileSync("checks/strain.json", JSON.stringify(metrics, null, 2));
for (const [label, stats] of Object.entries(metrics)) {
  assert.equal(stats.inversions, 0);
  if (stats.wristProfile) checkWrists(label, stats.wristProfile);
}
