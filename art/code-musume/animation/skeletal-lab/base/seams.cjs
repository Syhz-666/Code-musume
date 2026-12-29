// Draw adjacent hand views at precisely the same wrist pose. This measures
// changes from the angle switch alone, without including legitimate motion.
module.exports = async (p) => {
  const out = await p.evaluate(() => {
    const { a, data } = rig,
      sk = a.skeleton,
      cols = 3,
      side = 352,
      z = 4.5;
    const e = document.createElement("canvas");
    e.width = e.height = side;
    const view = poseView(e);
    const b = document.createElement("canvas");
    b.width = b.height = side;
    const g = b.getContext("2d", { willReadFrequently: true });
    function draw(pos) {
      const r = (pos.rotation * Math.PI) / 180;
      view.draw(a, { zoom: z, x: pos.x + Math.cos(r) * 15, y: pos.y + Math.sin(r) * 15 });
      g.clearRect(0, 0, side, side);
      g.drawImage(e, 0, 0);
      return g.getImageData(0, 0, side, side);
    }
    function compare(first, next) {
      const a = first.data,
        b = next.data;
      let area = 0,
        cap = 0,
        delta = 0,
        ax = 0,
        bx = 0,
        ay = 0,
        by = 0,
        sa = 0,
        sb = 0,
        tone = 0;
      const sq = [];
      for (let i = 0; i < a.length; i += 4) {
        const aa = a[i + 3] / 255,
          bb = b[i + 3] / 255;
        if (!aa && !bb) continue;
        const k = i >> 2,
          x = k % side,
          y = Math.floor(k / side);
        area += Math.max(aa, bb);
        delta += Math.abs(aa - bb);
        ax += x * aa;
        ay += y * aa;
        bx += x * bb;
        by += y * bb;
        sa += aa;
        sb += bb;
        tone +=
          (Math.min(aa, bb) *
            (Math.abs(a[i] - b[i]) +
              Math.abs(a[i + 1] - b[i + 1]) +
              Math.abs(a[i + 2] - b[i + 2]))) /
          765;
        if (aa < 0.5 === bb < 0.5) continue;
        const other = aa < 0.5 ? a : b;
        let near = 1e8;
        for (let d = 1; d <= 46 && d * d <= near; d++) {
          for (let t = -d; t <= d; t++) {
            if (
              other[i + 4 * (d * side + t) + 3] >= 128 ||
              other[i + 4 * (-d * side + t) + 3] >= 128 ||
              other[i + 4 * (t * side + d) + 3] >= 128 ||
              other[i + 4 * (t * side - d) + 3] >= 128
            )
              near = Math.min(near, d * d + t * t);
          }
        }
        sq.push(near);
      }
      sq.sort((a, b) => a - b);
      return {
        area: area / (z * z),
        difference: delta / area,
        tone: tone / area,
        shift: Math.hypot(ax / sa - bx / sb, ay / sa - by / sb) / z,
        p99: Math.sqrt(sq[Math.floor(sq.length * 0.99)] || 0) / z,
        max: Math.sqrt(sq.at(-1) || 0) / z,
      };
    }
    const records = [];
    for (const [id, spec] of data.catalog.entries()) {
      const anim = data.skeleton.animations.find((q) => q.id === spec.id);
      for (const key of ["hand.r", "hand.l"]) {
        const seq = anim.slots[key]?.attachment;
        if (!seq) continue;
        const slot = sk.slots.find((s) => s.data.name === key);
        for (let i = 1; i < seq.length; i++) {
          const { time, name } = seq[i],
            prev = seq[i - 1].name;
          a.play(spec.id, { loop: false, mix: 0 });
          a.update(time);
          const restore = sk.slots.map((s) => s.attachmentName);
          for (const s of sk.slots) if (s !== slot) s.attachmentName = null;
          const pose = a.bone("palm" + key.slice(-2));
          slot.attachmentName = prev;
          const before = draw(pose);
          slot.attachmentName = name;
          const after = draw(pose);
          for (const [j, s] of sk.slots.entries()) s.attachmentName = restore[j];
          records.push({ id: spec.id, time, prev, name, ...compare(before, after), before, after });
        }
      }
    }
    const worst = records.slice().sort((l, r) => r.difference - l.difference);
    const pics = [];
    for (const f of worst) {
      if (
        pics.some(
          (q) =>
            (q.name === f.prev && q.prev === f.name) || (q.name === f.name && q.prev === f.prev),
        )
      )
        continue;
      pics.push(f);
      if (pics.length === 9) break;
    }
    const board = document.createElement("canvas"),
      w = 216,
      h = 255;
    board.width = cols * 2 * w;
    board.height = Math.ceil(pics.length / cols) * h;
    const ctx = board.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#dce7f4";
    ctx.fillRect(0, 0, board.width, board.height);
    pics.forEach((f, i) => {
      const x = (i % cols) * w * 2,
        y = Math.floor(i / cols) * h;
      ctx.font = '16px "Segoe UI"';
      ctx.fillStyle = "#203953";
      ctx.fillText(
        f.id + "  " + f.prev + " > " + f.name + "  " + (f.difference * 100).toFixed(1) + "%",
        x + 8,
        y + 26,
      );
      g.putImageData(f.before, 0, 0);
      ctx.drawImage(b, x, y + 32, w, w);
      g.putImageData(f.after, 0, 0);
      ctx.drawImage(b, x + w, y + 32, w, w);
    });
    return {
      image: board.toDataURL().split(",")[1],
      tests: worst.map(({ before, after, ...v }) => v),
    };
  });
  const { writeFileSync: write } = require("node:fs");
  write("review/switch.png", Buffer.from(out.image, "base64"));
  write(
    "checks/angles.json",
    JSON.stringify(out.tests, (k, v) => (typeof v === "number" ? +v.toFixed(6) : v), 2),
  );
  const tests = out.tests;
  const assert = require("node:assert/strict");
  assert(tests.length > 0);
  for (const sample of tests) {
    assert(sample.area > 240, "missing hand " + sample.name);
    assert(
      sample.shift < 0.45 && sample.max < 1.4 && sample.difference < 0.049,
      "inconsistent angular views " + sample.prev + " -> " + sample.name,
    );
  }
  const worst = (key) => Math.max(...tests.map((t) => t[key])).toFixed(4);
  console.log(
    tests.length,
    "views | alpha difference",
    worst("difference"),
    "| center",
    worst("shift"),
    "| p99",
    worst("p99"),
    "| max",
    worst("max"),
    "| color",
    worst("tone"),
  );
  console.log(
    tests
      .slice(0, 9)
      .map((t) => t.prev + " / " + t.name + " " + (100 * t.difference).toFixed(1) + "%")
      .join(", "),
  );
};
