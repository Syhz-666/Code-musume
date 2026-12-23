import { closeSync, openSync, readFileSync as read, readSync, writeFileSync } from "node:fs";

const {
  body: [w, h, x0, y0],
  pts,
} = JSON.parse(read("lab/offsets.json"));
const fd = openSync("lab/action-reference.rgb", "r"),
  buf = Buffer.alloc(w * h * 3);
const results = [];
for (const [n, { i, index, t }] of pts.entries()) {
  if (i !== 2 || t < 0.56 || t > 4.56) continue;
  readSync(fd, buf, 0, buf.length, n * buf.length);
  const points = [[], []];
  for (let y = 384; y <= 451; y++)
    for (let x = 88; x <= 244; x++) {
      if (Math.abs(x - 166) < 13 || (y > 442 && (x < 106 || x > 223))) continue;
      const j = 3 * (x - x0 + (y - y0) * w),
        r = buf[j],
        g = buf[j + 1],
        b = buf[j + 2];
      // Isolate warm hand skin from the salmon cuff and white buttons.
      if (r >= 232 && g > 222 && b >= 208 && r - g < 23 && r - b >= 6 && g - b > 3 && g - b < 24)
        points[x < 166 ? 0 : 1].push([x, y]);
    }
  const stats = points.map((arr) => {
    const quant = (j, frac) =>
      arr.map((p) => p[j]).sort((a, b) => a - b)[Math.floor(frac * arr.length)];
    return [0, 1]
      .map((j) => arr.reduce((n, p) => n + p[j], 0) / arr.length)
      .concat(quant(1, 0.9), arr.length);
  });
  results.push([t, ...stats.flat()]);
}
closeSync(fd);
writeFileSync(
  "source/typing.json",
  JSON.stringify(results, (k, v) => (typeof v === "number" ? +v.toFixed(4) : v)),
);
