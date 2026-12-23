const { execFileSync } = require("node:child_process"),
  fs = require("node:fs");
const { pts, face, body } = require("./offsets.json");
const byId = [...new Set(pts.map((p) => p.i))].map((i) => pts.filter((p) => p.i === i));
const [args] = process.argv.slice(2),
  {
    type = "eyes",
    variants,
    times,
    rect,
    cols,
    scale = 1,
    guides = false,
    out = "lab/sample.png",
  } = JSON.parse(args);
const bounds = type === "eyes" ? face : body;
const [w, h, x0, y0] = bounds;
const [x, y, ww, hh] = rect || [x0, y0, w, h];
const n = variants.length,
  dx = ww * n + 5,
  dy = hh + 4,
  W = cols * dx,
  H = dy * Math.ceil(times.length / cols);
const dst = Buffer.alloc(W * H * 3, 255);
function locate(i, t) {
  return pts.indexOf(byId[i].reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)));
}
for (const [k, v] of variants.entries()) {
  const input = fs.openSync("lab/" + type + "-" + v + ".rgb", "r"),
    pixels = Buffer.alloc(w * h * 3);
  for (const [j, [i, t]] of times.entries()) {
    const l = locate(i, t);
    fs.readSync(input, pixels, 0, pixels.length, l * pixels.length);
    for (let v = 0; v < hh; v++) {
      const a = 3 * ((y - y0 + v) * w + x - x0),
        b = 3 * ((Math.floor(j / cols) * dy + v) * W + (j % cols) * dx + k * ww);
      pixels.copy(dst, b, a, a + ww * 3);
      if (guides)
        for (let u = 0; u < ww; u++) {
          const p = b + u * 3;
          if (!((u + x) % 20) || !((v + y) % 20)) {
            dst[p] *= 0.82;
            dst[p + 1] = 177;
            dst[p + 2] = 200;
          }
        }
    }
  }
  fs.closeSync(input);
}
execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-s",
    W + "x" + H,
    "-i",
    "-",
    "-vf",
    "scale=" + Math.round(W * scale) + ":-1:flags=lanczos",
    "-frames:v",
    "1",
    "-y",
    out,
  ],
  { input: dst },
);
