// Outer edge at three heights. The back locks are longer in the tank-top
// drawing, so compare the change since rest. Ignore covered silhouettes.
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from "node:fs";

const {
  pts,
  body: [w, h, x0, y0],
} = JSON.parse(readFileSync("lab/offsets.json"));
const med = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];
const tag = process.argv[2] || "reference";
const fd = openSync("lab/action-" + tag + ".rgb", "r"),
  frame = Buffer.alloc(3 * w * h);
const analyses = Array.from({ length: 8 }, () => []);
for (const [n, { i, t }] of pts.entries()) {
  readSync(fd, frame, 0, frame.length, n * frame.length);
  const sides = [286, 331, 377].flatMap((y) =>
    [-1, 1].map((s) => {
      const groups = [];
      for (let j = -6; j <= 6; j++) {
        let valid = 0;
        for (let q = 193; q > 75; q--) {
          const pos = 3 * (166 + q * s - x0 + (y + j - y0) * w),
            r = frame[pos],
            g = frame[pos + 1],
            b = frame[pos + 2];
          const d = Math.abs(r - 224) + Math.abs(g - 235) + Math.abs(b - 247);
          const isHair = d > 6 && b > 110 && b >= r - 3;
          if (isHair) valid++;
          else valid = 0;
          if (valid === 2) {
            groups.push(166 + (q + 1) * s);
            break;
          }
        }
      }
      return groups.length > 6 ? med(groups) : null;
    }),
  );
  const tips = [-1, 1].map((s) => {
    const q = [];
    for (let j = 76; j <= 186; j++) {
      const x = 166 + s * j - x0;
      for (let y = 494; y > 372; y--) {
        const pos = 3 * (x + (y - y0) * w),
          r = frame[pos],
          g = frame[pos + 1],
          b = frame[pos + 2];
        if (
          Math.abs(r - 224) + Math.abs(g - 235) + Math.abs(b - 247) > 18 &&
          b >= r + 26 &&
          b > g + 6 &&
          b > 138
        ) {
          q.push(y);
          break;
        }
      }
    }
    return q.length >= 8
      ? q.toSorted((a, b) => b - a)[Math.min(6, Math.floor(q.length * 0.09))]
      : null;
  });
  analyses[i].push([t, ...sides, ...tips]);
}
closeSync(fd);
writeFileSync("lab/locks-" + tag + ".json", JSON.stringify(analyses));
