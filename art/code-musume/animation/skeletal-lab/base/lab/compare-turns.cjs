// Compare the actual self-contained previews on a common camera and clock.
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const { current: revision, labels } = require("../versions.json");
const ff = (args) => execFileSync("ffmpeg", ["-v", "error", "-xerror", "-y", ...args]);
async function row(page, version) {
  const file = "checks/turns-" + version + ".mp4";
  const sink = spawn(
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
      "8",
      "-threads",
      "3",
      "-preset",
      "veryfast",
      file,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const closed = once(sink, "close");
  try {
    const caption = { prior: version === 19, label: labels[version] };
    await page.evaluate((heading) => {
      const { actor, data } = lab,
        p = makePlayer(actor);
      const canvas = (w, h) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
      };
      const screen = canvas(1280, 1600),
        view = poseView(screen);
      const frames = Array.from({ length: 84 }, () =>
        canvas(1280, 480).getContext("2d", { alpha: false, willReadFrequently: true }),
      );
      const prior = heading.prior,
        ink = prior ? "#8b492b" : "#10665b";
      const font = (size, weight = 500) =>
        weight + " " + size + 'px "Microsoft YaHei UI",sans-serif';
      window.buildSection = (i) => {
        const marker = i === 1 ? 53 : 18;
        const labels =
          i === 0
            ? ["思考中", "干活中", "等你处理", "这轮遇到问题"]
            : i === 1
              ? ["干活中 · 低头", "休息一会儿 · 闭眼", "出错收势 · 半眨眼", "思考中 · 托腮循环"]
              : ["待机眨眼 → 思考", "托腮眨眼 → 待机", "敲击键盘 → 待机", "举手眨眼 → 待机"];
        for (const [n, g] of frames.entries()) {
          g.fillStyle = "#f4f7fb";
          g.fillRect(0, 0, 1280, 480);
          g.textBaseline = "middle";
          g.imageSmoothingQuality = "high";
          g.textAlign = "left";
          g.fillStyle = ink;
          g.font = font(24, 700);
          g.fillText(heading.label + (prior ? "   校正前" : "   校正后"), 20, 29);
          g.fillStyle = "#213e5b";
          g.font = font(21, 600);
          g.fillText(
            ["抬手过程中切回待机", "循环接点与半眨眼低点", "持续动作中途切换"][i],
            270,
            29,
          );
          g.textAlign = "right";
          g.font = font(19);
          g.fillStyle = n < marker ? "#446288" : ink;
          g.fillText(
            (i === 1 ? "观察时刻" : "收到切换请求") +
              "    " +
              (n < marker ? "−" : n === marker ? "±" : "+") +
              (Math.abs(n - marker) / 60).toFixed(3) +
              " s",
            1256,
            29,
          );
          const x = (t) => 20 + (t * 1240) / 83;
          g.fillStyle = "#d5e1ea";
          g.fillRect(20, 55, 1240, 3);
          g.fillStyle = ink;
          g.fillRect(20, 55, x(n) - 20, 3);
          g.fillStyle = "#c5763f";
          g.fillRect(x(marker) - 2, 49, 4, 15);
          for (let k = 0; k < 4; k++) {
            const x = 16 + k * 314;
            g.fillStyle = "#dfe8f2";
            g.beginPath();
            g.roundRect(x, 71, 306, 396, 12);
            g.fill();
            g.textAlign = "center";
            g.fillStyle = "#17344f";
            g.font = font(18, 600);
            g.fillText(labels[k], x + 153, 95);
          }
        }
        const active =
          i === 0
            ? [
                [1, 61 / 60],
                [2, 25 / 60],
                [3, 28 / 60],
                [6, 67 / 120],
              ]
            : i === 1
              ? [[2], [7], [6, 5.242], [1]]
              : [
                  [0, 211 / 60],
                  [1, 290 / 60],
                  [2, 1.25],
                  [3, data.catalog[3].enter + 80 / 60],
                ];
        for (const [k, [idx, cue]] of active.entries()) {
          const spec = data.catalog[idx],
            anchor = cue ?? spec.enter + spec.hold;
          p.repeat(i === 1 && idx === 6);
          p.seek(spec.id, anchor - marker / 60);
          for (const [n, g] of frames.entries()) {
            if (n) p.advance(1 / 60);
            if (i !== 1 && n === marker) p.change(idx === 0 ? "thinking" : "idle");
            if (i === 1 && n === marker && idx !== 6 && p.laps !== 1)
              throw Error("Did not loop: " + spec.id);
            view.draw(actor, { x: 0, y: 351, zoom: 2 });
            const [cx, cy, w] =
              i === 0
                ? [0, 394, 385]
                : i === 2
                  ? [
                      [0, 510, 254],
                      [-6, 490, 259],
                      [0, 335, 219],
                      [5, 497, 257],
                    ][k]
                  : [
                      [0, 525, 294],
                      [0, 540, 307],
                      [0, 513, 244],
                      [-8, 440, 273],
                    ][k];
            const h = (w * 340) / 294,
              x = 22 + 314 * k;
            g.save();
            g.beginPath();
            g.roundRect(x, 119, 294, 340, 8);
            g.clip();
            g.drawImage(
              screen,
              640 + 2 * cx - w,
              800 + 2 * (351 - cy) - h,
              w * 2,
              h * 2,
              x,
              119,
              294,
              340,
            );
            g.restore();
          }
          if (i !== 1 && p.state.id !== (idx === 0 ? "thinking" : "idle"))
            throw Error("Missed target " + spec.id);
        }
      };
      window.takeFrame = (n) => frames[n].canvas.toDataURL().split(",")[1];
    }, caption);
    for (const section of [0, 1, 2]) {
      await page.evaluate((i) => buildSection(i), section);
      for (let n = 0; n < 84; n++) {
        const frame = Buffer.from(await page.evaluate((n) => takeFrame(n), n), "base64");
        if (!sink.stdin.write(frame)) await once(sink.stdin, "drain");
      }
    }
  } finally {
    sink.stdin.end();
  }
  assert.equal((await closed)[0], 0);
  return file;
}
module.exports = async (current) => {
  const prev = await current.context().browser().newPage();
  await prev.route(/^https?:/, (r) => r.abort());
  let before;
  try {
    await prev.goto(pathToFileURL(resolve("../base-v19/preview.html")).href + "#review");
    await prev.waitForFunction(() => window.ready);
    before = await row(prev, 19);
  } finally {
    await prev.close();
  }
  const after = await row(current, revision),
    out = "review/turns.mp4",
    slow = "review/turns-quarter.mp4";
  ff([
    "-i",
    before,
    "-i",
    after,
    "-filter_complex",
    "vstack=inputs=2",
    "-c:v",
    "libx264",
    "-threads",
    "4",
    "-crf",
    "12",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ]);
  ff([
    "-i",
    out,
    "-c",
    "copy",
    "-bsf:v",
    "setts=pts=4*PTS:dts=4*DTS:duration=4*DURATION",
    "-movflags",
    "+faststart",
    slow,
  ]);
  const hash = (file) =>
    ff(["-i", file, "-fps_mode", "passthrough", "-f", "hash", "-hash", "sha256", "-"]).toString();
  assert.equal(hash(out), hash(slow));
  for (const [file, fps] of [
    [out, 60],
    [slow, 15],
  ]) {
    const meta = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "stream=nb_frames,r_frame_rate",
        "-of",
        "json",
        file,
      ]),
    ).streams[0];
    assert.equal(meta.r_frame_rate, fps + "/1");
    assert.equal(+meta.nb_frames, 252);
  }
  ff(["-i", out, "-vf", "select='eq(n,25)'", "-frames:v", "1", "review/turns.png"]);
  console.log(
    `${labels[19]} and ${labels[revision]}, 252 frames. Decoded 60 and 15 fps versions match.`,
  );
};
