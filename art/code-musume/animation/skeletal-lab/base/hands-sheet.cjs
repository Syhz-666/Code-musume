const fs = require("node:fs");
module.exports = async (p, browser) => {
  const times = [
    [0, 1, "r", "自然垂手"],
    [1, 2.3, "r", "右手托腮"],
    [2, 0.855, "r", "右手敲击"],
    [2, 1.09, "l", "左手敲击"],
    [3, 1.27, "l", "抬手等待"],
    [4, 0.89, "l", "挥手提醒"],
    [6, 1.7, "r", "手掌靠近胸口"],
    [3, 0.43, "l", "手掌侧转途中"],
  ];
  const path13 = "../base-v13/preview.html",
    fallback = "source/v13-hands.png";
  async function capture(page) {
    return await page.evaluate((rows) => {
      const { actor: a, data } = window.lab;
      const el = document.createElement("canvas");
      el.width = 600;
      el.height = 476;
      const v = poseView(el),
        c = document.createElement("canvas");
      c.width = 300;
      c.height = 238 * rows.length;
      const g = c.getContext("2d");
      g.imageSmoothingQuality = "high";
      g.fillStyle = "#dfe8f3";
      g.fillRect(0, 0, c.width, c.height);
      for (const [j, [i, t, k]] of rows.entries()) {
        const s = data.catalog[i];
        a.play(s.id, { loop: false, mix: 0 });
        a.update(t);
        const b = a.bone("palm." + k),
          r = (b.rotation * Math.PI) / 180;
        v.draw(a, { x: b.x + Math.cos(r) * 14, y: b.y + Math.sin(r) * 14, zoom: 5.54 });
        g.drawImage(el, 0, j * 238, 300, 238);
      }
      return c.toDataURL().split(",")[1];
    }, times);
  }
  if (fs.existsSync(path13)) {
    const old = await browser.newPage();
    try {
      await old.route(/^https?:/, (r) => r.abort());
      // Enable the same offscreen inspection entry point in a memory
      // copy of V13. Never alter the previous file or its saved poses.
      await old.setContent(
        fs
          .readFileSync(path13, "utf8")
          .replace("const stage=", "window.lab={actor,data};window.ready=true;return;const stage="),
      );
      await old.waitForFunction(() => window.ready);
      const prev = await capture(old);
      fs.writeFileSync(fallback, Buffer.from(prev, "base64"));
    } finally {
      await old.close();
    }
  }
  const src = fs.readFileSync(fallback).toString("base64"),
    current = await capture(p);
  const sheet = await p.evaluate(
    async ({ src, current, times }) => {
      const gallery = document.createElement("canvas"),
        g = gallery.getContext("2d");
      const w = 300,
        h = 238,
        gap = 19,
        head = 81,
        step = 304;
      gallery.width = (w * 2 + gap * 2) * 2;
      gallery.height = head + 4 * step + 12;
      g.fillStyle = "#f2f5fa";
      g.fillRect(0, 0, gallery.width, gallery.height);
      g.font = 'bold 24px "Microsoft YaHei UI"';
      g.fillStyle = "#152d4f";
      g.fillText("手指与掌心对照", 22, 37);
      g.font = '15px "Microsoft YaHei UI"';
      g.fillStyle = "#435c7a";
      g.fillText("同一动作时刻，按手掌中心放大。左右手以角色自身为准。", 22, 64);
      g.textAlign = "right";
      g.fillStyle = "#2a5d73";
      g.font = '600 14px "Segoe UI"';
      g.fillText("CODE-MUSUME    /    " + rig.data.rigVersion, gallery.width - 24, 39);
      g.textAlign = "left";
      g.imageSmoothingQuality = "high";
      const imgs = [];
      for (const txt of [src, current]) {
        const img = new Image();
        img.src = "data:image/png;base64," + txt;
        await img.decode();
        imgs.push(img);
      }
      for (const [j, [i, t, k, title]] of times.entries()) {
        const x = (w * 2 + gap * 2) * (j % 2) + gap,
          y = Math.floor(j / 2) * step + head;
        g.fillStyle = "#fff";
        g.beginPath();
        g.roundRect(x - 7, y, w * 2 + 14, h + 52, 10);
        g.fill();
        g.fillStyle = "#213b59";
        g.font = 'bold 16px "Microsoft YaHei UI"';
        g.textAlign = "left";
        g.fillText(title, x + 7, y + 27);
        g.font = '14px "Microsoft YaHei UI"';
        g.fillStyle = "#40618b";
        g.textAlign = "right";
        g.fillText("修正前  " + rig.labels[13], x + w - 10, y + 27);
        g.fillStyle = "#136b65";
        g.fillText("修正后  " + rig.data.rigVersion, x + 2 * w - 7, y + 27);
        for (let n = 0; n < 2; n++) g.drawImage(imgs[n], 0, j * h, w, h, x + n * w, y + 39, w, h);
        g.fillStyle = "#fff";
        g.fillRect(x + w - 1, y + 39, 2, h);
      }
      return gallery.toDataURL().split(",")[1];
    },
    { src, current, times },
  );
  fs.writeFileSync("hands.png", Buffer.from(sheet, "base64"));
};
