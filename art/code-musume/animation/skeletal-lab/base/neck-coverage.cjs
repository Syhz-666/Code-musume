// Inspect the actual rasterized layers in bind-space. The face and the
// neck are drawn separately. Hair, wrists, and hands must not hide gaps.
const fs = require("node:fs"),
  assert = require("node:assert/strict");
module.exports = async (p) => {
  const file = "../base-v13/checks/character.json";
  const ref = JSON.parse(fs.readFileSync("source/body-tracks.json"));
  const check = async (v13) =>
    p.evaluate(
      async ({ v13, ref }) => {
        const actor = v13 ? await RigPlayer.loadCharacter(JSON.parse(v13)) : rig.a;
        const el = document.createElement("canvas");
        el.width = 296;
        el.height = 172;
        const view = poseView(el),
          gl = el.getContext("webgl2");
        const { width: w, height: h } = el,
          z = 2,
          cx = w / 2,
          y0 = 303 - h / (2 * z);
        const neck = new Uint8Array(w * h * 4),
          head = new Uint8Array(w * h * 4);
        const median = (a) => a.sort((a, b) => a - b)[Math.floor(a.length * 0.5)];
        const stat = (a) => ({
          min: Math.min(...a),
          max: Math.max(...a),
          rms: Math.sqrt(a.reduce((sum, d) => sum + d * d, 0) / a.length),
        });
        const get = (a, x, y) => a[((h - 1 - y) * w + x) * 4 + 3];
        const render = (buffer, enabled) => {
          const mute = [];
          for (const slot of actor.skeleton.slots)
            if (!enabled.test(slot.data.name)) {
              mute.push([slot, slot.attachmentName]);
              slot.attachmentName = null;
            }
          view.draw(actor, { x: 0, y: 729 - 303, zoom: z });
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
          for (const [s, name] of mute) s.attachmentName = name;
        };
        const all = {};
        const board = document.createElement("canvas");
        board.width = w * 3;
        board.height = h * 8;
        const g = board.getContext("2d");
        g.fillStyle = "#263c55";
        g.fillRect(0, 0, board.width, board.height);
        const copy = (x, y, enabled) => {
          const mute = [];
          for (const slot of actor.skeleton.slots)
            if (!enabled.test(slot.data.name)) {
              mute.push([slot, slot.attachmentName]);
              slot.attachmentName = null;
            }
          view.draw(actor, { x: 0, y: 729 - 303, zoom: z });
          g.drawImage(el, x, y);
          for (const [s, name] of mute) s.attachmentName = name;
        };
        const measure = () => {
          render(neck, /^(neck|top|upper\.)/);
          render(head, /^head-face$/);
          const origin = Math.round(cx + actor.bone("neck").x * z);
          let gap = 0,
            overlap = Infinity;
          const jaw = [],
            shoulder = [];
          for (let x = origin - 12; x <= origin + 12; x++) {
            let y = h - 1,
              start = 0;
            while (y >= 0 && get(head, x, y) < 128) y--;
            while (start < h && get(neck, x, start) < 128) start++;
            overlap = Math.min(overlap, (y - start + 1) / z);
            for (let j = Math.max(0, y + 1); j < h; j++) if (get(neck, x, j) < 244) gap++;
            jaw.push(y0 + (y + 0.5) / z);
          }
          for (const sign of [-1, 1]) {
            const edge = [];
            for (let i = 40 * z; i <= 47 * z; i++) {
              let y = 0;
              while (y < h && get(neck, origin + i * sign, y) < 128) y++;
              edge.push(y0 + (y - 0.5) / z);
            }
            shoulder.push(median(edge));
          }
          const chin = median(jaw),
            line = (shoulder[1] + shoulder[0]) / 2;
          return { chin, line, gap, overlap, visible: line - chin, shoulder };
        };
        for (const s of actor.data.catalog) {
          actor.play(s.id, { loop: false, mix: 0 });
          const frames = ref[s.id].map((row) => {
            actor.update(Math.max(0, row.t - actor.time));
            return measure();
          });
          const base = frames[0],
            offsets = [],
            difference = [],
            referenceSamples = [];
          for (const [i, p] of frames.entries()) {
            const r = ref[s.id][i];
            for (const [k, name] of ["LS", "RS"].entries()) {
              if (r[name][2] < 0.7) continue;
              offsets.push(p.shoulder[k] - base.shoulder[k] - r[name][1]);
              if (r.chin[2] < 0.7) continue;
              const dy = p.chin - base.chin - (p.shoulder[k] - base.shoulder[k]);
              difference.push(dy - (r.chin[1] - r[name][1]));
              referenceSamples.push(r.t);
            }
          }
          // Full-rate render between the source exposures, including the held
          // problem pose. Sample exactly the same times as the 60 fps files.
          const video = [];
          if (!v13) {
            actor.play(s.id, { loop: false, mix: 0 });
            const n = Math.round(s.total * 60);
            for (let j = 0; j < n; j++) {
              actor.update(Math.max(0, (j * s.total) / n - actor.time));
              video.push(measure());
            }
          }
          const every = [...frames, ...video];
          const worst = (fn) => frames.map(fn).indexOf(Math.min(...frames.map(fn)));
          const row = actor.data.catalog.indexOf(s);
          for (const [j, index] of [
            worst((p) => p.visible),
            worst((p) => -p.visible),
            worst((p) => p.overlap),
          ].entries()) {
            actor.play(s.id, { loop: false, mix: 0 });
            actor.update(ref[s.id][index].t);
            copy(j * w, row * h, /^(neck|top|upper\.|head-face|face-base|lip-|inner-lip)/);
            g.fillStyle = "#183353d9";
            g.fillRect(j * w, row * h, 78, 22);
            g.fillStyle = "#f4faff";
            g.font = '12px "Segoe UI"';
            g.fillText(
              "0" + (row + 1) + "   " + ref[s.id][index].t.toFixed(2) + " s",
              j * w + 6,
              row * h + 15,
            );
          }
          all[s.id] = {
            count: frames.length,
            encoded: video.length,
            exposed: every.reduce((n, q) => n + q.gap, 0),
            minOverlap: Math.min(...every.map((p) => p.overlap)),
            thinnest: ref[s.id][worst((p) => p.overlap)].t,
            visible: stat(every.map((p) => p.visible)),
            narrowest: ref[s.id][worst((p) => p.visible)].t,
            shoulder: stat(offsets),
            relative: stat(difference),
            matchedShoulders: offsets.length,
            matchedPairs: referenceSamples.length,
          };
        }
        view.dispose();
        return { all, sheet: board.toDataURL().split(",")[1] };
      },
      { v13, ref },
    );
  const save = ({ all, sheet }, tag) => {
    fs.writeFileSync("checks/neck-" + tag + ".png", Buffer.from(sheet, "base64"));
    return all;
  };
  const current = save(await check(null), "current");
  const prior = fs.existsSync(file)
    ? save(await check(fs.readFileSync(file, "utf8")), "prior")
    : null;
  fs.writeFileSync(
    "checks/neck-coverage.json",
    JSON.stringify({ prior, current }, (k, v) => (typeof v === "number" ? +v.toFixed(5) : v), 2),
  );
  for (const [id, d] of Object.entries(current)) {
    const v = prior?.[id],
      num = (x) => x?.toFixed(2);
    console.log(
      id,
      d.count,
      d.encoded,
      "gap",
      d.exposed,
      "overlap",
      d.minOverlap,
      "visible",
      v?.visible.min,
      v?.visible.max,
      "->",
      d.visible.min,
      d.visible.max,
      "shoulder RMS",
      num(v?.shoulder.rms),
      num(d.shoulder.rms),
      "chin to shoulder RMS",
      num(v?.relative.rms),
      num(d.relative.rms),
    );
  }
  for (const [id, d] of Object.entries(current)) {
    assert(d.matchedPairs >= 24, id + " insufficient reference landmarks");
    assert(d.shoulder.rms < 1 && d.relative.rms < 1.6, id + " relative tracking failed");
    assert.equal(d.exposed, 0, id + " gap between jaw and shoulder");
    assert(d.minOverlap >= 3, id + " insufficient skin under chin");
    assert(d.visible.min > 6 && d.visible.max < 35, id + " collapsed / stretched neck");
  }
};
