// Both actors use the same camera scale and clock. Keep the original
// files separate so a reviewer can still open the two previous exports.
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { readFileSync, writeFileSync } = require("node:fs");
const { gzipSync } = require("node:zlib");

module.exports = async (page) => {
  const prior = gzipSync(readFileSync("../base-v19/checks/character.json")).toString("base64");
  const film = process.argv.includes("--film");
  const { timeline } = require("./closed-clips.cjs");
  const times = (await page.evaluate(() => window.lab.data.catalog)).map((s) => timeline(s).times);
  const file = "review/wrists.mp4";
  const sink = film
    ? spawn(
        "ffmpeg",
        [
          "-v",
          "error",
          "-xerror",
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
          "-preset",
          "veryfast",
          "-threads",
          "4",
          "-crf",
          "13",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          file,
        ],
        { stdio: ["pipe", "inherit", "inherit"] },
      )
    : null;
  const closed = sink && once(sink, "close");
  if (sink)
    await page.exposeFunction("wristFrame", async (bytes) => {
      if (!sink.stdin.write(Buffer.from(bytes, "base64"))) await once(sink.stdin, "drain");
    });
  let count = 0;
  try {
    const info = await page.evaluate(
      async ({ prior, film, times }) => {
        const { actor, data } = window.lab;
        const captions = [rig.labels[19] + "   调整前", data.rigVersion + "   调整后"];
        const bytes = Uint8Array.from(atob(prior), (c) => c.charCodeAt(0));
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        const old = await new Response(stream).json();
        if (JSON.stringify(old.catalog) !== JSON.stringify(data.catalog))
          throw Error("Timing changed");
        const actors = [await RigPlayer.loadCharacter(old), actor];
        const make = (width, height) =>
          Object.assign(document.createElement("canvas"), { width, height });
        const grid = make(1234, 690),
          sheet = grid.getContext("2d");
        const screen = make(1440, 860),
          g = screen.getContext("2d", { alpha: false });
        const full = make(424, 734),
          body = poseView(full);
        const cuts = actors.map(() => make(500, 420));
        const views = cuts.map((c) => poseView(c));
        const ink = "#172f49",
          desc = "#47627a",
          mint = "#066957",
          paper = "#f1f5f9";
        function text(c, s, x, y, sz, color = ink, w = 600, align = "left") {
          c.fillStyle = color;
          c.textBaseline = "middle";
          c.textAlign = align;
          c.font = w + " " + sz + 'px "Microsoft YaHei UI",sans-serif';
          c.fillText(s, x, y);
        }
        function box(c, x, y, w, h, color) {
          c.fillStyle = color;
          c.fillRect(x, y, w, h);
        }
        function focus(c, i, k, x, y, w, h, z, dy = 0) {
          const a = actors[i],
            p = a.bone("wrist" + k),
            f = a.bone("forearm" + k);
          const angle = Math.abs(((p.rotation - f.rotation + 540) % 360) - 180);
          views[i].draw(a, { x: p.x, y: p.y + dy, zoom: z });
          const crop = (500 * h) / w;
          box(c, x, y, w, h, "#243449");
          c.drawImage(cuts[i], 0, (420 - crop) / 2, 500, crop, x, y, w, h);
          return angle.toFixed(1) + "°";
        }
        const show = (s, t) => {
          for (const a of actors) {
            a.play(s.id, { loop: false, mix: 0 });
            a.update(t);
          }
        };
        sheet.imageSmoothingQuality = "high";
        box(sheet, 0, 0, grid.width, grid.height, paper);
        const cases = [
          [1, 66, ".r"],
          [2, 183, ".r"],
          [3, 269, ".l"],
          [4, 52, ".l"],
        ];
        text(sheet, "手腕动作对照", 20, 29, 24);
        text(
          sheet,
          "同一时刻放大  ·  角度表示前臂和手掌在画面中的夹角",
          1214,
          29,
          16,
          desc,
          400,
          "right",
        );
        for (const [j, [n, f, k]] of cases.entries()) {
          const s = data.catalog[n],
            t = f / 60,
            x = 20 + 302 * j;
          show(s, t);
          text(sheet, s.label, x, 77, 20);
          text(
            sheet,
            (k === ".r" ? "右手" : "左手") + "   " + t.toFixed(3) + " s",
            x + 288,
            77,
            16,
            desc,
            500,
            "right",
          );
          for (const i of [0, 1]) {
            const y = 101 + i * 293;
            const angle = focus(
              sheet,
              i,
              k,
              x,
              y,
              288,
              240,
              k === ".r" ? 4.38 : 3.85,
              k === ".r" ? 0 : 8,
            );
            text(sheet, captions[i], x, y + 262, 17, i ? mint : desc);
            text(sheet, angle, x + 288, y + 262, 18, i ? mint : desc, 600, "right");
          }
        }
        const board = grid.toDataURL().split(",")[1];
        let frames = 0,
          poster;
        for (const [n, s] of data.catalog.entries()) {
          const N = times[n].length;
          if (!film && n !== 1) continue;
          show(s, film ? 0 : 1.1);
          for (let j = film ? 0 : 66; j < (film ? N : 67); j++) {
            const t = film ? times[n][j] : j / 60;
            if (film && j) for (const a of actors) a.update(t - times[n][j - 1]);
            box(g, 0, 0, 1440, 860, paper);
            box(g, 0, 0, 1440, 56, ink);
            text(g, "0" + (n + 1) + "  /  08", 20, 29, 19, "#a9c5e2");
            text(g, s.label, 148, 28, 25, "white");
            text(
              g,
              "第 " + (j + 1) + " / " + N + " 帧       " + t.toFixed(3) + " s",
              1418,
              29,
              20,
              "#f4f9ff",
              500,
              "right",
            );
            box(g, 0, 56, (1440 * (j + 1)) / N, 4, "#25ad99");
            text(g, data.rigVersion + "   全身", 20, 85, 19, mint);
            box(g, 20, 106, 424, 734, "#fff");
            body.draw(actor, { x: 0, y: 362, zoom: 0.89 });
            g.drawImage(full, 20, 106);
            for (const i of [0, 1]) {
              const x = i ? 948 : 460;
              text(g, captions[i], x, 85, 19, i ? mint : desc);
              for (const [u, k] of [".r", ".l"].entries()) {
                const y = 106 + u * 373;
                const angle = focus(g, i, k, x, y, 472, 320, 2.7);
                text(
                  g,
                  u ? "左手   ·   画面右侧" : "右手   ·   画面左侧",
                  x,
                  y + 22 + 320,
                  18,
                  desc,
                  500,
                );
                text(
                  g,
                  "折角   " + angle,
                  x + 472,
                  y + 22 + 320,
                  18,
                  i ? mint : desc,
                  600,
                  "right",
                );
              }
            }
            const buf = screen.toDataURL().split(",")[1];
            if (n === 1 && j === 66) poster = buf;
            if (film) await window.wristFrame(buf);
            frames++;
          }
        }
        for (const v of [...views, body]) v.dispose();
        return { frames, board, poster };
      },
      { prior, film, times },
    );
    count = info.frames;
    writeFileSync("review/wrists.png", Buffer.from(info.board, "base64"));
    writeFileSync("checks/wrist-poster.png", Buffer.from(info.poster, "base64"));
  } finally {
    if (sink) sink.stdin.end();
  }
  if (!film) return;
  assert.equal((await closed)[0], 0);
  const stream = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-count_frames",
      "-show_entries",
      "stream=nb_read_frames,r_frame_rate",
      "-of",
      "json",
      file,
    ]),
  ).streams[0];
  assert.equal(count, 2536);
  assert.equal(+stream.nb_read_frames, count);
  assert.equal(stream.r_frame_rate, "60/1");
  console.log(file, count, "frames");
};
