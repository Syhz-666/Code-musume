// Measure lip ink in HIGH resolution PNGs and in the rendered mesh at all
// source exposures. The chin-resting hand is just below the mouth, so only
// sample its upper background there. Nothing reads the jaw control curves.
import assert from "node:assert/strict";
import fs from "node:fs";

const {
  pts,
  face: [w, h, x0, y0],
} = JSON.parse(fs.readFileSync("lab/offsets.json"));
function lips(p, i) {
  const cols = [];
  for (let x = 149; x <= 188; x++) {
    let a = 0,
      c = 0,
      d = 0;
    const lum = (y) => {
      const j = 3 * ((y - y0) * w + x - x0);
      return p[j] * 0.23 + p[j + 1] * 0.55 + p[j + 2] * 0.22;
    };
    const bg = median(
      (i === 1
        ? [245, 246, 247, 248, 249]
        : [244, 245, 246, 247, 248, 276, 277, 278, 279, 280, 281]
      ).map(lum),
    );
    for (let y = 250; y <= (i === 1 ? 265 : 275); y++) {
      const v = Math.max(0, bg - lum(y) - 9);
      a += v;
      c += v * (y + 0.5);
      d += v * (y + 0.5) ** 2;
    }
    if (a > 17)
      cols.push({ x: x + 0.5, a, y: c / a, dy: Math.sqrt(Math.max(0, d / a - (c / a) ** 2)) });
  }
  const avg = (l, key) => l.reduce((v, p) => v + p.a * p[key], 0) / l.reduce((v, p) => v + p.a, 0);
  const sum = cols.reduce((n, p) => n + p.a, 0);
  const q = (t) => {
    let v = 0;
    for (const p of cols) {
      v += p.a;
      if (v >= sum * t) return p.x;
    }
    return NaN;
  };
  const start = q(0.04),
    end = q(0.96);
  const between = (a, b) =>
    cols.filter((p) => p.x >= start + (end - start) * a && p.x <= start + (end - start) * b);
  const l = avg(between(0, 0.22), "y"),
    m = avg(between(0.3, 0.7), "y"),
    r = avg(between(0.78, 1), "y");
  return {
    x: avg(cols, "x"),
    y: avg(cols, "y"),
    w: end - start + 1,
    curl: m - (l + r) / 2,
    depth: avg(between(0.3, 0.7), "dy"),
    ink: sum / Math.max(1, cols.length),
  };
}
function collect(name) {
  const fd = fs.openSync("lab/eyes-" + name + ".rgb", "r"),
    rgb = Buffer.alloc(w * h * 3);
  const out = pts.map((s, n) => {
    if (fs.readSync(fd, rgb, 0, rgb.length, n * rgb.length) !== rgb.length)
      throw Error("incomplete record");
    return lips(rgb, s.i);
  });
  fs.closeSync(fd);
  return out;
}

function median(ns) {
  const clean = ns.filter(Number.isFinite).sort((a, b) => a - b);
  return clean[Math.floor(clean.length / 2)];
}
const raw = collect("reference"),
  rig = collect(19);
const ids = Object.keys(JSON.parse(fs.readFileSync("source/measurements.json")));
const holds = [
  [0, 9],
  [1.25, 6.25],
  [0.75, 4.41],
  [0.85, 4.38],
  [0.32, 2.25],
  [0.91, 1.55],
  [1, 4.88],
  [0.71, 4.5],
];
const result = { samples: pts.length, units: "drawing pixels, head-local", clips: {} };
assert.equal(pts.length, 1072);
for (const [i, [from, to]] of holds.entries()) {
  const id = ids[i];
  const sample = pts.flatMap((s, k) => (s.i === i ? [k] : []));
  const stable = sample.filter((k) => pts[k].t >= from && pts[k].t < to);
  const measure = (frames) =>
    Object.fromEntries(
      Object.keys(frames[0]).map((key) => [key, median(stable.map((k) => frames[k][key]))]),
    );
  const source = measure(raw),
    rendered = measure(rig);
  for (const [key, max] of Object.entries({ x: 1, y: 1, w: 1.5, curl: 0.5, depth: 0.6 })) {
    assert(Math.abs(source[key] - rendered[key]) <= max, id + " lip " + key + " mismatch");
  }
  // A genuine open smile has both thickness and high total ink. A single
  // noisy dark pixel on a nearly closed lip can have high variance alone.
  const open = (frames) =>
    sample.filter((k) => frames[k].depth > 2.2 && frames[k].ink > 400).map((k) => pts[k].t);
  const a = open(raw),
    b = open(rig);
  assert.equal(a.length > 0, id === "done", id + " unexpected source smile");
  assert.deepEqual(b, a, id + " opening or closing at the wrong PNG exposure");
  result.clips[id] = { source, rendered, samples: sample.length, open: a.length };
  if (id === "done") {
    // The plateau alone misses a mouth that is frozen until the jaw
    // opens. Test the lead, the open smile and the recovery separately.
    const path = sample.map((k) => ({
      t: pts[k].t,
      dy: Math.abs(raw[k].y - rig[k].y),
      dx: Math.abs(raw[k].x - rig[k].x),
    }));
    assert.equal(path.length, 61);
    const mean = (samples, axis) => samples.reduce((v, p) => v + p[axis], 0) / samples.length;
    const lead = path.filter((p) => p.t < a[0]),
      recovery = path.filter((p) => p.t > a.at(-1));
    const errors = {
      meanY: mean(path, "dy"),
      meanX: mean(path, "dx"),
      leadY: mean(lead, "dy"),
      recoveryY: mean(recovery, "dy"),
      maxY: Math.max(...path.map((p) => p.dy)),
    };
    assert(
      errors.meanX < 0.65 && errors.meanY < 0.47 && errors.maxY < 1.5,
      "lip path out of register",
    );
    assert(errors.leadY < 0.65 && errors.recoveryY < 0.65, "lip does not follow the nod");
    result.clips[id].errors = errors;
  }
  console.log(id, sample.length, "lip width", source.w, rendered.w, "open", a.length);
}
fs.writeFileSync("checks/mouth.json", JSON.stringify(result, null, 2));
