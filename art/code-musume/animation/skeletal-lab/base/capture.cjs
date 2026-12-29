const { chromium } = require("../../../../../apps/pet/node_modules/playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  { spawn } = require("node:child_process");
const { once } = require("node:events");
const { current, labels } = require("./versions.json");
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const p = await browser.newPage({
      viewport: { width: 1200, height: 870 },
      deviceScaleFactor: 1,
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route(/^https?:/, (r) => r.abort());
    const mode = process.argv[2] || "board";
    const save = (name, str) => fs.writeFileSync(name, Buffer.from(str, "base64"));
    if (mode === "ui") {
      const assert = require("node:assert/strict");
      await p.goto(require("node:url").pathToFileURL(path.resolve("preview.html")).href);
      await p.waitForFunction(() => window.ready || document.getElementById("status").textContent);
      assert.deepEqual(errors, []);
      assert.ok(await p.evaluate(() => window.ready));
      assert.ok((await p.title()).endsWith(labels[current]));
      assert.ok((await p.locator(".brand").textContent()).endsWith(labels[current]));
      assert.equal(await p.locator("[data-clip]").count(), 8);
      await p.locator("#scrub").evaluate((el) => {
        el.value = "3.5";
        el.dispatchEvent(new Event("input"));
      });
      await p.locator('[data-lens="torso"]').click();
      await p.locator("#bones").click();
      await p.screenshot({ path: "checks/idle-3.50-rig.png", fullPage: true });
      assert.equal(await p.locator("#time").textContent(), "3.50 / 10.13 s");
      await p.locator("#neutral").click();
      assert.equal(await p.locator("#headRoll").textContent(), "头部倾角 0.0°");
      assert.equal(await p.locator("#pause").textContent(), "播放");
      await p.screenshot({ path: "checks/neutral-rig.png", fullPage: true });
      await p.locator("#bones").click();
      await p.locator('[data-lens="full"]').click();
      await p.locator('[data-clip="thinking"]').click();
      await p.waitForTimeout(350);
      await p.locator("#poster").click();
      await p.screenshot({ path: "checks/ui.png", fullPage: true });
      for (const tag of ["face", "r", "l", "torso", "full"]) {
        await p.locator('[data-lens="' + tag + '"]').click();
        assert.equal(await p.locator("#camera [aria-pressed=true]").getAttribute("data-lens"), tag);
        if (tag === "torso") {
          await p.locator("#bones").click();
          assert.equal(await p.locator("#headRoll").textContent(), "头部倾角 -15.7°");
          await p.screenshot({ path: "checks/neck-rig.png", fullPage: true });
          await p.locator("#neutral").click();
          assert.equal(await p.locator("#label").textContent(), "思考中");
          assert.equal(await p.locator("#headRoll").textContent(), "头部倾角 0.0°");
          await p.locator("#poster").click();
          await p.locator("#bones").click();
        }
        if (tag === "face" || tag === "r" || tag === "torso")
          await p.screenshot({ path: "checks/lens-" + tag + ".png", fullPage: true });
      }
      const t0 = Number(await p.locator("#scrub").inputValue());
      await p.keyboard.press("ArrowRight");
      assert.ok(Math.abs(Number(await p.locator("#scrub").inputValue()) - t0 - 1 / 60) < 0.001);
      await p.keyboard.press("ArrowLeft");
      assert.ok(Math.abs(Number(await p.locator("#scrub").inputValue()) - t0) < 0.001);
      await p.locator("#bones").click();
      await p.locator("#hair").click();
      await p.screenshot({ path: "checks/rig.png", fullPage: true });
      await p.locator('[data-clip="working"]').click();
      await p.waitForFunction(() => document.querySelector("#label").textContent === "干活中");
      await p.waitForTimeout(100);
      await p.locator("#poster").click();
      await p.screenshot({ path: "checks/typing-ui.png", fullPage: true });
      await p.locator("#bones").click();
      await p.locator("#hair").click();
      await p.locator('[data-lens="l"]').click();
      await p.screenshot({ path: "checks/typing-hand.png", fullPage: true });
      await p.locator('[data-lens="full"]').click();
      await p.locator('[data-speed=".25"]').click();
      await p.locator("#pause").click();
      await p.waitForTimeout(380);
      await p.locator("#pause").click();
      const t = Number(await p.locator("#scrub").inputValue());
      assert.ok(t > 1.33 && t < 1.6, "quarter-speed clock " + t);
      await p.locator('[data-speed="1"]').click();
      await p.locator("#segments button").last().click();
      assert.equal(await p.locator("#phase").textContent(), "收势");
      await p.keyboard.press("Space");
      await p.waitForFunction(() => document.querySelector("#label").textContent === "陪着你");
      await p.keyboard.press("4");
      await p.locator("#poster").click();
      assert.equal(await p.locator("#label").textContent(), "等你处理");
      await p.locator("#bones").click();
      await p.locator("#neutral").click();
      await p.locator("#bones").click();
      await p.locator("#reel").click();
      assert.equal(await p.locator("#reel").textContent(), "停止演示");
      await p.waitForTimeout(300);
      await p.setViewportSize({ width: 405, height: 855 });
      await p.screenshot({ path: "checks/mobile.png", fullPage: true });
      await p.locator('[data-lens="torso"]').click();
      await p.screenshot({ path: "checks/mobile-torso.png", fullPage: true });
      const overlap = await p.evaluate(() => {
        const a = document.querySelector("#active").getBoundingClientRect(),
          b = document.querySelector("#camera").getBoundingClientRect();
        return a.bottom > b.top && b.bottom > a.top && a.right > b.left;
      });
      assert.equal(overlap, false);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log("ui ok");
      return;
    }
    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(
          ["profile13", "body13"].includes(mode) ? "../base-v13/preview.html" : "preview.html",
        ),
      ).href + "#review",
    );
    await p.waitForFunction(() => window.ready || document.getElementById("status").textContent);
    await p.evaluate(async (labels) => {
      const { data, actor: a } = window.lab;
      const el = document.createElement("canvas");
      el.width = 1280;
      el.height = 1600;
      const view = poseView(el);
      const out = document.createElement("canvas");
      out.width = 640;
      out.height = 800;
      const c = out.getContext("2d");
      c.imageSmoothingQuality = "high";
      const sample = (spec, t, zoom = 2, x = 0, y = 351) => {
        a.play(spec.id, { loop: false, mix: 0 });
        a.update(t);
        view.draw(a, { x, y, zoom });
        return el;
      };
      window.rig = {
        labels,
        data,
        a,
        sample,
        el,
        out,
        c,
        sampleDirect: () => view.draw(a, { x: 0, y: 351, zoom: 2 }),
      };
      window.pose = (spec, t) => {
        sample(spec, t);
        c.fillStyle = "#e0e9f4";
        c.fillRect(0, 0, 640, 800);
        c.drawImage(el, 0, 0, 640, 800);
        return out;
      };
    }, labels);
    if (
      mode === "face" ||
      mode === "hand" ||
      mode === "blink" ||
      mode === "palm" ||
      mode === "compare"
    ) {
      const result = await p.evaluate((type) => {
        const { data, a, sample } = rig,
          b = document.createElement("canvas"),
          g = b.getContext("2d");
        const rows =
          type === "face"
            ? [
                [0, 0, 3.45],
                [0, 3.655, 3.45],
                [1, 3, 0.0],
                [2, 1.42, 0],
                [3, 2.03, 0],
                [5, 1.36, 0],
                [6, 2.35, 0],
                [7, 2.29, 0],
              ]
            : type === "blink"
              ? [3.24, 3.322, 3.36, 3.394, 3.427, 3.46, 3.5, 3.54, 3.85, 3.9, 3.956, 4.05].map(
                  (t) => [0, t, 0],
                )
              : type === "hand"
                ? [
                    [0, 1],
                    [0, 1, 1],
                    [1, 2.3],
                    [2, 1],
                    [2, 1.2, 1],
                    [3, 1.27, 1],
                    [4, 0.89, 1],
                    [6, 1.7],
                  ]
                : type === "palm"
                  ? [1, 2, 3, 4, 6].flatMap((idx) =>
                      [0.06, 0.26, 0.41, 0.49, 0.57, 0.68, 0.79, 1].map((t) => [
                        idx,
                        t * (data.catalog[idx].enter || 0.81),
                        +(idx === 3 || idx === 4),
                      ]),
                    )
                  : data.catalog.map((s, i) => [i, s.poster]);
        const hands = type === "hand" || type === "palm",
          fine = type === "face" || type === "hand",
          cols = fine ? 2 : type === "palm" ? 8 : 4;
        const w = hands ? (fine ? 540 : 200) : fine ? 765 : 405,
          h = hands ? (fine ? 476 : 215) : fine ? 505 : 294;
        b.width = w * cols;
        b.height = h * Math.ceil(rows.length / cols);
        for (const [i, [index, t, l]] of rows.entries()) {
          const spec = data.catalog[index],
            x = (i % cols) * w,
            y = Math.floor(i / cols) * h;
          a.play(spec.id, { loop: false, mix: 0 });
          a.update(t);
          const pos = a.bone(hands ? (l === 1 ? "palm.l" : "palm.r") : "expression");
          const shift = hands ? 13 : 7,
            theta = (pos.rotation * Math.PI) / 180;
          const px = hands ? pos.x + shift * Math.cos(theta) : pos.x,
            py = hands ? pos.y + shift * Math.sin(theta) : pos.y - 6;
          const z = hands ? (fine ? 5.7 : 2.38) : fine ? 3.51 : 1.85;
          sample(spec, t, z, px, py);
          g.fillStyle = "#dee6f1";
          g.fillRect(x, y, w, h);
          g.drawImage(rig.el, (1280 - w) / 2, (1600 - h) / 2, w, h, x, y, w, h);
          g.fillStyle = "#225986";
          g.font = '13px "Segoe UI"';
          g.fillText(spec.id + "  " + t.toFixed(3), x + 6, y + 16);
        }
        return b.toDataURL().split(",")[1];
      }, mode);
      save("review/" + mode + ".png", result);
    }
    for (const variant of ["board", "detail"])
      if (mode === variant || mode === "review") {
        const shots = await p.evaluate((detail) => {
          const { data, sample } = rig,
            board = document.createElement("canvas");
          const cols = 4,
            w = detail ? 379 : 370,
            h = detail ? 405 : 480;
          board.width = cols * w;
          board.height = h * 2;
          const g = board.getContext("2d");
          g.imageSmoothingQuality = "high";
          for (const [i, spec] of data.catalog.entries()) {
            const x = (i % cols) * w,
              y = Math.floor(i / cols) * h;
            g.fillStyle = (i + Math.floor(i / 4)) % 2 ? "#dbe5f4" : "#eaf0f8";
            g.fillRect(x, y, w, h);
            if (detail) {
              const el = sample(spec, spec.poster, 1.16, i === 3 || i === 4 ? 34 : 0, 425);
              g.drawImage(el, (1280 - w) / 2, (1600 - h) / 2, w, h, x, y, w, h);
            } else {
              g.drawImage(sample(spec, spec.poster), 0, 0, 1280, 1600, x + 11, y + 36, 348, 435);
              g.fillStyle = "#263d5b";
              g.font = '600 18px "Microsoft YaHei UI"';
              g.fillText("0" + (i + 1) + "   " + spec.label, x + 19, y + 29);
            }
          }
          return board.toDataURL().split(",")[1];
        }, variant === "detail");
        save(variant + ".png", shots);
      }
    if (mode === "phase" || mode === "review") {
      const img = await p.evaluate(() => {
        const { data, sample } = rig,
          c = document.createElement("canvas");
        c.width = 1600;
        c.height = 1680;
        const g = c.getContext("2d");
        g.imageSmoothingQuality = "high";
        for (const [i, s] of data.catalog.entries()) {
          const t = s.enter
            ? [
                0.25 * s.enter,
                0.5 * s.enter,
                0.72 * s.enter,
                s.enter,
                s.poster,
                s.enter + 0.68 * s.hold,
                s.total - 0.6 * s.exit,
                s.total - 0.33 * s.exit,
              ]
            : s.id === "notification"
              ? [0.37, 0.61, 0.84, 1.09, 1.43, 1.73, 2.15, 2.42]
              : Array.from({ length: 8 }, (_, j) => (s.total * (j + 1)) / 9);
          for (const [j, sec] of t.entries()) {
            g.fillStyle = (i + j) % 2 ? "#dbe5f4" : "#eaf0f8";
            g.fillRect(j * 200, i * 210, 200, 210);
            g.drawImage(
              sample(s, sec, 1.044, 14, 403),
              430,
              579,
              420,
              442,
              j * 200,
              i * 210,
              200,
              210,
            );
          }
        }
        return c.toDataURL().split(",")[1];
      });
      save("checks/phase.png", img);
    }
    if (mode === "proof" || mode === "inspection")
      await require("./proof.cjs")(p, mode === "inspection");
    if (["posture", "compare-motion", "test-takes", "focus"].includes(mode))
      await require("./posture-proof.cjs")(p, mode);
    if (mode === "face-balance") await require("./lab/face-balance.cjs")(p);
    if (mode === "portrait") await require("./lab/portrait.cjs")(p);
    if (mode === "compare-head") await require("./lab/compare-head.cjs")(p);
    if (mode === "wrists") await require("./lab/wrist-review.cjs")(p);
    if (mode === "wrist-pixels") await require("./lab/wrist-pixels.cjs")(p);
    if (mode === "compare-turns") await require("./lab/compare-turns.cjs")(p);
    if (mode === "handoffs") await require("./handoffs.cjs")(p);
    if (mode === "coverage") await require("./neck-coverage.cjs")(p);
    if (mode === "history") await require("./facial-change.cjs")(p);
    if (mode === "desktop-size") await require("./desktop-scale.cjs")(p);
    if (mode === "export-pet") await require("./lab/desktop-assets.cjs")(p);
    if (mode === "study") await require("./hands-sheet.cjs")(p, browser);
    if (mode === "body13" || mode === "body14")
      await require("./lab/body-rig.cjs")(p, mode.slice(-2));
    if (mode === "pair-ui") await require("./lab/check-pair.cjs")(p);
    if (mode === "png") await require("./lab/png-compare.cjs")(p);
    if (mode === "png-film") await require("./lab/png-film.cjs")(p);
    if (["profile13", "profile20"].includes(mode))
      await require("./lab/profile-rig.cjs")(p, mode.slice(-2));
    if (mode === "eye-sheet") await require("./lab/eye-sheet.cjs")(p);
    if (mode === "metrics") await require("./performance.cjs")(p);
    if (mode === "seams") await require("./seams.cjs")(p);
    if (mode === "match") {
      const docs = JSON.parse(fs.readFileSync("source/detail.json"));
      const samples = docs.map((r) => ({
        ...r,
        url: "data:image/png;base64," + fs.readFileSync(r.file).toString("base64"),
      }));
      const sheet = await p.evaluate(async (rows) => {
        const { data, sample } = rig,
          gallery = document.createElement("canvas");
        const w = 280,
          h = 215,
          gap = 19,
          head = 81,
          step = 278;
        gallery.width = (w * 2 + gap * 2) * 2;
        gallery.height = head + 5 * step + 12;
        const g = gallery.getContext("2d");
        g.fillStyle = "#f2f5fa";
        g.fillRect(0, 0, gallery.width, gallery.height);
        g.font = 'bold 24px "Microsoft YaHei UI"';
        g.fillStyle = "#152d4f";
        g.fillText("八态表情对照", 22, 37);
        g.font = '15px "Microsoft YaHei UI"';
        g.fillStyle = "#435c7a";
        g.fillText("每组左侧为睡衣原动画，右侧为基础形象骨骼版。", 22, 64);
        g.textAlign = "right";
        g.fillStyle = "#2a5d73";
        g.font = '600 14px "Segoe UI"';
        g.fillText("CODE-MUSUME    /    " + data.rigVersion, gallery.width - 24, 39);
        g.textAlign = "left";
        g.imageSmoothingQuality = "high";
        for (const [j, { i, sec, url }] of rows.entries()) {
          const x = (w * 2 + gap * 2) * (j % 2) + gap,
            y = Math.floor(j / 2) * step + head,
            s = data.catalog[i];
          const img = new Image();
          img.src = url;
          await img.decode();
          g.fillStyle = "#fff";
          g.beginPath();
          g.roundRect(x - 7, y, w * 2 + 14, h + 52, 10);
          g.fill();
          g.fillStyle = "#213b59";
          g.font = 'bold 16px "Microsoft YaHei UI"';
          g.fillText(s.label + (j === 1 ? " · 眨眼" : j === 5 ? " · 眨眼" : ""), x + 7, y + 27);
          g.font = '14px "Microsoft YaHei UI"';
          g.fillStyle = "#40618b";
          g.textAlign = "right";
          g.fillText("原动画", x + w - 10, y + 27);
          g.fillStyle = "#136b65";
          g.fillText(data.rigVersion, x + 2 * w - 7, y + 27);
          g.textAlign = "left";
          g.fillStyle = "#dee6f1";
          g.fillRect(x, y + 39, 2 * w, h);
          g.drawImage(img, 12, 31, w, h, x, y + 39, w, h);
          const canvas = sample(s, sec, 2, 0, 500.5);
          g.drawImage(canvas, 640 - w, 800 - h, w * 2, h * 2, x + w, y + 39, w, h);
          g.fillStyle = "#fff";
          g.fillRect(x + w - 1, y + 39, 2, h);
        }
        return gallery.toDataURL().split(",")[1];
      }, samples);
      save("expressions.png", sheet);
    }
    // The labeled concatenation samples [0,T) to avoid a duplicated pose
    // between states. The individual clean clips also include T for review.
    if (mode === "video" || mode === "clips") await require("./lab/closed-clips.cjs")(p);
    if (mode === "video" || mode === "reel") {
      const catalog = await p.evaluate(() => {
        const b = document.createElement("canvas");
        b.width = 760;
        b.height = 854;
        const g = b.getContext("2d");
        g.imageSmoothingQuality = "high";
        window.frame = (i, t) => {
          const s = rig.data.catalog[i],
            a = rig.a;
          if (t === 0) a.play(s.id, { loop: false, mix: 0 });
          a.update(Math.max(0, t - a.time));
          g.fillStyle = "#eef3fa";
          g.fillRect(0, 0, b.width, b.height);
          rig.sampleDirect();
          g.drawImage(rig.el, 60, 34, 640, 800);
          g.textBaseline = "middle";
          g.fillStyle = "#35568c";
          g.font = '600 16px "Microsoft YaHei UI"';
          g.fillText("0" + (i + 1) + "  /  08", 29, 38);
          g.fillStyle = "#183451";
          g.font = '600 24px "Microsoft YaHei UI"';
          g.fillText(s.label, 28, 73);
          g.font = '16px "Microsoft YaHei UI"';
          g.fillStyle = "#527297";
          const phase = s.once
            ? "完整动作"
            : t < s.enter
              ? "进入"
              : t < s.enter + s.hold
                ? "持续"
                : "收势";
          g.fillText(phase, 659, 44);
          g.fillStyle = "#c7d5e8";
          g.fillRect(28, 824, 704, 4);
          g.fillStyle = "#547fc0";
          g.fillRect(28, 824, (704 * (i + t / s.total)) / 8, 4);
          return b.toDataURL().split(",")[1];
        };
        return rig.data.catalog;
      });
      fs.mkdirSync("review/reel", { recursive: true });
      for (const [i, s] of catalog.entries()) {
        const name = "review/reel/" + s.id + ".mp4";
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
            "14",
            "-preset",
            "veryfast",
            "-movflags",
            "+faststart",
            name,
          ],
          { stdio: ["pipe", "inherit", "inherit"] },
        );
        const closed = once(ff, "close");
        const total = Math.round(s.total * 60);
        for (let frame = 0; frame < total; frame++) {
          const buf = Buffer.from(
            await p.evaluate(
              ([idx, sec]) => window.frame(idx, sec),
              [i, (frame * s.total) / total],
            ),
            "base64",
          );
          if (!ff.stdin.write(buf)) await once(ff.stdin, "drain");
        }
        ff.stdin.end();
        if ((await closed)[0]) throw Error("encode failed " + name);
        console.log(s.id, total);
      }
      fs.writeFileSync(
        "review/reel/list.txt",
        catalog.map((s) => "file " + s.id + ".mp4").join(String.fromCharCode(10)),
      );
      require("child_process").execFileSync("ffmpeg", [
        "-v",
        "error",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        "review/reel/list.txt",
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        "-y",
        "motions.mp4",
      ]);
    }
    if (errors.length) throw Error(errors.join("\n"));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
