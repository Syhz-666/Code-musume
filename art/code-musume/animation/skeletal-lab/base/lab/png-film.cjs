// One clock and one fixed camera, as in the interactive comparison. Reuse
// that very frame for the insets so a head turn cannot be hidden by a re-fit.
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { writeFileSync } = require("node:fs");
const assets = require("./png-assets.cjs");
const pair = require("./png-pair.cjs");
module.exports = async (p) => {
  await p.addScriptTag({ content: pair.toString() });
  const clips = await p.evaluate(async (form) => {
    const { draw, find, catalog } = await pngPair(lab.actor, lab.data, form);
    const canvas = (width, height) =>
      Object.assign(document.createElement("canvas"), { width, height });
    const shot = canvas(1020, 790),
      movie = canvas(1280, 640);
    const ctx = shot.getContext("2d"),
      g = movie.getContext("2d");
    const seen = catalog.map(() => new Set());
    g.textBaseline = "middle";
    g.imageSmoothingQuality = "high";
    function text(str, x, y, size, color, align = "center") {
      g.fillStyle = color;
      g.textAlign = align;
      g.font = "600 " + size + 'px "Microsoft YaHei UI", sans-serif';
      g.fillText(str, x, y);
    }
    window.pngFilm = (i, t) => {
      const s = catalog[i],
        index = find(s, t);
      seen[i].add(index);
      ctx.fillStyle = "#e8eff6";
      ctx.fillRect(0, 0, 1020, 790);
      draw(ctx, i, t, 0, 0, 510, 790, "full");
      g.fillStyle = "#f8fafc";
      g.fillRect(0, 0, 1280, 640);
      g.fillStyle = "#1b354f";
      g.fillRect(0, 0, 1280, 66);
      text("0" + (i + 1) + "   /   08", 24, 35, 19, "#a3c4e4", "left");
      text(s.label, 640, 34, 27, "#ffffff");
      text(t.toFixed(2) + "  /  " + s.total.toFixed(2) + " s", 1256, 35, 19, "#d8e9fa", "right");
      for (const side of [0, 1]) {
        const x = side ? 652 : 302;
        const cx = x + 163;
        g.save();
        g.beginPath();
        g.rect(side ? 988 : 0, 66, 292, 568);
        g.clip();
        g.drawImage(shot, side * 510, 0, 510, 790, side ? 950 : -37, 66, 367, 568);
        g.restore();
        text(side ? "基础骨架" : "睡衣 PNG 原片", cx, 152, 24, side ? "#0f7267" : "#284d78");
        g.drawImage(shot, side * 510 + 105, 94, 300, 266, x, 192, 326, 289);
        text(
          side
            ? "实时骨架  ·  60 帧 / 秒"
            : "原片第 " + (index + 1) + " / " + s.frames.length + " 帧",
          cx,
          525,
          18,
          "#49657e",
        );
      }
      g.fillStyle = "#d7e4ef";
      g.fillRect(639, 100, 2, 490);
      g.fillRect(0, 634, 1280, 6);
      g.fillStyle = "#188578";
      g.fillRect(0, 634, (1280 * t) / s.total, 6);
      return movie.toDataURL("image/png").split(",")[1];
    };
    window.counts = () => seen.map((set) => set.size);
    return catalog.map(({ id, total, frames }) => ({ id, total, frames: frames.length }));
  }, assets());
  const file = "review/png-vs-rig.mp4";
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
      "-threads",
      "3",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "14",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      file,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const closed = once(ff, "close");
  let count = 0;
  try {
    for (const [i, s] of clips.entries()) {
      const size = Math.round(s.total * 60);
      for (let j = 0; j < size; j++) {
        const img = await p.evaluate(
          ([idx, sec]) => window.pngFilm(idx, sec),
          [i, (s.total * j) / size],
        );
        const buf = Buffer.from(img, "base64");
        if (i === 1 && j === 190) writeFileSync("review/png-vs-rig.png", buf);
        if (!ff.stdin.write(buf)) await once(ff.stdin, "drain");
      }
      count += size;
      console.log(s.id, size);
    }
  } finally {
    ff.stdin.end();
  }
  assert.equal((await closed)[0], 0, "PNG comparison encoding failed");
  const visits = await p.evaluate(() => window.counts());
  assert.deepEqual(
    visits,
    clips.map((c) => c.frames),
    "skipped source images",
  );
  const n = execFileSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-count_frames",
    "-show_entries",
    "stream=nb_read_frames",
    "-of",
    "csv=p=0",
    file,
  ]);
  assert.equal(Number(n), count, "incomplete comparison");
  console.log(
    visits.reduce((a, b) => a + b),
    "PNG exposures,",
    count,
    "decoded frames",
  );
};
