const { execFileSync } = require("node:child_process"),
  fs = require("node:fs");
const source = require("../project-frames.cjs");
function outline(im, w, h, x0, scale, top) {
  const quantile = (arr, f) => arr.sort((a, b) => a - b)[Math.round((arr.length - 1) * f)] || 0;
  const edge = (x, y) => {
    const i = 4 * (Math.round(y + top) * w + Math.round(x0 + x * scale));
    return im[i + 3] > 130 && im[i + 2] > im[i] + 3 && im[i + 2] > im[i + 1] && im[i + 2] > 130;
  };
  const ends = [-1, 1].map((s) => {
    const pts = [];
    for (let dx = 68; dx < 186; dx++) {
      const x = 200 + dx * s;
      for (let y = 480; y >= 300; y--)
        if (edge(x, y)) {
          pts.push(y);
          break;
        }
    }
    return quantile(pts, 0.97);
  });
  const sides = [295, 346, 388].flatMap((y) =>
    [-1, 1].map((s) => {
      const pts = [];
      for (let v = y - 7; v <= y + 7; v++)
        for (let dx = 193; dx >= 80; dx--)
          if (edge(200 + dx * s, v)) {
            pts.push(200 + dx * s);
            break;
          }
      return quantile(pts, 0.5);
    }),
  );
  return [...sides, ...ends];
}
const get = (i, t) => {
  const q = source(i, t).sort((a, b) => b.f - a.f)[0],
    file = source.path(...q.tag.split("/").map(Number));
  const data = fs.readFileSync(file),
    w = data.readUInt32BE(16),
    h = data.readUInt32BE(20);
  const pixels = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
    { maxBuffer: 6e6 },
  );
  const [sx, x, y] = q.registration;
  return outline(pixels, w, h, ((44 - x) * w) / sx, (105 * w) / (400 * sx), ((8 - y) * 768) / 201);
};
const base = get(0, 0),
  indices = [
    [0, 1, 1.8, 2.55, 2.98, 3.45, 3.82, 4.16, 4.7, 5.25, 6, 6.9, 7.66, 8.25, 9.2],
    [0.8, 1.13, 2, 5.5, 6.46],
    [0.37, 0.65, 2.55],
    [0.4, 1.14, 2.3, 3.7],
    [0.62, 1.15, 1.73, 2.24],
    [0.27, 0.54, 0.83, 1.45, 1.72, 2.13],
    [0.58, 1.4],
    [0.57, 1.42, 2.1, 3.2, 4.2],
  ];
console.log("Base", base);
for (const [i, ts] of indices.entries()) {
  console.log(i, source.names[i]);
  for (const t of ts)
    console.log(
      t,
      get(i, t)
        .map((v, j) => v - base[j])
        .join(" "),
    );
}
