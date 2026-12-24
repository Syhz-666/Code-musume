// The seam can be sealed but still off centre. Measure the painted silhouette
// after skinning. Hide the hair, shirt trim and hands for the registration pass.
const { writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
module.exports = async (page) => {
  const { frontPoint } = await import("../head-space.mjs");
  // Follow the narrow lock at the viewer's left temple. Read the final
  // composition, so an opaque layer behind the front hair also fails.
  const markers = [
    [35, 174],
    [37.5, 162.5],
    [33.5, 181.5],
    [32, 189.5],
    [30.5, 175.5],
    [40.5, 175.5],
  ];
  const result = await page.evaluate(
    (temple) => {
      const { data, actor: a } = window.lab;
      const z = 4,
        w = 720,
        h = 304,
        origin = 242;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const view = poseView(canvas),
        gl = canvas.getContext("webgl2");
      const pixels = new Uint8Array(w * h * 4);
      const draw = (re) => {
        const saved = [];
        for (const slot of a.skeleton.slots) {
          if (re.test(slot.data.name)) continue;
          saved.push([slot, slot.attachmentName]);
          slot.attachmentName = null;
        }
        view.draw(a, { x: 0, y: 729 - origin - h / (2 * z), zoom: z });
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        for (const [s, n] of saved) s.attachmentName = n;
      };
      const alpha = (x, y) => pixels[4 * ((h - 1 - y) * w + x) + 3];
      const span = (y) => {
        let l = w / 2,
          r = w / 2;
        if (alpha(l, y) < 127) throw Error("no central coverage at " + y);
        while (l > 0 && alpha(l - 1, y) >= 127) l--;
        while (r < w - 1 && alpha(r + 1, y) >= 127) r++;
        return { mid: (l + r + 1 - w) / (2 * z), width: (r - l + 1) / z };
      };
      const checkTemple = (p, angle) => {
        const c = Math.cos(angle),
          s = Math.sin(angle);
        const [[cx, cy], ...rest] = temple.map(([x, y]) => [
          p.x + c * (x - 166) + s * (y - 213),
          p.y + s * (x - 166) - c * (y - 213),
        ]);
        view.draw(a, { x: cx, y: cy, zoom: z });
        const side = 144;
        gl.readPixels(
          (w - side) / 2,
          (h - side) / 2,
          side,
          side,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        );
        const values = [[cx, cy], ...rest].map(([x, y]) => {
          const col = Math.floor((x - cx) * z + side / 2);
          const row = Math.floor((y - cy) * z + side / 2);
          return pixels[(row * side + col) * 4 + 3];
        });
        return { gap: Math.max(...values.slice(0, 4)), strand: Math.min(...values.slice(4)) };
      };
      const results = { jaw: [], neck: [], clips: {} };
      a.skeleton.setToSetupPose();
      a.skeleton.updateWorldTransform();
      draw(/^head-face$/);
      for (let y = 264; y <= 291; y++) results.jaw.push({ y, ...span((y - origin) * z - 1) });
      draw(/^(neck|top)$/);
      for (let y = 286; y <= 302; y++) results.neck.push({ y, ...span((y - origin) * z - 1) });
      // Use the actual projected chin for height. Lateral alignment is to
      // the base of the cranium, not the slanted nose-to-chin vector. Also
      // test the full band down to the collar in neck-coverage.cjs.
      for (const spec of data.catalog) {
        a.play(spec.id, { mix: 0, loop: false });
        a.update(0);
        const samples = [];
        for (let f = 0; f < Math.ceil(spec.total * 60); f++) {
          if (f) a.update(1 / 60);
          const p = a.bone("expression"),
            angle = (p.rotation * Math.PI) / 180;
          const skull = a.bone("crown"),
            roll = (skull.rotation * Math.PI) / 180;
          const bx = skull.x + 78 * Math.sin(roll),
            by = 729 - p.y + 78 * Math.cos(angle);
          draw(/^(neck|top)$/);
          const y = Math.floor((by + 1 - origin) * z);
          const { mid, width } = span(y);
          samples.push({ t: f / 60, offset: mid - bx, width, ...checkTemple(p, angle) });
        }
        const worst = samples.reduce((m, s) => (Math.abs(s.offset) > Math.abs(m.offset) ? s : m));
        results.clips[spec.id] = {
          frames: samples.length,
          worst,
          maxGapAlpha: Math.max(...samples.map((s) => s.gap)),
          minStrandAlpha: Math.min(...samples.map((s) => s.strand)),
          rms: Math.sqrt(samples.reduce((v, s) => v + s.offset * s.offset, 0) / samples.length),
        };
      }
      view.dispose();
      return results;
    },
    markers.map(([x, y]) => frontPoint(x, y)),
  );
  const formatted = JSON.stringify(
    result,
    (k, v) => (typeof v === "number" ? +v.toFixed(4) : v),
    2,
  );
  writeFileSync("checks/face-balance.json", formatted);
  for (const key of ["jaw", "neck"])
    console.log(key, result[key].map((p) => p.y + "=" + p.mid).join(" "));
  for (const [key, s] of Object.entries(result.clips))
    console.log(
      key,
      s.frames,
      "peak",
      s.worst.offset.toFixed(3),
      "at",
      s.worst.t.toFixed(3),
      "rms",
      s.rms.toFixed(3),
    );
  assert(
    result.neck.every((p) => Math.abs(p.mid) <= 0.5),
    "neck off axis in rest pose",
  );
  assert(
    result.jaw.every((p) => Math.abs(p.mid) <= 1),
    "jaw off axis in rest pose",
  );
  for (const [key, s] of Object.entries(result.clips)) {
    assert(Math.abs(s.worst.offset) < 1.25, key + " neck/head offset");
    assert(s.maxGapAlpha < 32, key + " temple gap obscured: " + s.maxGapAlpha);
    assert(s.minStrandAlpha > 190, key + " temple strand missing: " + s.minStrandAlpha);
  }
};
