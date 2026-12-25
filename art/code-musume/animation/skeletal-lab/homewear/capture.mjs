import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { baseRig, builtin, out } from "./build.mjs";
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
    const boards = [canvas(1400, 1242), canvas(1400, 1242)];
    const focus = canvas(700, 414);
    const view = poseView(focus);
    const { actor } = studio;
    const poses = [
      ["idle", 0],
      ["idle", 2.5],
      ["working", 208 / 60],
      ["thinking", 1.06, -40],
      ["thinking", 2.3, -40],
      ["thinking", 6.4, -40],
      ["waiting-permission", 1.86, 30],
      ["notification", 0.84, 80],
      ["done", 0.665],
      ["done", 1.346],
      ["error", 2.48, -25],
      ["sleeping", 2.42],
    ];
    for (const [n, [id, t, center = 0]] of poses.entries()) {
      const ctx = boards[Math.floor(n / 6)].getContext("2d");
      actor.play(id, { loop: false, mix: 0 });
      actor.update(t);
      const x = (n % 2) * 700,
        y = Math.floor((n % 6) / 2) * 414;
      ctx.fillStyle = n % 2 ? "#22283b" : "#e4ebf4";
      ctx.fillRect(x, y, 700, 414);
      view.draw(actor, { x: center, y: 729 - (id === "thinking" ? 341 : 325), zoom: 3.45 });
      ctx.drawImage(focus, x, y);
    }
    view.dispose();
    return boards.map((board) => board.toDataURL());
  });
  save("seams.png", seams[0]);
  save("seams-extra.png", seams[1]);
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
    const poses = pair.catalog.map(({ poster }, i) => [i, poster]);
    const close = sheet(790, 620, poses, 2, "sleeves");
    const c = document.createElement("canvas");
    c.width = 1580;
    c.height = 2480;
    const ctx = c.getContext("2d");
    const sideBySide = sheet(390, 660, poses, 2, "full");
    const hero = document.createElement("canvas");
    hero.width = 1560;
    hero.height = 1420;
    const context = hero.getContext("2d");
    context.textAlign = "center";
    context.font = "600 22px Microsoft YaHei UI";
    for (const [n, clip] of pair.catalog.entries()) {
      const col = n % 2,
        row = Math.floor(n / 2);
      ctx.drawImage(close, 790 + 1580 * col, 620 * row, 790, 620, 790 * col, 620 * row, 790, 620);
      const x = (n % 4) * 390,
        y = Math.floor(n / 4) * 710;
      context.fillStyle = "#f6f4f5";
      context.fillRect(x, y, 390, 710);
      context.drawImage(sideBySide, 390 + 780 * col, 660 * row, 390, 660, x + 2, y, 386, 654);
      context.fillStyle = "#743950";
      context.fillText(clip.label, x + 195, y + 690);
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
          [3, 0.46],
          [3, 1.86],
          [4, 0.84],
          [4, 1.16],
          [5, 0.56],
          [5, 1.44],
          [6, 2.48],
          [7, 2.42],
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
  // Exercise the actual transport and its end-of-take logic. Jump near
  // each tail, then let requestAnimationFrame advance to the next take.
  const count = await page.locator("#states button").count();
  if (count !== 8) throw Error("Missing homewear controls");
  await page.locator("#reel").click();
  for (let i = 0; i < count; i++) {
    await page.evaluate((index) => {
      const { pair, jump, play } = studio;
      const clip = pair.catalog[index];
      const button = document.querySelectorAll("#states button")[index];
      if (
        button.getAttribute("aria-pressed") !== "true" ||
        !button.textContent.includes(clip.label)
      )
        throw Error("Wrong take " + clip.id);
      if (document.getElementById("hold").hidden !== clip.once)
        throw Error("Wrong hold control " + clip.id);
      jump(clip.total - 0.02);
      play(true);
    }, i);
    await page.waitForFunction(
      (index) => {
        const next = document.querySelectorAll("#states button")[index + 1];
        return next
          ? next.getAttribute("aria-pressed") === "true"
          : document.getElementById("reel").getAttribute("aria-pressed") === "false" &&
              document.getElementById("toggle").textContent === "播放";
      },
      i,
      { timeout: 3000 },
    );
  }
  for (let i = 8; i >= 1; i--) {
    await page.keyboard.press(String(i));
    if (
      (await page
        .locator("#states button")
        .nth(i - 1)
        .getAttribute("aria-pressed")) !== "true"
    )
      throw Error("Shortcut " + i);
  }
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
        else g.drawImage(view, 810, 295, 810, 494, x + 1, y + 1, w - 2, h - 2);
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
        [3, 0.52, "举掌途中"],
        [3, 1.86, "举掌等候"],
        [4, 0.84, "第一次挥手"],
        [4, 1.84, "第二次挥手"],
        [5, 0.56, "点头"],
        [6, 0.76, "抬手"],
        [6, 2.48, "手放胸前"],
        [7, 2.42, "浅眠"],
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
    const gestures = board(
      370,
      226,
      [
        ...[0.22, 0.37, 0.46, 0.61, 0.72, 0.84, 4.55, 4.72].map((t) => [3, t]),
        ...[0.25, 0.45, 0.6, 0.84, 1.16, 1.42, 1.66, 1.84, 2, 2.1, 2.25, 2.45].map((t) => [4, t]),
        ...[0.3, 0.56, 1.44, 2.15].map((t) => [5, t]),
        ...[0.52, 0.73, 0.9, 1.14, 1.37, 4.92, 5.08, 5.2].map((t) => [6, t]),
        ...[0.4, 0.71, 2.42, 4.66].map((t) => [7, t]),
      ],
      4,
      false,
    );
    // The one-shot remains visible through its last beat. Once it ends
    // the highlighted state, timeline and cue buttons must all follow idle.
    for (const index of [4, 5]) {
      select(index);
      jump(0.4);
      player.advance(player.state.total - 0.4);
      draw();
      if (
        player.state.id !== "idle" ||
        document.querySelector("#states button").getAttribute("aria-pressed") !== "true"
      )
        throw Error("Stale one-shot selection");
    }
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
    return [sheet, lifts, gestures];
  });
  save("angles.png", views[0]);
  save("lifts.png", views[1]);
  save("gestures.png", views[2]);
  await page.screenshot({ path: join(out, "studio.png") });
  if (process.argv.includes("--film")) await film(page, out);
  if (errors.length) throw new Error(errors.join("\n"));
  if (process.argv.includes("--stills")) {
    const { forms } = JSON.parse(readFileSync(join(builtin, "musume.json")));
    const form = forms.find((f) => f.id === "default");
    const png = await page.evaluate(({ cellWidth: w, cellHeight: h, columns, clips }) => {
      const { player, model } = studio;
      const cell = Object.assign(document.createElement("canvas"), { width: w * 3, height: h * 3 });
      const sheet = Object.assign(document.createElement("canvas"), {
        width: columns * w,
        height: h,
      });
      const view = poseView(cell);
      const ctx = sheet.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      try {
        for (const spec of model.data.catalog) {
          const clip = clips[spec.id];
          if (clip.row || clip.frames !== 1 || clip.column >= columns) throw Error("Invalid still");
          player.seek(spec.id, spec.poster);
          view.draw(model, homewearCamera(cell.height));
          ctx.drawImage(cell, clip.column * w, 0, w, h);
        }
        return sheet.toDataURL().split(",")[1];
      } finally {
        view.dispose();
      }
    }, form);
    writeFileSync(join(builtin, form.image), Buffer.from(png, "base64"));
  }
} finally {
  await browser.close();
}
