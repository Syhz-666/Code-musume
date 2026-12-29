const fs = require("node:fs");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const assert = require("node:assert/strict");
module.exports = async (page, specs) => {
  const tests = JSON.parse(fs.readFileSync("runtime.json"));
  const points = Object.fromEntries(tests.turns.map((s) => [s.id, s.entry.worst.t]));
  const N = 78;
  await page.evaluate(
    ({ points, N }) => {
      const { all, c, player: p, a } = audit;
      const src = c(640, 800),
        view = poseView(src);
      const W = 1280,
        H = 960,
        col = 308,
        gap = 8,
        L = 12;
      const font = (n, b = 500) =>
        b + " " + n + 'px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';
      const mark = ["循环回接", "切到下一段", "收到切换请求"];
      const titles = [
        "持续动作  /  六个循环接点",
        "完整动作  /  收势后进入下一段",
        "切回待机  /  比较两种切换时机",
      ];
      const deck = [
        "右侧两格放大观察手指",
        "按动作室顺序连续播放",
        "上排在保持时切换，下排在抬手时切换",
      ];
      const named = [0, 1, 2, 3, 6, 7];
      const order = [1, 2, 3, 6];
      const grids = [];
      for (let count = 0; count < N; count++) {
        const x = c(W, H);
        const ctx = x.getContext("2d", { willReadFrequently: true, alpha: false });
        ctx.imageSmoothingQuality = "high";
        grids.push(ctx);
      }
      const getBox = (i) => ({ x: L + (col + gap) * (i % 4) + 6, y: 94 + 430 * Math.floor(i / 4) });
      function title(sec, n, marker) {
        const g = grids[n],
          pos = (n - marker) / 60,
          shade = pos < 0 ? "#446288" : "#13766f";
        g.fillStyle = "#f2f5f8";
        g.fillRect(0, 0, W, H);
        g.textAlign = "left";
        g.textBaseline = "middle";
        g.fillStyle = "#15324a";
        g.font = font(27, 700);
        g.fillText(titles[sec], 25, 34);
        g.font = font(18);
        g.fillStyle = "#4c6278";
        g.fillText(deck[sec], 465, 35);
        g.textAlign = "right";
        g.fillStyle = shade;
        g.font = font(21, 700);
        g.fillText(
          mark[sec] +
            "   " +
            (pos < 0 ? "−" : pos > 0 ? "+" : "±") +
            Math.abs(pos).toFixed(3) +
            " s",
          1252,
          34,
        );
        g.fillStyle = "#d8e2e9";
        g.fillRect(24, 66, W - 48, 4);
        const progress = (i) => 24 + (i * (W - 48)) / (N - 1);
        g.fillStyle = shade;
        g.fillRect(24, 66, progress(n) - 24, 4);
        g.fillStyle = "#c17237";
        g.fillRect(progress(marker) - 2, 59, 4, 18);
        g.fillStyle = shade;
        g.beginPath();
        g.arc(progress(n), 68, 6, 0, Math.PI * 2);
        g.fill();
        for (let i = 0; i < 8; i++) {
          const { x, y } = getBox(i);
          g.fillStyle = "#dfe8f2";
          g.beginPath();
          g.roundRect(x, y, col, 420, 10);
          g.fill();
          g.fillStyle =
            sec === 2 && i >= 4 ? "#8d4720" : sec === 0 && i % 4 === 3 ? "#10665f" : "#223e5b";
          g.textAlign = "center";
          g.font = font(19, 600);
          let text = "";
          if (sec === 0)
            text = [
              "陪着你",
              "思考中",
              "干活中",
              "放大 · 双手敲击",
              "等你处理",
              "这轮遇到问题",
              "休息一会儿",
              "放大 · 右手放松",
            ][i];
          if (sec === 1) text = all[i].label + "  →  " + all[(i + 1) % 8].label;
          if (sec === 2)
            text = all[order[i % 4]].label + "   /   " + (i >= 4 ? "抬手途中" : "正常收势");
          g.fillText(text, x + col / 2, y + 24);
        }
      }
      function paint(g, i, detail) {
        const { x, y } = getBox(i);
        if (!detail) g.drawImage(src, 0, 0, 640, 800, x + col / 2 - 148, y + 45, 296, 370);
        else {
          const cx = detail === 1 ? 320 : 201,
            cy = detail === 1 ? 437 : 509;
          const scale = detail === 1 ? 1.51 : 2.74;
          const w = 288,
            h = 354;
          g.save();
          g.beginPath();
          g.roundRect(x + 10, y + 50, w, h, 8);
          g.clip();
          g.fillStyle = "#c9d9e8";
          g.fillRect(x + 10, y + 50, w, h);
          g.drawImage(
            src,
            cx - w / (2 * scale),
            cy - h / (2 * scale),
            w / scale,
            h / scale,
            x + 10,
            y + 50,
            w,
            h,
          );
          g.restore();
        }
      }
      window.section = (sec) => {
        const marker = sec === 2 ? 21 : 36;
        for (let n = 0; n < N; n++) title(sec, n, marker);
      };
      window.part = ([sec, j]) => {
        const marker = sec === 2 ? 21 : 36;
        const i = sec === 0 ? named[j] : sec === 1 ? j : order[j % 4];
        const s = all[i];
        p.repeat(false);
        if (sec === 0) p.seek(s.id, s.enter + s.hold - marker / 60);
        if (sec === 1) {
          p.reel();
          p.advance(all.slice(0, i + 1).reduce((v, b) => v + b.total, 0) - marker / 60);
        }
        if (sec === 2) p.seek(s.id, (j < 4 ? s.poster : points[s.id]) - marker / 60);
        if (p.state.id !== s.id) throw Error("wrong start " + s.id);
        let event = null;
        for (let n = 0; n < N; n++) {
          if (n) p.advance(1 / 60);
          if (n === marker) {
            if (sec === 2) p.change("idle");
            event = { id: p.state.id, t: p.clock, laps: p.laps, phase: p.phase() };
            if (sec === 0 && (p.laps !== 1 || Math.abs(p.clock - s.enter) > 0.000001))
              throw Error("wrong loop " + s.id);
            if (sec === 1 && (p.state.id !== all[(i + 1) % 8].id || Math.abs(p.clock) > 0.000001))
              throw Error("wrong switch " + s.id);
          }
          view.draw(a, { x: 0, y: 351, zoom: 1 });
          paint(grids[n], sec === 0 && j > 2 ? j + 1 : j, 0);
          if (!sec && i === 2) paint(grids[n], 3, 1);
          if (!sec && i === 7) paint(grids[n], 7, 2);
        }
        if (sec === 2 && p.state.id !== "idle") throw Error("wrong target " + s.id);
        return event;
      };
      window.savePage = (n) => grids[n].canvas.toDataURL().split(",")[1];
    },
    { N, points },
  );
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
      "13",
      "-preset",
      "fast",
      "-threads",
      "4",
      "-movflags",
      "+faststart",
      "seams.mp4",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const done = once(ff, "close"),
    events = [];
  try {
    for (let i = 0; i < 3; i++) {
      await page.evaluate((i) => section(i), i);
      const row = [];
      for (let j = 0; j < (i === 0 ? 6 : 8); j++)
        row.push(await page.evaluate((args) => part(args), [i, j]));
      console.log(i, row.map((s) => s.id + " " + s.t.toFixed(3)).join(", "));
      events.push(row);
      for (let n = 0; n < N; n++) {
        const data = Buffer.from(await page.evaluate((n) => savePage(n), n), "base64");
        if (n === (i === 2 ? 21 : 36))
          fs.writeFileSync(["loops.png", "handoff.png", "interrupt.png"][i], data);
        if (!ff.stdin.write(data)) await once(ff.stdin, "drain");
      }
    }
    fs.writeFileSync("events.json", JSON.stringify(events, null, 2));
  } finally {
    ff.stdin.end();
  }
  assert.equal((await done)[0], 0);
};
