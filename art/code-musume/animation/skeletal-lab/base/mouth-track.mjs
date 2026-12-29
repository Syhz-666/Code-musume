// Closed mouths have very little ink in a 192x208 sprite. Read their
// actual width at 5x scale on the high-resolution diagnostic video.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync as read, writeFileSync as write } from "node:fs";

const { catalog } = JSON.parse(read("checks/character.json"));
const result = {};
let base = 0;
for (const row of catalog) {
  const count = Math.round(row.total * 60);
  if (row.id === "error" || row.id === "sleeping") {
    const buf = execFileSync(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-ss",
        (base / 60).toFixed(6),
        "-i",
        "inspection.mp4",
        "-filter_complex",
        "[0:v]split[i][j];[i]crop=96:76:172:264[l];[j]crop=96:76:592:264[r];[l][r]hstack,format=gray",
        "-frames:v",
        String(count),
        "-f",
        "rawvideo",
        "-",
      ],
      { maxBuffer: 12e6 },
    );
    assert.equal(buf.length, count * 76 * 192);
    const frame = (n, r) => {
      const cols = [];
      for (let x = 14; x < 79; x++) {
        let dark = 0,
          y = 0;
        const lum = (j) => buf[(n * 76 + j) * 192 + r * 96 + x];
        const median = Array.from({ length: 39 }, (_, k) => lum(15 + k)).sort((a, b) => a - b)[19];
        for (let j = 15; j <= 55; j++) {
          const weight = Math.max(0, median - 6 - lum(j));
          dark += weight;
          y += weight * j;
        }
        if (dark > 13) cols.push({ x, y: y / dark, dark });
      }
      const total = cols.reduce((s, c) => s + c.dark, 0);
      const q = (t) => {
        let a = 0;
        for (const c of cols) {
          a += c.dark;
          if (a > total * t) return c.x;
        }
        return 0;
      };
      const lo = q(0.045),
        hi = q(0.955);
      const part = (s, t) => {
        let y = 0,
          area = 0;
        for (const c of cols)
          if (c.x >= lo + (hi - lo) * s && c.x <= lo + (hi - lo) * t) {
            area += c.dark;
            y += c.y * c.dark;
          }
        return area ? y / area : null;
      };
      const l = part(0, 0.22),
        m = part(0.34, 0.66),
        h = part(0.78, 1);
      return [
        hi - lo + 1,
        l && m && h ? +(m - (l + h) * 0.5).toFixed(2) : null,
        h && l ? +(h - l).toFixed(2) : null,
      ];
    };
    const trace = Array.from({ length: count }, (_, n) => ({
      t: +((n * row.total) / count).toFixed(4),
      original: frame(n, 0),
      rig: frame(n, 1),
    }));
    // Halfway between the relaxed and sustained widths, separately
    // calibrated for the brush thickness in each illustration.
    const edge = (k) => {
      const plateau = trace
        .filter((p) => p.t >= row.enter && p.t < row.enter + row.hold)
        .map((p) => p[k][0])
        .sort((a, b) => a - b);
      const threshold = (trace[0][k][0] + plateau[plateau.length >> 1]) * 0.5;
      const short = trace.filter((p) => p[k][0] < threshold);
      assert(short.length > 0.5 * count);
      return [short[0].t, short.at(-1).t];
    };
    const avg = (k) => {
      const valid = trace.filter((a) => a.original[k] !== null && a.rig[k] !== null);
      assert(valid.length > count * 0.87, "mouth ink coverage");
      return valid.reduce((n, a) => n + Math.abs(a.original[k] - a.rig[k]), 0) / valid.length;
    };
    const brief = {
      startEndOriginal: edge("original"),
      startEndRig: edge("rig"),
      widthPixels: avg(0) / 5,
      bendPixels: avg(1) / 5,
      tiltPixels: avg(2) / 5,
    };
    result[row.id] = { ...brief, trace };
    console.log(row.id, brief);
  }
  base += count;
}
write("checks/mouth.json", JSON.stringify(result, null, 2));
for (const [id, r] of Object.entries(result)) {
  const delta = Math.max(...r.startEndRig.map((v, i) => Math.abs(v - r.startEndOriginal[i])));
  assert(delta < (id === "error" ? 0.05 : 0.13), id + " lip timing");
  assert(r.widthPixels < 0.55 && r.bendPixels < 0.2 && r.tiltPixels < 0.3, id + " lip geometry");
}
