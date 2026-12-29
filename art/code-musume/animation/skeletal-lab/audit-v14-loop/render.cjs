const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("../../../../../apps/pet/node_modules/playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const task = process.argv[2] || "check";
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 870 },
      deviceScaleFactor: 1,
    });
    const err = [];
    page.on("pageerror", (e) => err.push(e.message));
    await page.route(/^https?:/, (r) => r.abort());
    await page.goto(pathToFileURL(path.resolve("../base-v14/preview.html")).href + "#review");
    await page.waitForFunction(() => window.ready || document.getElementById("status").textContent);
    assert.ok(await page.evaluate(() => window.ready));
    const specs = await page.evaluate(() => {
      const { actor: a, data } = lab;
      const c = (w, h) => {
        const b = document.createElement("canvas");
        b.width = w;
        b.height = h;
        return b;
      };
      const paper = c(1280, 1600),
        view = poseView(paper),
        gl = paper.getContext("webgl2");
      const intermediate = c(288, 312),
        mini = c(144, 156);
      const half = intermediate.getContext("2d", { willReadFrequently: true }),
        m = mini.getContext("2d", { willReadFrequently: true });
      const player = makePlayer(a),
        all = data.catalog;
      const draw = () => {
        view.draw(a, { x: 0, y: 351, zoom: 2 });
        half.clearRect(0, 0, 288, 312);
        half.imageSmoothingQuality = "high";
        half.drawImage(paper, 144 - 640 * 0.195, 0, 1280 * 0.195, 312);
        m.clearRect(0, 0, 144, 156);
        m.imageSmoothingQuality = "high";
        m.drawImage(intermediate, 0, 0, 144, 156);
      };
      const raw = () => {
        draw();
        const hi = new Uint8Array(1280 * 1600 * 4);
        gl.readPixels(0, 0, 1280, 1600, gl.RGBA, gl.UNSIGNED_BYTE, hi);
        if (gl.getError() !== gl.NO_ERROR) throw Error("Cannot capture WebGL surface");
        let area = 0;
        for (let j = 3; j < hi.length; j += 4) if (hi[j] > 100) area++;
        if (area < 165000) throw Error("Empty render: " + area);
        return { hi, mini: m.getImageData(0, 0, 144, 156).data, area };
      };
      const at = (s, t) => {
        player.seek(s.id, t);
        return raw();
      };
      const compare = (a, b) => {
        let changed = 0,
          over2 = 0,
          over10 = 0,
          max = 0,
          alpha = 0,
          acc = 0;
        for (let i = 0; i < a.length; i += 4) {
          const A = Math.abs(a[i + 3] - b[i + 3]);
          if (A) alpha++;
          const d = Math.max(
            A,
            Math.abs(a[i] - b[i]),
            Math.abs(a[i + 1] - b[i + 1]),
            Math.abs(a[i + 2] - b[i + 2]),
          );
          if (d) {
            changed++;
            if (d > 2) over2++;
            if (d > 10) over10++;
            max = Math.max(max, d);
            acc += d;
          }
        }
        return { changed, over2, over10, max, alpha, acc };
      };
      const against = (x, y) => ({
        hi: compare(x.hi, y.hi),
        mini: compare(x.mini, y.mini),
        area: x.area,
      });
      window.audit = { a, data, player, raw, at, against, draw, paper, mini, all, c };
      window.edge = (i) => {
        const s = all[i],
          ref = at(all[0], 0);
        const first = at(s, 0),
          last = at(s, s.total),
          n = Math.round(s.total * 60);
        const exportLast = at(s, (s.total * (n - 1)) / n);
        const result = {
          id: s.id,
          first: against(first, ref),
          last: against(last, ref),
          full: against(first, last),
          exportEnd: against(first, exportLast),
        };
        if (!s.once) result.loop = against(at(s, s.enter), at(s, s.enter + s.hold));
        return result;
      };
      return data.catalog;
    });
    if (task === "check") {
      const rows = [];
      for (let i = 0; i < specs.length; i++) {
        const row = await page.evaluate((i) => edge(i), i);
        rows.push(row);
        console.log(
          row.id,
          "full/hold/lastExported high / desktop changed pixels",
          ...["full", "loop", "exportEnd"].map((k) =>
            row[k] ? [row[k].hi.changed, row[k].mini.changed].join("/") : "-",
          ),
        );
      }
      fs.writeFileSync("pixels.json", JSON.stringify(rows, null, 2));
    } else await require("./" + task + ".cjs")(page, specs);
    assert.deepEqual(err, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
