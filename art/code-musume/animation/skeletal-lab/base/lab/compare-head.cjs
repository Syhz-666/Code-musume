// Compare high-resolution registered PNG exposures with the live mesh,
// using the same head-local camera as eye-signals. The wide-shot comparison
// remains in the fixed camera (capture.cjs png and the interactive viewer).
const { openSync, readSync, closeSync, readFileSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
module.exports = async (p) => {
  const {
    pts,
    face: [w, h],
  } = JSON.parse(readFileSync("lab/offsets.json"));
  const rows = [
    [0, 0, "陪着你 · 起始"],
    [0, 3.625, "陪着你 · 笑眼"],
    [1, 3.16667, "思考中 · 托腮抬眼"],
    [1, 4.75, "思考中 · 半眨眼"],
    [2, 1.75, "干活中 · 低头"],
    [3, 1.50758, "等你处理 · 举手"],
    [3, 2.25758, "等你处理 · 眨眼"],
    [4, 0.91667, "有个提醒 · 挥手"],
    [5, 1.41667, "这轮好了 · 张嘴笑"],
    [6, 1.375, "这轮遇到问题 · 担心"],
    [6, 5.242, "这轮遇到问题 · 收手"],
    [7, 2.66667, "休息一会儿 · 闭眼"],
  ].map(([i, t, label]) => {
    const n = pts.reduce(
      (a, f, n) => (f.i === i && (a < 0 || Math.abs(t - f.t) < Math.abs(t - pts[a].t)) ? n : a),
      -1,
    );
    assert(n >= 0 && Math.abs(t - pts[n].t) < 0.001, "missing pose " + label);
    return { n, label, t: pts[n].t, images: [] };
  });
  for (const name of ["reference", 19]) {
    const file = openSync("lab/eyes-" + name + ".rgb", "r"),
      bytes = Buffer.alloc(w * h * 3);
    try {
      for (const r of rows) {
        assert.equal(readSync(file, bytes, 0, bytes.length, r.n * bytes.length), bytes.length);
        r.images.push(bytes.toString("base64"));
      }
    } finally {
      closeSync(file);
    }
  }
  const img = await p.evaluate(
    ({ rows, w, h }) => {
      const dst = document.createElement("canvas"),
        src = document.createElement("canvas");
      const W = 308,
        H = 180,
        W2 = W * 2 + 12,
        step = H + 43;
      dst.width = W2 * 2 - 12;
      dst.height = step * 6 + 50;
      src.width = w;
      src.height = h;
      const g = dst.getContext("2d"),
        s = src.getContext("2d"),
        data = s.createImageData(w, h);
      g.fillStyle = "#f3f6fa";
      g.fillRect(0, 0, dst.width, dst.height);
      g.textBaseline = "middle";
      g.imageSmoothingQuality = "high";
      g.fillStyle = "#213f5c";
      g.font = 'bold 22px "Microsoft YaHei UI"';
      g.fillText("眼神与口型 · 同帧放大", 12, 27);
      g.font = '16px "Microsoft YaHei UI"';
      g.fillStyle = "#546d82";
      g.fillText("按眼眶对位，消除动作中的头部平移与转动。实际倾角请看固定镜头。", 654, 27);
      for (const [n, r] of rows.entries()) {
        const x = (n % 2) * W2,
          y = 51 + Math.floor(n / 2) * step;
        g.fillStyle = "#203e59";
        g.fillRect(x, y, 2 * W, 37);
        g.textAlign = "left";
        g.fillStyle = "#ebf2fb";
        g.font = '600 15px "Microsoft YaHei UI"';
        g.fillText("打包前 PNG", x + 12, y + 19);
        g.textAlign = "center";
        g.fillStyle = "#fff";
        g.fillText(r.label + "　" + r.t.toFixed(3) + " s", x + W, y + 19);
        g.textAlign = "right";
        g.fillStyle = "#ade9dc";
        g.fillText("基础骨架", x + 2 * W - 12, y + 19);
        for (const [j, encoded] of r.images.entries()) {
          const bytes = atob(encoded);
          for (let k = 0; k < w * h; k++) {
            for (let ch = 0; ch < 3; ch++) data.data[4 * k + ch] = bytes.charCodeAt(k * 3 + ch);
            data.data[k * 4 + 3] = 255;
          }
          s.putImageData(data, 0, 0);
          g.drawImage(src, 0, 4, w, h - 8, x + j * W, y + 37, W, H);
        }
        g.fillStyle = "#fff";
        g.fillRect(x + W - 1, y + 37, 2, H);
      }
      return dst.toDataURL().split(",")[1];
    },
    { rows, w, h },
  );
  writeFileSync("review/expressions.png", Buffer.from(img, "base64"));
};
