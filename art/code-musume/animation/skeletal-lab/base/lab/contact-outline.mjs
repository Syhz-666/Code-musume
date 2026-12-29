// Jaw-aligned contour of the fingertip pads and folded knuckles.
// ASCII for inspection on the drawing grid. No pixels enter the animation.
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from "node:fs";

const get = (n) => JSON.parse(readFileSync("lab/" + n + ".json"));
const {
  pts,
  body: [w, h, x0, y0],
} = get("offsets");
const exp = pts.map((q, n) => ({ ...q, n })).filter((p) => p.i === 1 && p.t >= 1.15 && p.t <= 6.32);
const rows = [],
  report = {};
const median = (a) => a.toSorted((a, b) => a - b)[a.length >> 1];
for (const key of ["reference", 13, 14]) {
  const fd = openSync("lab/action-" + key + ".rgb", "r"),
    image = Buffer.alloc(w * h * 3);
  const poses = key === "reference" ? null : get("joints-" + key)[1];
  const frames = [];
  for (const {
    t,
    q: [u, v, r],
    n,
  } of exp) {
    const [ox, oy, D] = poses
      ? poses[Math.round(t * 120)].head
      : [166 + 3.82 * u, 213 + 3.82 * v, (r * 180) / Math.PI];
    const C = Math.cos((D * Math.PI) / 180),
      S = Math.sin((D * Math.PI) / 180);
    readSync(fd, image, 0, image.length, n * image.length);
    const val = (u, v) => {
      const px = ox + (u - 166) * C - (v - 213) * S - x0 - 0.5,
        py = oy + (u - 166) * S + (v - 213) * C - y0 - 0.5;
      const x = Math.floor(px),
        y = Math.floor(py),
        fx = px - x,
        fy = py - y;
      const l = (a, b) => {
        const i = 3 * (a + w * b);
        return 0.55 * image[i] + 0.45 * image[i + 1];
      };
      return (
        (1 - fy) * ((1 - fx) * l(x, y) + fx * l(x + 1, y)) +
        fy * ((1 - fx) * l(x, y + 1) + fx * l(x + 1, y + 1))
      );
    };
    frames.push({
      t,
      val: Array.from({ length: 54 }, (_, y) =>
        Array.from({ length: 67 }, (_, x) => val(120 + x, 265 + y)),
      ),
    });
  }
  closeSync(fd);
  const arr = frames[0].val.map((line, j) =>
    line.map((_, k) => median(frames.map((m) => m.val[j][k]))),
  );
  rows.push(
    arr.map((line) =>
      line
        .map((x) =>
          x < 132 ? "#" : x < 165 ? "X" : x < 187 ? "*" : x < 203 ? "+" : x < 211 ? "." : " ",
        )
        .join(""),
    ),
  );
  const inside = (x, y) => arr[y - 265][x - 120] < 202;
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  // Avoid the jaw at the bottom and the neck line to the right.
  const scan = (xs, ys) => ys.flatMap((y) => xs.filter((x) => inside(x, y)).map((x) => [x, y]));
  const thumb = scan(range(128, 142), range(266, 283));
  const index = scan(range(151, 183), range(272, 283));
  const outline = range(293, 307).map(
    (y) =>
      range(153, 175)
        .filter((x) => inside(x, y))
        .at(-1) ?? null,
  );
  report[key] = {
    samples: exp.length,
    thumbTop: Math.min(...thumb.map((p) => p[1])),
    indexEnd: Math.max(...index.map((p) => p[0])),
    foldedEdge: outline,
  };
}
// Compare the contour of the skin, separately from the joint endpoints.
const original = report.reference;
for (const [key, q] of Object.entries(report)) {
  const e = q.foldedEdge.flatMap((x, n) =>
    x != null && original.foldedEdge[n] != null ? [Math.abs(x - original.foldedEdge[n])] : [],
  );
  q.knuckleSamples = e.length;
  q.knuckleMAE = e.length ? e.reduce((v, x) => v + x, 0) / e.length : null;
  console.log(key, q.thumbTop, q.indexEnd, q.foldedEdge.join(","), q.knuckleMAE);
}
writeFileSync("checks/jaw-profile.json", JSON.stringify(report, null, 2));
if (process.argv.includes("--show"))
  for (let i = 0; i < 51; i++) console.log(265 + i, rows[0][i] + "  |  " + rows[2][i]);
