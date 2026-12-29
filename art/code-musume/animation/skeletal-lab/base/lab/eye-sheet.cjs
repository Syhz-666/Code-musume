// Blink review at the registered source times. Each exposure and render
// has already had its own head translation and roll removed by the profiler.
const fs = require("node:fs");
const { current } = require("../versions.json");
module.exports = async (page) => {
  const {
    pts,
    face: [w, h, x0, y0],
  } = JSON.parse(fs.readFileSync("lab/offsets.json"));
  const shots = [
    [1, 1.25, "托住下巴"],
    [1, 2.34, "抬眼"],
    [1, 4.625, "目光回落"],
    [1, 4.75, "半闭眼"],
    [1, 5.08, "闭眼"],
    [1, 5.375, "重新睁眼"],
    [1, 6.25, "准备放手"],
    [0, 3.625],
    [2, 1.41],
    [3, 2.278],
    [4, 0.875],
    [5, 1.276],
    [6, 1.36],
    [7, 2.291],
  ].map(([i, t, caption]) => {
    const j = pts.reduce(
      (best, q, n) =>
        q.i !== i ? best : best < 0 || Math.abs(q.t - t) < Math.abs(pts[best].t - t) ? n : best,
      -1,
    );
    return { n: j, i, t: pts[j].t, caption, frames: [] };
  });
  for (const v of ["reference", current]) {
    const fd = fs.openSync("lab/eyes-" + v + ".rgb", "r"),
      src = Buffer.alloc(3 * w * h);
    for (const { n, frames } of shots) {
      const got = fs.readSync(fd, src, 0, src.length, n * src.length);
      if (got !== src.length) throw Error("Incomplete eye exposure");
      frames.push(src.toString("base64"));
    }
    fs.closeSync(fd);
  }
  const png = await page.evaluate(
    ({ shots, w, h, x0, y0 }) => {
      const cn = document.createElement("canvas"),
        layer = document.createElement("canvas");
      cn.width = 1584;
      cn.height = 1210;
      layer.width = w;
      layer.height = h;
      const c = cn.getContext("2d"),
        g = layer.getContext("2d");
      c.fillStyle = "#eff4f9";
      c.fillRect(0, 0, cn.width, cn.height);
      c.imageSmoothingQuality = "high";
      const text = (msg, x, y, size = 18, color = "#183656", wt = 500, align = "left") => {
        c.font = wt + " " + size + 'px "Microsoft YaHei UI", "Segoe UI",sans-serif';
        c.fillStyle = color;
        c.textAlign = align;
        c.fillText(msg, x, y);
      };
      text("视线和眨眼", 28, 49, 32, "#163657", 650);
      text("两幅图使用同一播放时刻，已消除头部位移和偏转。", 1553, 47, 20, "#4b6582", 500, "right");
      for (let col = 0; col < 2; col++) {
        const x = 24 + 778 * col;
        c.beginPath();
        c.roundRect(x, 78, 756, 1107, 16);
        c.fillStyle = "#fff";
        c.fill();
        text(col ? "其余七态" : "思考中", x + 20, 122, 22, "#234368", 650);
        text("睡衣原动画", x + 300, 121, 19, "#54718e", 550, "center");
        text("基础骨架 " + rig.data.rigVersion, x + 592, 121, 19, "#146f66", 600, "center");
        for (let row = 0; row < 7; row++) {
          const { i, t, caption, frames } = shots[row + col * 7];
          const y = 144 + 147 * row;
          if (row) {
            c.fillStyle = "#eef3f8";
            c.fillRect(x + 18, y - 10, 718, 1);
          }
          text(caption || rig.data.catalog[i].label, x + 19, y + 56, 19, "#1c3e5d", 600);
          text(t.toFixed(3) + " s", x + 19, y + 87, 18, "#637e99");
          frames.forEach((frame, n) => {
            const image = g.createImageData(w, h),
              raw = atob(frame);
            for (let j = 0; j < w * h; j++) {
              for (let k = 0; k < 3; k++) image.data[4 * j + k] = raw.charCodeAt(3 * j + k);
              image.data[4 * j + 3] = 255;
            }
            g.putImageData(image, 0, 0);
            const left = x + 158 + 292 * n;
            c.save();
            c.beginPath();
            c.roundRect(left, y, 284, 126, 7);
            c.clip();
            c.drawImage(layer, 63 - x0, 161 - y0, 205, 91, left, y, 284, 126);
            c.restore();
          });
        }
      }
      return cn.toDataURL().split(",")[1];
    },
    { shots, w, h, x0, y0 },
  );
  fs.writeFileSync("review/eyes.png", Buffer.from(png, "base64"));
};
