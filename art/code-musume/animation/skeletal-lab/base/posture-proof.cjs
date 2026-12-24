// Fixed-camera proof. Both skeletal renders and the registered source share
// the SAME immutable origin for the entire film. No face or joint tracking.
const fs = require("node:fs");
const { spawn } = require("node:child_process"),
  { once } = require("node:events");
module.exports = async (p, mode) => {
  const source = require("./project-frames.cjs");
  const baseline = fs.readFileSync("../base-v13/checks/character.json", "utf8");
  const focus = mode === "focus";
  const meta = await p.evaluate(
    async ([v13, focus]) => {
      const { data, a } = rig,
        old = await RigPlayer.loadCharacter(JSON.parse(v13));
      const cache = new Map(),
        names = ["睡衣原动画", rig.labels[13], data.rigVersion];
      if (
        old.data.catalog.some(
          (s, i) => s.id !== data.catalog[i].id || s.total !== data.catalog[i].total,
        )
      )
        throw Error("source timing mismatch");
      const cn = document.createElement("canvas"),
        ref = document.createElement("canvas");
      cn.width = 1440;
      cn.height = 948;
      ref.width = 908;
      ref.height = 1600;
      const g = cn.getContext("2d"),
        r = ref.getContext("2d");
      g.imageSmoothingQuality = r.imageSmoothingQuality = "high";
      const buffers = [ref];
      const views = [old, a].map(() => {
        const el = document.createElement("canvas");
        el.width = 908;
        el.height = 1600;
        buffers.push(el);
        return poseView(el);
      });
      const sheet = document.createElement("canvas");
      sheet.width = 1388;
      sheet.height = 1102;
      const z = sheet.getContext("2d");
      z.imageSmoothingQuality = "high";
      z.fillStyle = "#f0f4f9";
      z.fillRect(0, 0, 1388, 1102);
      function text(c, msg, x, y, size = 18, weight = 500, color = "#254361", align = "left") {
        c.font = weight + " " + size + 'px "Microsoft YaHei UI","Segoe UI",sans-serif';
        c.fillStyle = color;
        c.textAlign = align;
        c.fillText(msg, x, y);
      }
      function rect(c, x, y, w, h, fill, radius = 12) {
        c.beginPath();
        c.roundRect(x, y, w, h, radius);
        c.fillStyle = fill;
        c.fill();
      }
      const detail = (t) => {
        const phase =
          t < 0.8
            ? "准备"
            : t < 1.134
              ? "抬手"
              : t < 1.52
                ? "托住下巴"
                : t < 2.3
                  ? "目光上移"
                  : t < 4.59
                    ? "保持托腮"
                    : t < 5.35
                      ? "眨眼"
                      : t < 6.355
                        ? "视线回正"
                        : "放下手臂";
        g.fillStyle = "#f3f6fa";
        g.fillRect(0, 0, cn.width, cn.height);
        text(g, "思考中", 26, 44, 28, 650, "#183456");
        text(g, "指尖、下巴与肩膀", 158, 42, 20, 500, "#577493");
        text(g, phase, 1000, 44, 21, 650, "#19766d");
        text(g, t.toFixed(2) + "  /  6.75 s       0.5 ×", 1412, 43, 20, 500, "#466380", "right");
        for (const [j, k] of [0, 2].entries()) {
          const x = 26 + 702 * j,
            accent = j ? "#176e62" : "#466380";
          rect(g, x, 68, 686, 838, "#ffffff", 12);
          text(g, names[k], x + 17, 101, 21, 650, accent);
          text(g, j ? "基础骨架" : "动作参考", x + 668, 100, 18, 500, accent, "right");
          g.save();
          g.beginPath();
          g.roundRect(x, 119, 686, 787, [0, 0, 12, 12]);
          g.clip();
          g.fillStyle = "#e2eaf5";
          g.fillRect(x, 119, 686, 787);
          g.drawImage(buffers[k], 111, 310, 686, 787, x, 119, 686, 787);
          g.restore();
        }
        g.fillStyle = "#d2dfef";
        g.fillRect(26, 926, 1388, 5);
        g.fillStyle = "#2d887d";
        g.fillRect(26, 926, (1388 * t) / 6.75, 5);
      };
      const film = (i, t) => {
        const s = data.catalog[i],
          phase = s.once
            ? "完整动作"
            : t < s.enter
              ? "进入"
              : t < s.enter + s.hold
                ? "持续"
                : "收势";
        g.fillStyle = "#f3f6fb";
        g.fillRect(0, 0, cn.width, cn.height);
        text(g, "0" + (i + 1) + " / 08", 23, 42, 19, 600, "#587295");
        text(g, s.label, 133, 44, 28, 650, "#183456");
        text(g, s.description, 365, 42, 18, 500, "#56718c");
        text(g, phase, 1146, 42, 18, 600, "#19766d");
        text(
          g,
          t.toFixed(2) + "  /  " + s.total.toFixed(2) + " s",
          1414,
          42,
          18,
          500,
          "#4a6686",
          "right",
        );
        for (let j = 0; j < 3; j++) {
          const x = 23 + 470 * j,
            accent = j === 2 ? "#176e62" : "#536d8d";
          rect(g, x, 66, 454, 844, "#fff");
          text(g, names[j], x + 17, 96, 20, 650, accent);
          text(g, ["动作参考", "原骨架", "修正后"][j], x + 437, 95, 17, 500, accent, "right");
          g.save();
          g.beginPath();
          g.roundRect(x, 110, 454, 800, [0, 0, 12, 12]);
          g.clip();
          g.fillStyle = "#e2eaf5";
          g.fillRect(x, 110, 454, 800);
          for (const h of [235, 334, 751]) {
            const y = 110 + h;
            g.fillStyle = "#a3b3c6";
            g.fillRect(x + 10, y, 36, 1);
            g.fillRect(x + 408, y, 36, 1);
          }
          g.drawImage(buffers[j], x, 110, 454, 800);
          g.restore();
        }
        for (let j = 0; j < 8; j++) {
          const x = 24 + 175 * j;
          g.fillStyle = "#d2dfef";
          g.fillRect(x, 928, 166, 4);
          g.fillStyle = "#2d887d";
          g.fillRect(x, 928, 166 * (j < i ? 1 : j === i ? t / s.total : 0), 4);
        }
      };
      text(z, "头颈和肩线", 22, 44, 27, 650, "#143153");
      text(z, "三列使用固定镜头，短线标记起始肩高。", 214, 43, 17, 500, "#5a7290");
      for (let j = 0; j < 3; j++)
        text(z, names[j], 160 + 405 * j, 84, 19, 600, j === 2 ? "#176e62" : "#405d7d");
      const add = (i, t, index) => {
        const y = 98 + index * 250;
        text(z, data.catalog[i].label, 20, y + 100, 18, 600);
        text(z, t.toFixed(2) + " s", 20, y + 132, 17, 500, "#577496");
        for (let j = 0; j < 3; j++) {
          const x = 158 + 405 * j;
          z.save();
          z.beginPath();
          z.roundRect(x, y, 393, 237, 9);
          z.clip();
          z.fillStyle = "#dce7f5";
          z.fillRect(x, y, 393, 237);
          // Fixed scale of 1.25. Include the eyes, jaw, throat and both shoulders.
          z.drawImage(buffers[j], 139.6, 382, 628.8, 379.2, x, y, 393, 237);
          z.fillStyle = "#368080";
          z.fillRect(x + 9, y + 179, 77, 1.3);
          z.fillRect(x + 307, y + 179, 77, 1.3);
          z.restore();
        }
      };
      window.pair = async (i, t, parts, still = false, sampleIndex = -1) => {
        const s = data.catalog[i];
        for (const [j, actor] of [old, a].entries()) {
          if (!t || still) actor.play(s.id, { mix: 0, loop: false });
          actor.update(Math.max(0, t - actor.time));
        }
        for (const key of cache.keys()) if (!parts.some((q) => q.tag === key)) cache.delete(key);
        for (const { src, tag } of parts)
          if (!cache.has(tag)) {
            const image = new Image();
            image.src = "data:image/png;base64," + src;
            await image.decode();
            cache.set(tag, image);
          }
        r.clearRect(0, 0, 908, 1600);
        r.save();
        r.globalCompositeOperation = "lighter";
        for (const {
          tag,
          registration: [width, x, y],
          f,
        } of parts) {
          const src = cache.get(tag);
          r.globalAlpha = f;
          r.drawImage(
            src,
            454 + (x - 96.5) * 7.64,
            800 - 330 + (y - 64.5) * 7.64,
            width * 7.64,
            201 * 7.64,
          );
        }
        r.restore();
        // Publish the WebGL frames in the same task that composites the film.
        views[0].draw(old, { x: 0, y: 351, zoom: 2 });
        views[1].draw(a, { x: 0, y: 351, zoom: 2 });
        if (sampleIndex >= 0) add(i, t, sampleIndex);
        if (focus) detail(t);
        else film(i, t);
        return cn.toDataURL("image/png").split(",")[1];
      };
      window.takeSheet = () => sheet.toDataURL().split(",")[1];
      return data.catalog;
    },
    [baseline, focus],
  );
  const get = (i, t, still = false, j = -1) =>
    p.evaluate((args) => window.pair(...args), [i, t, source(i, t), still, j]);
  fs.mkdirSync("checks/posture", { recursive: true });
  if (!focus && mode !== "compare-motion") {
    const tests =
      mode === "test-takes"
        ? [
            [0, 0],
            [0, 3.5],
            [5, 7 / 6],
            [7, 3.125],
          ]
        : [
            [0, 0],
            [0, 3.5],
            [5, 7 / 6],
            [7, 3.125],
            [0, 1.15],
            [0, 2.85],
            [0, 5.26],
            [0, 7.58],
            [0, 9.95],
            [1, 0.88],
            [1, 1.02],
            [1, 1.12],
            [1, 1.25],
            [1, 2.32],
            [1, 5.0],
            [1, 6.35],
            [1, 6.39],
            [1, 6.45],
            [2, 0.38],
            [2, 2.38],
            [3, 1.86],
            [3, 3.06],
            [4, 0.35],
            [4, 0.8],
            [4, 1.16],
            [4, 1.6],
            [4, 1.75],
            [4, 2.22],
            [5, 0.45],
            [5, 2.15],
            [6, 1.27],
            [7, 1.37],
            [7, 4.39],
          ];
    for (const [j, [i, t]] of tests.entries()) {
      const pixels = await get(i, t, true, j < 4 ? j : -1);
      fs.writeFileSync(
        "checks/posture/" + meta[i].id + "-" + t.toFixed(2) + ".png",
        Buffer.from(pixels, "base64"),
      );
    }
    fs.writeFileSync(
      "neck-comparison.png",
      Buffer.from(await p.evaluate(() => window.takeSheet()), "base64"),
    );
    return;
  }
  const ff = spawn(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      focus ? "30" : "60",
      "-vcodec",
      "png",
      "-i",
      "pipe:0",
      "-an",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "14",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      focus ? "review/thinking.mp4" : "comparison.mp4",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const closed = once(ff, "close");
  try {
    for (const [i, s] of meta.entries()) {
      if (focus && s.id !== "thinking") continue;
      const count = Math.round(s.total * 60);
      for (let j = 0; j < count; j++) {
        const pixels = await get(i, (s.total * j) / count);
        if (focus && j === 141)
          fs.writeFileSync("review/thinking.png", Buffer.from(pixels, "base64"));
        if (!ff.stdin.write(Buffer.from(pixels, "base64"))) await once(ff.stdin, "drain");
      }
      console.log(i, s.id, count);
    }
  } finally {
    ff.stdin.end();
  }
  if ((await closed)[0]) throw Error("comparison encode failed");
};
