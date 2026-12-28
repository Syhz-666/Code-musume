import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assemble, fps, recordPairs, reviewTakes, save } from "../base/review.mjs";
import { out } from "./build.mjs";

const { chromium } = createRequire(import.meta.url)(
  "../../../../../apps/pet/node_modules/playwright-core",
);

// The settings preview and the WebGL fallback share the live rig's poster times.
async function exportStills(page, errors) {
  const dir = fileURLToPath(new URL("../../../../../apps/pet/assets/builtin/", import.meta.url));
  const { forms } = JSON.parse(readFileSync(join(dir, "musume.json")));
  const form = forms.find((entry) => entry.id === "claude");
  if (form?.image !== "claude-rig.png") throw Error("Unexpected Claude outfit");
  const png = await page.evaluate(({ cellWidth: w, cellHeight: h, columns, clips }) => {
    const { model, player, catalog } = window.studio;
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
        view.draw(model, claudeCamera(cell.height));
        ctx.drawImage(cell, clip.column * w, 0, w, h);
      }
      return sheet.toDataURL().split(",")[1];
    } finally {
      view.dispose();
    }
  }, form);
  if (!errors.length) save(join(dir, form.image), png);
}

// Interrupt an approach, a held pose, both one-shots and the waking breath.
// Times are presentation frames. Allow the next take to establish itself.
const changes = [
  ["idle-to-thinking", 0, [[169, 1]], 2.55],
  ["thinking-to-work", 1, [[33, 2]], 2.15],
  ["working-to-done", 2, [[42, 5]], 3.2],
  ["waiting-permission-to-work", 3, [[135, 2]], 2.5],
  [
    "notification-to-work",
    4,
    [
      [57, 1],
      [112, 2],
    ],
    3.25,
  ],
  ["done-to-sleeping", 5, [[93, 7]], 5.9],
  ["error-to-waiting", 6, [[36, 3]], 2.45],
  ["sleeping-to-idle", 7, [[209, 0]], 3.15],
];

function prepare(rate) {
  const { player, catalog, screen, labels, paint, frame, original, follow } = window.studio;
  const canvas = (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height });
  const w = 576,
    h = screen.height,
    strip = 48;
  const full = canvas(screen.width * 2, h),
    ctx = full.getContext("2d", { alpha: false });
  const pair = canvas(w * 2, h + strip),
    g = pair.getContext("2d", { alpha: false });
  function heading(label, detail) {
    for (const [x, color, title, note] of [
      [0, "#374152", "原版 PNG", label],
      [w, "#984523", "Claude Code 骨骼动画", detail],
    ]) {
      g.fillStyle = color;
      g.fillRect(x, 0, w, strip);
      g.fillStyle = "#fffaf6";
      g.textAlign = "left";
      g.font = '600 18px "Microsoft YaHei UI"';
      g.fillText(title, x + 20, 31);
      g.font = '16px "Microsoft YaHei UI"';
      g.textAlign = "right";
      g.fillText(note, x + w - 20, 31);
    }
  }
  window.renderPair = ({ i, changes, loops }, n) => {
    const take = catalog[i],
      t = n / rate;
    let pose,
      label = labels[i],
      phase;
    if (changes) {
      const request = changes.findLast(([at]) => at <= n);
      const target = request ? request[1] : i;
      if (request) label += " → " + labels[target];
      pose = follow(catalog[target].id, t, n === 0);
      phase = labels[catalog.indexOf(player.state)] + " · " + player.phase();
    } else if (loops) {
      // The live player must cross each loop boundary itself. A fractional
      // number of samples per lap is carried over to the next lap.
      if (!n) player.seek(take.id, take.enter);
      else player.advance(1 / rate);
      const lap = Math.floor((t + 1e-9) / take.hold);
      pose = original(take, take.enter + Math.max(0, t - lap * take.hold));
      phase = "第 " + (lap + 1) + " 圈";
    } else {
      pose = frame(i, Math.min(t, take.total));
      phase = take.once
        ? "单次"
        : t < take.enter
          ? "入场"
          : t < take.enter + take.hold
            ? "持续"
            : "收势";
    }
    paint(ctx, pose, undefined, Boolean(loops));
    heading(label, phase + "     " + t.toFixed(3) + " s      #" + String(n).padStart(3, "0"));
    for (let side = 0; side < 2; side++) {
      const x = side * screen.width + (screen.width - w) / 2;
      g.drawImage(full, x, 0, w, h, side * w, strip, w, h);
    }
    g.fillStyle = loops ? "#475567" : "#fff";
    g.fillRect(w - 1, strip, 2, h);
    return pair.toDataURL().split(",")[1];
  };
  return catalog.map(({ id, hold, total, once, enter, exit, poster }, i) => ({
    id,
    hold,
    total,
    once,
    enter,
    exit,
    poster,
    label: labels[i],
  }));
}

// Render each pose directly from the rig at the same instant as its pair.
function overview(rate) {
  const { catalog, screen, view, labels, model, frame } = window.studio;
  const w = 320,
    h = 440;
  const sheet = Object.assign(document.createElement("canvas"), { width: 4 * w, height: 2 * h });
  const g = sheet.getContext("2d", { alpha: false });
  g.imageSmoothingQuality = "high";
  for (const [i, take] of catalog.entries()) {
    const x = (i % 4) * w,
      y = Math.floor(i / 4) * h;
    frame(i, Math.round(take.poster * rate) / rate);
    view.draw(model, claudeCamera(screen.height));
    g.fillStyle = (i + Math.floor(i / 4)) % 2 ? "#f7f3ee" : "#fffdf9";
    g.fillRect(x, y, w, h);
    g.drawImage(screen, 64, 0, 640, 832, x, y, w, 416);
    g.fillStyle = "#78402a";
    g.font = '600 18px "Microsoft YaHei UI"';
    g.textAlign = "center";
    g.fillText(labels[i], x + w / 2, y + h - 14);
  }
  return sheet.toDataURL().split(",")[1];
}

function publish(takes, specs) {
  assemble(
    out,
    "claude-eight",
    takes.filter((t) => !t.changes && !t.loops),
  );
  assemble(
    out,
    "compare",
    takes.filter((t) => !t.loops),
  );
  assemble(
    out,
    "loops",
    takes.filter((t) => t.loops),
  );
  const html = readFileSync(new URL("./review.html", import.meta.url), "utf8");
  writeFileSync(
    join(out, "review.html"),
    html.replace('"__FILM__"', () => JSON.stringify({ takes, specs, fps })),
  );
}

const args = process.argv.slice(2);
if (args.includes("--assemble")) {
  const { takes, specs } = JSON.parse(readFileSync(join(out, "takes.json")));
  publish(takes, specs);
} else {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1190, height: 965 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 300));
    });
    await page.route(/^https?:/, (r) => r.abort());
    await page.goto(pathToFileURL(join(out, "preview.html")).href + "#capture");
    await page.waitForFunction(
      () => window.studio || document.querySelector("#status").textContent.startsWith("加载失败"),
    );
    if (!(await page.evaluate(() => !!window.studio)))
      throw Error(await page.textContent("#status"));
    const specs = await page.evaluate(prepare, fps);
    const takes = reviewTakes(
      specs,
      specs.map((_, i) => i),
      changes,
    );
    const single = args.includes("--take") ? args[args.indexOf("--take") + 1] : null;
    if (single !== null && !takes.some((t) => t.id === single))
      throw Error("Unknown take " + single);
    if (args.includes("--stills")) await exportStills(page, errors);
    save(join(out, "overview.png"), await page.evaluate(overview, fps));
    if (!single)
      writeFileSync(join(out, "takes.json"), JSON.stringify({ takes, specs, fps }, null, 2));
    for (const [i, take] of specs.entries()) {
      if (single && take.id !== single) continue;
      const n = Math.round(take.poster * fps);
      save(
        join(out, take.id + ".png"),
        await page.evaluate(([i, n]) => window.renderPair({ i }, n), [i, n]),
      );
    }
    if (single || args.includes("--film")) {
      await recordPairs(page, out, takes, single);
      if (!single) publish(takes, specs);
    }
    if (errors.length) throw Error(errors.join("\n"));
  } finally {
    await browser.close();
  }
}
