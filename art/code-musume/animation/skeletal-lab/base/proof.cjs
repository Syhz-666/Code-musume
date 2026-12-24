// Offline comparison film. Only this diagnostics view reads the previous
// prototype and production sprites. The shipping skeleton has no frame data.
const fs = require("node:fs");
const { spawn } = require("node:child_process"),
  { once } = require("node:events");
module.exports = async (p, video) => {
  const source = require("./project-frames.cjs");
  const v13 = fs.readFileSync("../base-v13/checks/character.json", "utf8");
  const meta = await p.evaluate(async (v13) => {
    const { data, a } = rig,
      cache = new Map();
    const old = await RigPlayer.loadCharacter(JSON.parse(v13));
    if (
      old.data.catalog.some(
        (s, i) => s.id !== data.catalog[i].id || s.total !== data.catalog[i].total,
      )
    )
      throw Error("source timing mismatch");
    const film = document.createElement("canvas");
    film.width = 1280;
    film.height = 720;
    const board = document.createElement("canvas");
    board.width = 1280;
    board.height = 4 * 360;
    const ctx = board.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    const g = film.getContext("2d");
    g.imageSmoothingQuality = "high";
    const crop = document.createElement("canvas");
    crop.width = 568;
    crop.height = 370;
    const lens = poseView(crop);
    const text = (msg, x, y, weight = 500, sz = 17, color = "#254361", align = "left") => {
      g.font = weight + " " + sz + 'px "Microsoft YaHei UI","Segoe UI",sans-serif';
      g.textAlign = align;
      g.fillStyle = color;
      g.fillText(msg, x, y);
    };
    const frame = (x, y, w, h, legend, tag, after) => {
      g.fillStyle = "#fff";
      g.beginPath();
      g.roundRect(x, y, w, h, 12);
      g.fill();
      text(legend, x + 14, y + 27, 600, 17, after ? "#176758" : "#425877");
      text(tag, x + w - 14, y + 26, 500, 15, "#6683a2", "right");
      g.save();
      g.beginPath();
      g.roundRect(x + 3, y + 40, w - 6, h - 43, [0, 0, 9, 9]);
      g.clip();
      g.fillStyle = "#e1eaf5";
      g.fillRect(x, y + 40, w, h - 40);
    };
    const hand = (actor, k, x, y) => {
      const b = actor.bone("palm." + k),
        r = (b.rotation * Math.PI) / 180;
      lens.draw(actor, { x: b.x + Math.cos(r) * 13, y: b.y + Math.sin(r) * 13, zoom: 4.36 });
      g.drawImage(crop, x, y, 400, 260);
    };
    window.proof = async (i, t, refs, still = false) => {
      const s = data.catalog[i],
        id = s.id,
        k = i === 3 || i === 4 ? "l" : "r";
      for (const actor of [old, a]) {
        if (!t || still) actor.play(id, { mix: 0, loop: false });
        actor.update(Math.max(0, t - actor.time));
      }
      const phase = s.once
        ? "完整动作"
        : t < s.enter
          ? "进入"
          : t < s.enter + s.hold
            ? "持续"
            : "收势";
      for (const key of cache.keys()) if (!refs.some((q) => q.tag === key)) cache.delete(key);
      for (const { src, tag } of refs)
        if (!cache.has(tag)) {
          const img = new Image();
          img.src = "data:image/png;base64," + src;
          await img.decode();
          cache.set(tag, img);
        }
      const palm = k === "r" ? "右手" : "左手";
      g.fillStyle = "#f1f5fa";
      g.fillRect(0, 0, 1280, 720);
      text("0" + (i + 1) + " / 08", 23, 44, 600, 18, "#59769a");
      text(s.label, 125, 46, 650, 26, "#143254");
      text(s.description, 362, 44, 500, 17, "#49637e");
      text(phase, 1014, 44, 600, 17, "#1d7566");
      text(
        t.toFixed(2) + "   /   " + s.total.toFixed(2) + " s",
        1252,
        44,
        500,
        17,
        "#48607d",
        "right",
      );
      frame(20, 72, 400, 300, "原动画表情", "睡衣原片", false);
      let alpha = 0;
      for (const {
        tag,
        registration: [sx, x, y],
        f,
      } of refs) {
        const src = cache.get(tag),
          rx = src.width / sx,
          ry = src.height / 201;
        alpha += f;
        g.globalAlpha = f / alpha;
        g.drawImage(src, (56.5 - x) * rx, (39.3 - y) * ry, 80 * rx, 52 * ry, 20, 112, 400, 260);
      }
      g.restore();
      rig.sampleDirect();
      frame(440, 72, 400, 300, "当前表情", data.rigVersion, true);
      g.drawImage(
        rig.el,
        640 - 80 * 3.82,
        800 - (516 - 351) * 2 + (39.3 - 64.5) * 7.64,
        160 * 3.82,
        104 * 3.82,
        440,
        112,
        400,
        260,
      );
      g.restore();
      frame(860, 72, 400, 612, "全身动作", data.rigVersion, true);
      g.drawImage(rig.el, 80, 0, 1120, 1600, 860, 112, 400, 571.43);
      g.restore();
      frame(20, 384, 400, 300, "修正前 · " + palm, rig.labels[13], false);
      hand(old, k, 20, 424);
      g.restore();
      frame(440, 384, 400, 300, "修正后 · " + palm, data.rigVersion, true);
      hand(a, k, 440, 424);
      g.restore();
      for (let j = 0; j < 8; j++) {
        const x = 20 + 156 * j;
        g.fillStyle = "#d2dfef";
        g.fillRect(x, 699, 148, 4);
        g.fillStyle = "#368c83";
        g.fillRect(x, 699, 148 * (j < i ? 1 : j === i ? t / s.total : 0), 4);
      }
      if (still) {
        ctx.drawImage(film, 640 * (i % 2), 360 * Math.floor(i / 2), 640, 360);
        return;
      }
      return film.toDataURL("image/png").split(",")[1];
    };
    window.sheet = () => board.toDataURL().split(",")[1];
    return data.catalog;
  }, v13);
  if (!video) {
    for (const [i, s] of meta.entries())
      await p.evaluate((args) => window.proof(...args), [i, s.poster, source(i, s.poster), true]);
    const result = await p.evaluate(() => window.sheet());
    fs.writeFileSync("checks/inspection.png", Buffer.from(result, "base64"));
    return;
  }
  const ff = spawn(
    "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      "60",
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
      "15",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      "inspection.mp4",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const closed = once(ff, "close");
  try {
    for (const [i, s] of meta.entries()) {
      const count = Math.round(s.total * 60);
      for (let j = 0; j < count; j++) {
        const t = (s.total * j) / count;
        const b = await p.evaluate((args) => window.proof(...args), [i, t, source(i, t)]);
        if (!ff.stdin.write(Buffer.from(b, "base64"))) await once(ff.stdin, "drain");
      }
      console.log(i, s.id, count);
    }
  } finally {
    ff.stdin.end();
  }
  if ((await closed)[0]) throw Error("inspection encode failed");
};
