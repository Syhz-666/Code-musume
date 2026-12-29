// Diagnostic contact sheet showing the source and both skeletal versions.
// Recenter each close-up at the same point on the bridge of the nose.
const fs = require("node:fs");
module.exports = async (p) => {
  const rows = JSON.parse(fs.readFileSync("source/detail.json")).map((r) => ({
    ...r,
    src: fs.readFileSync(r.file).toString("base64"),
  }));
  const v13 = fs.readFileSync("../base-v13/checks/character.json", "utf8");
  const result = await p.evaluate(
    async ({ rows, v13 }) => {
      const old = await RigPlayer.loadCharacter(JSON.parse(v13)),
        next = rig.a;
      const b = document.createElement("canvas"),
        g = b.getContext("2d");
      const view = document.createElement("canvas");
      view.width = 488;
      view.height = 370;
      const lens = poseView(view);
      b.width = 1468;
      b.height = 1323;
      g.imageSmoothingQuality = "high";
      g.fillStyle = "#eff4f9";
      g.fillRect(0, 0, b.width, b.height);
      const txt = (s, x, y, color, size = 16, w = 500, align = "left") => {
        g.font = w + " " + size + 'px "Microsoft YaHei UI"';
        g.textAlign = align;
        g.fillStyle = color;
        g.fillText(s, x, y);
      };
      txt("同一时刻的表情", 21, 40, "#15304d", 26, 650);
      txt(
        `每组从左到右为睡衣原动画、${rig.labels[13]}、${rig.data.rigVersion}。特写以眼睛中间为中心，保留实际头部倾角。`,
        21,
        70,
        "#466687",
        16,
      );
      for (const [j, q] of rows.entries()) {
        const s = rig.data.catalog[q.i],
          x = 18 + 726 * (j % 2),
          y = 88 + 246 * Math.floor(j / 2);
        g.fillStyle = "#fff";
        g.beginPath();
        g.roundRect(x, y, 706, 232, 11);
        g.fill();
        txt(s.label, x + 12, y + 27, "#1a3a62", 17, 650);
        txt(q.sec.toFixed(2) + " s", x + 220, y + 27, "#5e7893", 15, 400, "right");
        txt(rig.labels[13], x + 261, y + 27, "#637c95", 16, 550);
        txt(rig.data.rigVersion, x + 490, y + 27, "#19766d", 16, 650);
        const orig = new Image();
        orig.src = "data:image/png;base64," + q.src;
        await orig.decode();
        g.drawImage(orig, 13, 34, 278, 222, x + 9, y + 40, 228, 182);
        for (const [k, a] of [old, next].entries()) {
          a.play(s.id, { mix: 0, loop: false });
          a.update(q.sec);
          const h = a.bone("expression"),
            X = h.x,
            Y = h.y - 17.7;
          lens.draw(a, { x: X, y: Y, zoom: 1.64 });
          g.fillStyle = "#dfe9f4";
          g.fillRect(x + 239 + k * 230, y + 40, 228, 182);
          g.drawImage(view, 16, 3, 456, 364, x + 239 + k * 230, y + 40, 228, 182);
        }
      }
      return b.toDataURL().split(",")[1];
    },
    { rows, v13 },
  );
  fs.writeFileSync("facial-change.png", Buffer.from(result, "base64"));
};
