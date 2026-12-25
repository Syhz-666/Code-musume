// Same timestamps as the main review, sampled from the registered 192x208
// sprite cells. Show the actual 144x156 output on light and dark fields.
module.exports = async (p) => {
  const fs = require("node:fs"),
    root = "../../../../../apps/pet/assets/homewear-original/";
  const form = JSON.parse(fs.readFileSync(root + "musume.json")).forms[0];
  const clock = JSON.parse(fs.readFileSync("source/measurements.json"));
  const catalog = await p.evaluate(() => rig.data.catalog);
  const list = [
    [0, 1.79],
    [0, 3.65],
    [1, 2.3],
    [1, 4.99],
    [2, 1.33],
    [3, 0.419],
    [3, 1.43],
    [4, 0.87],
    [5, 1.43],
    [6, 1.375],
    [7, 2.4],
    [7, 4.65],
  ];
  const pictures = list.map(([i, t]) => {
    const s = catalog[i],
      rows = clock[s.id];
    const ref = rows.reduce((a, b) => (Math.abs(a.t - t) < Math.abs(b.t - t) ? a : b));
    const clip = form.clips[s.id + (ref.seg === "hold" ? "" : ref.seg)];
    const cell = clip.row * form.columns + clip.column + ref.idx;
    return { i, t, cell, image: clip.image || form.image };
  });
  const sheet = await p.evaluate(
    async ({ cols, w, h, rows, images }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 970;
      canvas.height = 929;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#f2f6fa";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#193550";
      ctx.font = 'bold 22px "Microsoft YaHei UI"';
      ctx.fillText("桌宠尺寸下的动作", 18, 35);
      ctx.fillStyle = "#476281";
      ctx.font = '15px "Microsoft YaHei UI"';
      ctx.fillText("左侧为已安装的睡衣图集，右侧为基础形象骨骼版。每格 144 × 156 像素。", 18, 62);
      const loaded = {};
      for (const [n, url] of Object.entries(images)) {
        const src = new Image();
        loaded[n] = src;
        src.src = url;
        await src.decode();
      }
      for (const [j, { i, t, image, cell }] of rows.entries()) {
        const s = rig.data.catalog[i],
          x = 16 + 314 * (j % 3),
          y = 79 + 212 * Math.floor(j / 3);
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.roundRect(x, y, 306, 202, 10);
        ctx.fill();
        ctx.fillStyle = "#224060";
        ctx.font = '600 15px "Microsoft YaHei UI"';
        ctx.fillText(s.label, x + 12, y + 25);
        ctx.fillStyle = "#587495";
        ctx.font = '14px "Segoe UI"';
        ctx.fillText(t.toFixed(2) + " s", x + 248, y + 25);
        ctx.fillStyle = (j + Math.floor(j / 3)) % 3 === 1 ? "#23354e" : "#e4ebf4";
        ctx.fillRect(x + 8, y + 37, 144, 156);
        ctx.fillRect(x + 154, y + 37, 144, 156);
        ctx.drawImage(
          loaded[image],
          (cell % cols) * w,
          Math.floor(cell / cols) * h,
          w,
          h,
          x + 8,
          y + 37,
          144,
          156,
        );
        const model = rig.sample(s, t);
        ctx.drawImage(model, x + 154 + 9.6, y + 37, 124.8, 156);
      }
      return canvas.toDataURL().split(",")[1];
    },
    {
      cols: form.columns,
      w: form.cellWidth,
      h: form.cellHeight,
      rows: pictures,
      images: Object.fromEntries(
        [...new Set(pictures.map((p) => p.image))].map((name) => [
          name,
          "data:image/png;base64," + fs.readFileSync(root + name).toString("base64"),
        ]),
      ),
    },
  );
  fs.writeFileSync("desktop-size.png", Buffer.from(sheet, "base64"));
};
