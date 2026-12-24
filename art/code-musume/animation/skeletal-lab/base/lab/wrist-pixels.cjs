// Sample the actual WebGL alpha edge. Isolate both painted pieces so
// hair, the shirt and the other hand cannot conceal a tear at the cut.
const assert = require("node:assert/strict");
const { writeFileSync } = require("node:fs");

module.exports = async (page) => {
  const result = await page.evaluate(() => {
    const { actor, data } = window.lab;
    const size = 176,
      zoom = 4,
      rad = Math.PI / 180;
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const view = poseView(canvas),
      gl = canvas.getContext("webgl2");
    const rgba = new Uint8Array(size * size * 4);
    const opacity = (x, y) => rgba[(y * size + x) * 4 + 3];
    const probe = (k) => {
      const wrist = actor.bone("wrist" + k),
        fore = actor.bone("forearm" + k);
      const turn = ((wrist.rotation - fore.rotation + 540) % 360) - 180;
      const axis = (fore.rotation + turn / 2) * rad,
        S = Math.sin(axis),
        C = Math.cos(axis);
      const hidden = [];
      for (const slot of actor.skeleton.slots) {
        const id = slot.data.name;
        if (id === "hand" + k || id === "fore" + k || id.startsWith("fore" + k + "-")) continue;
        hidden.push([slot, slot.attachmentName]);
        slot.attachmentName = null;
      }
      view.draw(actor, { x: wrist.x, y: wrist.y, zoom });
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      for (const [slot, name] of hidden) slot.attachmentName = name;
      const alpha = (v, u) => {
        const X = (size - 1) / 2 + zoom * (v * C - u * S),
          Y = (size - 1) / 2 + zoom * (v * S + u * C);
        const x = Math.floor(X),
          y = Math.floor(Y),
          dx = X - x,
          dy = Y - y;
        return (
          (1 - dy) * ((1 - dx) * opacity(x, y) + dx * opacity(x + 1, y)) +
          dy * ((1 - dx) * opacity(x, y + 1) + dx * opacity(x + 1, y + 1))
        );
      };
      const edge = (v, s) => {
        let a = 0,
          b = 17.75;
        for (let n = 0; n < 9; n++) {
          const m = (a + b) / 2;
          if (alpha(v, m * s) < 127.5) b = m;
          else a = m;
        }
        return (s * (a + b)) / 2;
      };
      let core = 255,
        minWidth = Infinity,
        maxWidth = 0,
        kink = 0;
      const line = [];
      for (let i = -24; i <= 16; i++) {
        const v = i / 2;
        for (let j = -28; j <= 28; j++) core = Math.min(core, alpha(v, j / 4));
        const a = edge(v, -1),
          b = edge(v, 1);
        minWidth = Math.min(minWidth, b - a);
        maxWidth = Math.max(maxWidth, b - a);
        line.push(a, b);
        // Distance of each edge from the chord joining samples 2 units
        // either side. Exclude the thumb root beyond the joint.
        if (i >= -16 && i <= 14) {
          for (const j of [line.length - 1, line.length - 2])
            kink = Math.max(kink, Math.abs(line[j - 8] - (line[j] + line[j - 16]) / 2));
        }
      }
      return { core, minWidth, maxWidth, kink, line };
    };
    const clips = {};
    for (const spec of data.catalog) {
      const rows = [],
        last = {};
      clips[spec.id] = rows;
      actor.play(spec.id, { loop: false, mix: 0 });
      for (let f = 0; f < Math.ceil(spec.total * 60); f++) {
        actor.update(f ? 1 / 60 : 0);
        const row = {};
        for (const k of [".r", ".l"]) {
          const { line, ...info } = probe(k);
          info.motion = last[k]
            ? Math.max(...line.slice(16, 66).map((x, j) => Math.abs(x - last[k][16 + j])))
            : 0;
          last[k] = line;
          row[k] = info;
        }
        rows.push(row);
      }
    }
    view.dispose();
    return clips;
  });
  const report = { frames: 0, clips: {} };
  for (const [id, rows] of Object.entries(result)) {
    const peaks = {};
    report.clips[id] = peaks;
    for (const [frame, row] of rows.entries()) {
      report.frames++;
      for (const [hand, limits] of Object.entries(row))
        for (const [metric, value] of Object.entries(limits)) {
          const other = peaks[metric]?.value;
          if (
            other == null ||
            (["core", "minWidth"].includes(metric) ? value < other : value > other)
          )
            peaks[metric] = { frame, hand, value };
        }
    }
  }
  writeFileSync(
    "checks/wrist-pixels.json",
    JSON.stringify({ ...report, framesByClip: result }, (_, n) =>
      typeof n === "number" ? +n.toFixed(4) : n,
    ),
  );
  console.log(report.frames, "poses", report.frames * 2, "wrist renders");
  assert.equal(report.frames, 2537);
  for (const [id, p] of Object.entries(report.clips)) {
    assert(p.core.value >= 250, id + " wrist coverage");
    assert(p.minWidth.value > 18 && p.maxWidth.value < 29, id + " wrist silhouette");
    assert(p.kink.value < 1.2, id + " sharp corner at wrist");
    assert(p.motion.value < 0.85, id + " wrist edge jumped");
  }
};
