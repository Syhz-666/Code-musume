const fs = require("node:fs");
const pair = require("./png-pair.cjs");
const assets = require("./png-assets.cjs");
module.exports = async (p) => {
  await p.addScriptTag({ content: pair.toString() });
  await p.evaluate(async (form) => {
    window.pairs = await pngPair(lab.actor, lab.data, form);
  }, assets());
  for (const [key, lens, rows] of [
    [
      "atlas-face",
      "face",
      [
        [0, 0],
        [1, 3.16667],
        [2, 1.75],
        [3, 1.50758],
        [4, 0.91667],
        [5, 1.41667],
        [6, 1.375],
        [7, 2.66667],
      ],
    ],
    [
      "atlas-contact",
      "face",
      [
        [1, 1.08334],
        [1, 1.14584],
        [1, 1.22917],
        [1, 1.25],
        [1, 6.20834],
        [1, 6.25],
        [1, 6.35],
        [1, 6.4],
      ],
    ],
    [
      "atlas-recovery",
      "face",
      [
        [2, 4.5],
        [2, 4.51667],
        [2, 4.53334],
        [2, 4.56667],
        [6, 5.20834],
        [6, 5.24167],
        [6, 5.25834],
        [6, 5.29167],
      ],
    ],
    [
      "atlas-blink",
      "face",
      [
        [0, 3.625],
        [1, 4.75],
        [1, 5.08334],
        [1, 5.375],
        [3, 2.25758],
        [5, 0.79167],
        [6, 5.242],
        [7, 0.5],
      ],
    ],
    [
      "atlas-body",
      "full",
      [
        [0, 0],
        [1, 3.16667],
        [2, 1.75],
        [3, 1.50758],
        [4, 0.91667],
        [5, 1.41667],
        [6, 1.375],
        [7, 2.66667],
      ],
    ],
  ]) {
    const png = await p.evaluate(
      ({ rows, lens }) => {
        const { catalog, draw, find } = pairs;
        const body = lens === "full",
          cols = body ? 4 : 2;
        const w = body ? 185 : 300,
          h = body ? 310 : 210;
        const canvas = document.createElement("canvas");
        canvas.width = (2 * w + 10) * cols - 10;
        canvas.height = ((h + 46) * rows.length) / cols - 10;
        const g = canvas.getContext("2d");
        g.fillStyle = "#fff";
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.textBaseline = "middle";
        for (const [n, [i, t]] of rows.entries()) {
          const s = catalog[i],
            x = (n % cols) * (2 * w + 10),
            y = Math.floor(n / cols) * (h + 46);
          const frame = s.frames[find(s, t)];
          g.fillStyle = "#e9eff7";
          g.fillRect(x, y + 36, 2 * w, h);
          g.fillStyle = "#1e3a56";
          g.fillRect(x, y, 2 * w, 36);
          g.fillStyle = "#e6efff";
          g.textAlign = "left";
          g.font = '600 15px "Microsoft YaHei UI"';
          g.fillText("PNG 原片", x + 13, y + 19);
          g.fillStyle = "#fff";
          g.textAlign = "center";
          g.fillText(s.label + "   " + frame.t.toFixed(2) + " s", x + w, y + 19);
          g.fillStyle = "#a2e9d8";
          g.textAlign = "right";
          g.fillText("动作骨架", x + 2 * w - 13, y + 19);
          draw(g, i, frame.t, x, y + 36, w, h, lens);
          g.fillStyle = "#fff";
          g.fillRect(x + w - 1, y + 36, 2, h);
        }
        return canvas.toDataURL().split(",")[1];
      },
      { rows, lens },
    );
    fs.writeFileSync("review/" + key + ".png", Buffer.from(png, "base64"));
  }
};
