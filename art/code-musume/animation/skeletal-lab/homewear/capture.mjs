import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { baseRig, out } from "./build.mjs";
import { film } from "./film.mjs";

const { chromium } = createRequire(import.meta.url)(
  "../../../../../apps/pet/node_modules/playwright-core",
);

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1140, height: 950 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route(/^https?:/, (r) => r.abort());
  await page.goto(pathToFileURL(join(out, "preview.html")).href);
  await page.waitForFunction(
    () => window.studio || document.getElementById("status").textContent.startsWith("加载失败"),
  );
  const fail = await page.evaluate(() =>
    window.studio ? null : document.getElementById("status").textContent,
  );
  if (fail) throw Error(fail);
  const save = (file, url) =>
    writeFileSync(join(out, file), Buffer.from(url.split(",")[1], "base64"));
  const seams = await page.evaluate(() => {
    const canvas = (width, height) =>
      Object.assign(document.createElement("canvas"), { width, height });
    const board = canvas(1400, 1240);
    const ctx = board.getContext("2d");
    const focus = canvas(700, 414);
    const view = poseView(focus);
    const { actor } = studio;
    const poses = [
      ["idle", 0],
      ["idle", 2.5],
      ["working", 208 / 60],
      ["thinking", 1.06],
      ["thinking", 2.3],
      ["thinking", 6.4],
    ];
    for (const [n, [id, t]] of poses.entries()) {
      actor.play(id, { loop: false, mix: 0 });
      actor.update(t);
      const x = (n % 2) * 700,
        y = Math.floor(n / 2) * 414;
      ctx.fillStyle = n % 2 ? "#22283b" : "#e4ebf4";
      ctx.fillRect(x, y, 700, 414);
      view.draw(actor, { x: n >= 3 ? -40 : 0, y: 729 - (n >= 3 ? 341 : 325), zoom: 3.45 });
      ctx.drawImage(focus, x, y);
    }
    view.dispose();
    return board.toDataURL();
  });
  save("seams.png", seams);
  // Load the base outfit only for this comparison, not in the shipped
  // homewear preview. Use the same pose, lens and crop for both meshes.
  const reference = baseRig();
  reference.images = {
    body: reference.images.body,
    "throat-tone": reference.images["throat-tone"],
  };
  const { skeleton } = reference;
  skeleton.animations = skeleton.animations.filter((a) => a.name === "idle");
  const { neck, top } = skeleton.skins[0].attachments;
  skeleton.skins[0].attachments = { neck, top };
  const layers = await page.evaluate(async (source) => {
    const { actor } = studio;
    const base = await RigPlayer.loadCharacter(JSON.parse(source));
    base.play("idle", { loop: false, mix: 0 });
    base.update(0);
    actor.play("idle", { loop: false, mix: 0 });
    actor.update(0);
    const canvas = (width, height) =>
      Object.assign(document.createElement("canvas"), { width, height });
    function sheet(width, height, center, zoom, columns) {
      const panel = canvas(width, height),
        board = canvas(width * columns.length, height + 48);
      const view = poseView(panel),
        g = board.getContext("2d");
      try {
        for (const [i, [title, model, visible]] of columns.entries()) {
          const sk = model.skeleton,
            order = sk.drawOrder;
          try {
            sk.drawOrder = order.filter((slot) => visible(slot.data.id));
            view.draw(model, { x: 0, y: 729 - center, zoom });
          } finally {
            sk.drawOrder = order;
          }
          const x = i * width;
          g.fillStyle = i === 1 ? "#e9eff7" : "#dbe6f2";
          g.fillRect(x, 0, width, height);
          g.drawImage(panel, x, 0);
          g.fillStyle = "#f6f4f5";
          g.fillRect(x, height, width, 48);
          g.fillStyle = "#743950";
          g.font = "600 20px Microsoft YaHei UI";
          g.textAlign = "center";
          g.fillText(title, x + width / 2, height + 31);
        }
        return board.toDataURL();
      } finally {
        view.dispose();
      }
    }
    const torso = (id) => id === "neck" || id === "top";
    const core = ["独立躯干底图", actor, torso];
    return [
      sheet(460, 384, 379, 1.38, [
        core,
        ["睡衣上装", actor, (id) => id.startsWith("pj.blouse.") || id.startsWith("pj.sleeve.")],
        ["穿着效果", actor, () => true],
      ]),
      sheet(430, 504, 360, 2.55, [
        ["基础服装", base, torso],
        core,
        ["居家睡衣", actor, () => true],
      ]),
    ];
  }, JSON.stringify(reference));
  save("layers.png", layers[0]);
  save("fit.png", layers[1]);
  const sheets = await page.evaluate(() => {
    const { pair } = studio;
    const sheet = (w, h, states, cols, focus) => {
      const c = document.createElement("canvas");
      c.width = w * 2 * cols;
      c.height = h * Math.ceil(states.length / cols);
      const g = c.getContext("2d");
      g.fillStyle = "#dbe6f2";
      g.fillRect(0, 0, c.width, c.height);
      states.forEach(([i, t], j) => {
        const x = (j % cols) * w * 2,
          y = Math.floor(j / cols) * h;
        g.fillStyle = "#e9eff7";
        g.fillRect(x, y, w, h);
        pair.draw(g, i, t, x, y, w, h, focus);
      });
      return c;
    };
    const close = sheet(
      790,
      620,
      [
        [0, 0],
        [1, 2.3],
        [2, 1.33],
      ],
      1,
      "sleeves",
    );
    const c = document.createElement("canvas");
    c.width = 740;
    c.height = 1560;
    const ctx = c.getContext("2d");
    for (let j = 0; j < 3; j++)
      ctx.drawImage(close, 815, j * 620 + 64, 740, 520, 0, j * 520, 740, 520);
    const poses = [
      [0, 0],
      [1, 2.3],
      [2, 1.33],
    ];
    const sideBySide = sheet(390, 660, poses, 1, "full");
    const hero = document.createElement("canvas");
    hero.width = 1170;
    hero.height = 710;
    const context = hero.getContext("2d");
    context.textAlign = "center";
    context.font = "600 22px Microsoft YaHei UI";
    for (const [n, clip] of pair.catalog.entries()) {
      context.fillStyle = "#f6f4f5";
      context.fillRect(n * 390, 0, 390, 710);
      context.drawImage(sideBySide, 390, 660 * n, 390, 660, 390 * n + 2, 0, 386, 654);
      context.fillStyle = "#743950";
      context.fillText(clip.label, 195 + 390 * n, 690);
    }
    return [
      c.toDataURL(),
      sideBySide.toDataURL(),
      hero.toDataURL(),
      sheet(
        372,
        302,
        [
          [0, 2.5],
          [1, 0.94],
          [1, 1],
          [1, 1.08],
          [1, 1.23],
          [1, 6.48],
          [2, 0.65],
          [2, 1.54],
        ],
        2,
        "sleeves",
      ).toDataURL(),
    ];
  });
  save("close.png", sheets[0]);
  save("compare.png", sheets[1]);
  save("poses.png", sheets[2]);
  save("detail.png", sheets[3]);
  const views = await page.evaluate(() => {
    const { select, jump, play, player, draw } = studio;
    const toggle = (id) => document.getElementById(id).click();
    const view = document.getElementById("pair");
    toggle("mode");
    const board = (w, h, poses, n, full) => {
      const c = document.createElement("canvas");
      c.width = w * n;
      c.height = h * Math.ceil(poses.length / n);
      const g = c.getContext("2d");
      g.textAlign = "center";
      g.font = "600 17px Microsoft YaHei UI";
      for (const [i, [s, t, label]] of poses.entries()) {
        select(s);
        jump(t);
        const x = (i % n) * w,
          y = Math.floor(i / n) * h;
        g.fillStyle = "#f6f5f6";
        g.fillRect(x, y, w, h);
        if (full) g.drawImage(view, 130, 405, 550, 625, x + 4, y + 4, w - 8, h - 50);
        else g.drawImage(view, 830, 345, 770, 470, x + 1, y + 1, w - 2, h - 2);
        if (full) {
          g.fillStyle = "#65425a";
          g.fillText(label, x + w / 2, y + h - 17);
        }
      }
      return c.toDataURL();
    };
    const sheet = board(
      336,
      423,
      [
        [0, 0, "自然垂袖"],
        [0, 2.55, "呼吸起伏"],
        [1, 0.93, "提肩"],
        [1, 1.01, "屈肘"],
        [1, 2.3, "托腮"],
        [1, 6.46, "放下手臂"],
        [2, 0.49, "双臂内收"],
        [2, 1.33, "双袖前伸"],
      ],
      4,
      true,
    );
    toggle("detail");
    const lifts = board(
      370,
      226,
      [
        ...Array.from({ length: 12 }, (_, j) => [1, (51 + j * 1.5) / 60]),
        ...Array.from({ length: 8 }, (_, j) => [1, (382 + j) / 60]),
        ...Array.from({ length: 8 }, (_, j) => [2, (23 + j * 2) / 60]),
      ],
      4,
      false,
    );
    select(1);
    jump(0.94);
    select(2);
    play(false);
    if (!player.transitioning) throw Error("No release");
    for (let j = 0; j < 88; j++) {
      player.advance(1 / 60);
      draw();
    }
    if (player.state.id !== "working" || player.transitioning) throw Error("Did not reach working");
    toggle("detail");
    toggle("mode");
    select(0);
    jump(0);
    return [sheet, lifts];
  });
  save("angles.png", views[0]);
  save("lifts.png", views[1]);
  await page.screenshot({ path: join(out, "studio.png") });
  if (process.argv.includes("--film")) await film(page, out);
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  await browser.close();
}
