import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { first, full, out } from "./build.mjs";

const { chromium } = createRequire(import.meta.url)(
  "../../../../../apps/pet/node_modules/playwright-core",
);
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1140, height: 960 } });
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    if (m.type() === "log") console.log(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:/, (r) => r.abort());
  await page.goto(pathToFileURL(join(out, "preview.html")).href);
  await page.waitForFunction(
    () => window.studio || !document.getElementById("status").textContent.startsWith("正在"),
  );
  if (process.argv.includes("--stills")) {
    if (!full) throw Error("Use --full --stills for the built-in Codex outfit");
    const builtin = fileURLToPath(
      new URL("../../../../../apps/pet/assets/builtin/", import.meta.url),
    );
    const { forms } = JSON.parse(readFileSync(join(builtin, "musume.json")));
    const form = forms.find((entry) => entry.id === "codex");
    const png = await page.evaluate(({ cellWidth: w, cellHeight: h, columns, clips }) => {
      const { model, player, catalog } = window.studio;
      if (catalog.length !== 8) throw Error("Rebuild the eight-state preview with --full");
      const cell = Object.assign(document.createElement("canvas"), { width: w * 3, height: h * 3 });
      const sheet = Object.assign(document.createElement("canvas"), {
        width: columns * w,
        height: h,
      });
      const view = poseView(cell);
      const ctx = sheet.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      try {
        for (const spec of catalog) {
          const clip = clips[spec.id];
          if (clip.row || clip.frames !== 1 || clip.column >= columns) throw Error("Invalid still");
          player.seek(spec.id, spec.poster);
          view.draw(model, codexCamera(cell.height));
          ctx.drawImage(cell, clip.column * w, 0, w, h);
        }
        return sheet.toDataURL().split(",")[1];
      } finally {
        view.dispose();
      }
    }, form);
    if (!errors.length) writeFileSync(join(builtin, form.image), Buffer.from(png, "base64"));
  } else if (first || full) await (await import("./review.mjs")).captureFitting(page, out);
  else await captureOriginalStudy(page, errors);
  if (errors.length) throw Error(errors.join("\n"));
} finally {
  await browser.close();
}

async function captureOriginalStudy(page, errors) {
  const motion = process.argv.includes("--motion")
    ? process.argv[process.argv.indexOf("--motion") + 1]
    : null;
  const boards = await page.evaluate((motion) => {
    if (!window.studio) throw Error(document.getElementById("status").textContent);
    const { pose, original, catalog, model, draw } = studio;
    const canvas = (width, height) =>
      Object.assign(document.createElement("canvas"), { width, height });
    const sets = {};
    function panel(name, w, h, cols, frames, cam, dual = false, filter = null) {
      const c = canvas(w * cols, h * Math.ceil(frames.length / cols)),
        g = c.getContext("2d");
      const surface = canvas(w, h),
        v = poseView(surface);
      try {
        for (const [j, [index, time]] of frames.entries()) {
          const x = (j % cols) * w,
            y = Math.floor(j / cols) * h,
            s = catalog[index];
          const seconds = time === undefined ? s.poster : motion ? time : s.seconds(time);
          pose(index, seconds);
          g.fillStyle = j % 2 && !dual ? "#222639" : "#e3e8f1";
          g.fillRect(x, y, w, h);
          if (dual && j % 2 === 0)
            original(g, x, y, w, h, s, seconds, { ...cam, zoom: (cam.zoom * 1040) / h });
          else {
            const sk = model.skeleton,
              order = sk.drawOrder;
            try {
              if (filter) sk.drawOrder = order.filter((s) => filter(s.data.id, j));
              v.draw(model, cam);
            } finally {
              sk.drawOrder = order;
            }
            g.drawImage(surface, x, y);
          }
          if (motion) {
            g.fillStyle = j % 2 ? "#173651" : "#6b547b";
            g.fillRect(x, y, w, 18);
            g.fillStyle = "#fff";
            g.font = '12px "Microsoft YaHei"';
            g.fillText(
              (j % 2 ? "骨骼" : "PNG") + "    " + s.label + "    " + seconds.toFixed(2) + " s",
              x + 8,
              y + 13,
            );
          }
        }
      } finally {
        v.dispose();
      }
      sets[name] = c.toDataURL().split(",")[1];
    }
    if (motion) {
      const beats = {
        idle: [0, 1.45, 2.7, 2.83, 2.98, 4.1, 5.4, 5.53, 5.74, 7.54, 9, 10.1],
        thinking: [
          0.32, 0.54, 0.71, 0.83, 0.94, 1.04, 1.16, 1.3, 1.51, 1.75, 2.0, 3.67, 5.76, 5.96, 6.13,
          6.29,
        ],
        working: [
          0.34, 0.63, 0.84, 1.05, 1.28, 1.52, 1.73, 2.04, 2.36, 2.7, 3.7, 4.28, 4.77, 4.88, 5.03,
          5.2,
        ],
        "waiting-permission": [
          0.22, 0.38, 0.52, 0.67, 0.86, 1.05, 1.23, 1.53, 1.91, 2.32, 3.42, 4.35, 4.68, 4.83, 4.95,
          5.12,
        ],
        notification: [
          0.12, 0.26, 0.4, 0.59, 0.84, 1.1, 1.39, 1.68, 1.92, 2.2, 2.44, 2.83, 3.12, 3.32, 3.49,
          3.65,
        ],
        done: [0.16, 0.32, 0.5, 0.73, 0.95, 1.2, 1.5, 1.89, 2.15, 2.45, 2.65, 2.8],
        error: [
          0.34, 0.66, 0.88, 1.12, 1.27, 1.47, 1.63, 1.82, 2.28, 2.76, 3.58, 4.19, 4.45, 4.63, 4.77,
          4.93,
        ],
        sleeping: [0.25, 0.57, 0.88, 1.22, 1.74, 2.3, 2.95, 3.64, 4.49, 4.71, 4.92, 5.13],
      };
      for (const [i, s] of catalog.entries()) {
        if (motion !== "all" && motion !== s.id) continue;
        const frames = beats[s.id].flatMap((t) => [
          [i, t],
          [i, t],
        ]);
        panel("paired-" + s.id, 204, 235, 8, frames, { x: 0, y: 365, zoom: 213 / 790 }, true);
        panel(
          "detail-" + s.id,
          214,
          172,
          8,
          frames,
          { x: s.id === "thinking" || s.id === "error" ? -37 : 0, y: 382, zoom: 0.5 },
          true,
        );
      }
      if (!Object.keys(sets).length) throw Error("Unknown motion " + motion);
      return sets;
    }
    const poses = catalog.map((_, i) => [i]);
    const fitting = [
      [0, 0],
      [1, 1.4],
      [2, 1.33],
      [3, 1.8],
      [4, 0.84],
      [5, 1.4],
      [6, 2.48],
      [7, 2.42],
    ];
    panel(
      "arm-fit",
      338,
      252,
      3,
      [
        [0, 0],
        [1, 1.35],
        [2, 1.33],
        [4, 0.4],
        [4, 0.84],
        [6, 2.48],
      ],
      { x: -78, y: 389, zoom: 1.93 },
    );
    panel(
      "shoe-layers",
      298,
      268,
      4,
      Array.from({ length: 4 }, () => [0, 0]),
      { x: 0, y: 45, zoom: 2.65 },
      false,
      (id, i) =>
        [
          /^cx\.heel\./,
          /^(shin|instep)\./,
          /^cx\.shoe\./,
          /^(?:shin|instep|cx\.(?:jewel|heel|shoe))\./,
        ][i].test(id),
    );
    panel(
      "shoe-fit",
      420,
      352,
      3,
      [
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      { x: 0, y: 45, zoom: 3.55 },
      false,
      (id, i) =>
        i === 0 ||
        (i === 1
          ? /^(?:shin|instep|cx\.(?:jewel|heel|shoe))/.test(id)
          : /^(?:shin|instep|cx\.(?:jewel|heel))/.test(id)),
    );
    panel(
      "feet-compare",
      208,
      208,
      4,
      fitting.flatMap((f) => [f, f]),
      { x: 0, y: 48, zoom: 1.85 },
      true,
    );
    panel(
      "sleeve-compare",
      282,
      416,
      4,
      fitting.flatMap((f) => [f, f]),
      { x: 0, y: 273, zoom: 0.69 },
      true,
    );
    panel(
      "sleeve-steps",
      304,
      234,
      4,
      [
        [0, 0],
        [1, 0.93],
        [1, 1.035],
        [1, 1.3],
        [2, 0.42],
        [2, 0.55],
        [2, 0.63],
        [2, 1.5],
        [3, 0.27],
        [3, 0.46],
        [3, 0.61],
        [3, 1.8],
        [4, 0.3],
        [4, 0.78],
        [4, 1.18],
        [4, 2.23],
        [6, 0.62],
        [6, 0.72],
        [6, 0.88],
        [6, 2.48],
      ],
      { x: 0, y: 358, zoom: 0.714 },
    );
    const shoulderPoses = [
      [0, 0],
      [1, 1.14],
      [2, 1.33],
      [3, 0.61],
      [4, 0.84],
      [6, 0.84],
    ];
    panel("shoulders", 740, 212, 2, shoulderPoses, { x: 0, y: 413, zoom: 3.65 });
    panel("legs", 310, 511, 4, poses, { x: -13, y: 107, zoom: 2.04 });
    panel(
      "fit",
      462,
      356,
      2,
      [
        [0, 0],
        [3, 1.64],
        [2, 1.33],
        [4, 0.84],
      ],
      { x: 0, y: 386, zoom: 1.45 },
    );
    panel("slit", 260, 248, 4, poses, { x: -37, y: 217, zoom: 2 });
    panel("joints", 740, 270, 2, shoulderPoses, { x: 0, y: 416, zoom: 3.65 }, false, (id) =>
      /^(neck|top|upper\.|cx\.shoulder|cx\.gown|cx\.armlet)/.test(id),
    );
    poses[4][1] = 0.84;
    panel(
      "compare",
      290,
      360,
      4,
      poses.flatMap((frame) => [frame, frame]),
      { x: 0, y: 365, zoom: 360 / 790 },
      true,
    );
    panel(
      "swing",
      230,
      290,
      6,
      [
        [1, 0.97],
        [1, 1.24],
        [1, 6.44],
        [2, 0.55],
        [2, 1.92],
        [2, 4.6],
        [3, 0.47],
        [3, 1.64],
        [3, 4.59],
        [4, 0.31],
        [4, 0.71],
        [4, 1.18],
        [6, 0.8],
        [6, 2.48],
        [6, 5.07],
      ].flatMap((frame) => [frame, frame]),
      { x: 0, y: 247, zoom: 0.54 },
      true,
    );
    panel("poses", 380, 560, 4, poses, { x: 0, y: 365, zoom: 560 / 790 });
    panel(
      "neutral",
      565,
      810,
      2,
      [
        [0, 0],
        [0, 0],
      ],
      { x: 0, y: 365, zoom: 810 / 790 },
      true,
    );
    panel(
      "angles",
      510,
      315,
      3,
      [
        [0, 0],
        [1, 0.75],
        [1, 1.13],
        [1, 2.3],
        [2, 0.52],
        [2, 1.33],
        [3],
        [4, 0.84],
        [4, 1.63],
        [5, 0.61],
        [6],
        [7],
      ],
      { x: 0, y: 334, zoom: 1.26 },
    );
    panel("scale", 144, 156, 4, poses, { x: 0, y: 365, zoom: 156 / 790 });
    panel(
      "lifts",
      320,
      266,
      5,
      [
        ...[0.86, 0.92, 0.99, 1.05, 6.46].map((t) => [1, t]),
        ...[0.37, 0.46, 0.55, 0.64, 4.71].map((t) => [2, t]),
        ...[0.23, 0.35, 0.42, 0.51, 0.66].map((t) => [3, t]),
        ...[0.18, 0.26, 0.33, 0.42, 2.31].map((t) => [4, t]),
        ...[0.41, 0.55, 0.69, 0.78, 5.09].map((t) => [6, t]),
      ],
      { x: 0, y: 315, zoom: 0.81 },
    );
    pose(0, 0);
    draw();
    return sets;
  }, motion);
  for (const [name, data] of Object.entries(boards))
    writeFileSync(join(out, name + ".png"), Buffer.from(data, "base64"));
  if (motion) {
    if (errors.length) throw Error(errors.join("\n"));
    console.log("Exported comparison sheets", Object.keys(boards));
  } else {
    await page.screenshot({ path: join(out, "studio.png") });
    const split = await page.evaluate(() => {
      const { options, stage, catalog, pose, draw, jump } = window.studio;
      pose(1, catalog[1].poster);
      options.live = true;
      draw();
      const image = stage.toDataURL().split(",")[1];
      options.live = false;
      jump(0);
      return image;
    });
    writeFileSync(join(out, "layers.png"), Buffer.from(split, "base64"));
    if (errors.length) throw Error(errors.join("\n"));
    if (process.argv.includes("--film")) await (await import("./film.mjs")).record(page, out);
    if (process.argv.includes("--compare"))
      await (await import("./film.mjs")).record(page, out, true);
  }
}
