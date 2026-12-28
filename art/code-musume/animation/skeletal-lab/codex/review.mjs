import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";

const fps = 60;

// Run the same local atlas sequencer and handoff compositor as the pet.
// Only the interrupted takes require the runtime player. The complete
// takes display every cell directly, including the full exits.
function referencePlayer() {
  const pet = new URL("../../../../../apps/pet/", import.meta.url);
  const parts = ["sprite-layout", "sprite-playback", "sprite-transition"].map((name) => {
    const text = readFileSync(new URL("src/" + name + ".ts", pet), "utf8");
    return stripTypeScriptTypes(text)
      .replace('import { spriteFramePosition } from "./sprite-layout";', "")
      .replace(/^export /gm, "");
  });
  return (
    "(()=>{" + parts.join("\n") + "\nwindow.atlasPlayer={SpritePlayback,SpriteTransition};})();"
  );
}
function prepareReview(fps) {
  const { source, images, catalog, original, pose } = window.studio;
  const { SpritePlayback, SpriteTransition } = window.atlasPlayer;
  const canvas = (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height });
  const w = 540,
    h = 790,
    bar = 56;
  const screen = canvas(w * 2, h * 2),
    view = poseView(screen);
  const frame = canvas(w * 2, bar + h),
    g = frame.getContext("2d", { alpha: false });
  const cam = codexCamera(screen.height);
  function heading(label, detail, changed) {
    g.fillStyle = "#e3e9f3";
    g.fillRect(0, 0, 2 * w, bar + h);
    g.fillStyle = "#f7f8fc";
    g.fillRect(w - 1, bar, 2, h);
    for (const [x, color, title, text] of [
      [0, "#344159", "原版 PNG", label],
      [w, changed ? "#126764" : "#56487c", "骨骼礼服", detail],
    ]) {
      g.fillStyle = color;
      g.fillRect(x, 0, w, bar);
      g.fillStyle = "white";
      g.font = '600 20px "Microsoft YaHei"';
      g.textAlign = "left";
      g.fillText(title, x + 24, 35);
      g.font = '18px "Microsoft YaHei"';
      g.textAlign = "right";
      g.fillText(text, x + w - 24, 35);
    }
  }
  let atlas, transition;
  window.renderPair = ({ i, changes, loops }, j) => {
    const { model, player } = window.studio;
    const spec = catalog[i];
    const t = j / fps;
    const request = changes?.findLast(([frame]) => frame <= j);
    const target = request ? catalog[request[1]] : spec;
    const label = spec.label + (request ? "  →  " + target.label : "");
    let clock = Math.min(t, spec.total);
    if (changes) {
      if (j === 0) {
        atlas = new SpritePlayback();
        transition = new SpriteTransition(document.createElement("div"));
        pose(i, 0);
      } else player.advance(1 / fps);
      if (request?.[0] === j) player.change(target.id);
      const sample = atlas.sample(source.clips, target.id, t * 1000, true, true);
      transition.paint(
        images[sample.clip.image ?? source.image],
        source,
        sample.clip,
        sample.index,
        sample.token,
        t * 1000,
        true,
        "dom",
        80,
      );
      atlas.markPresented(sample);
    } else if (loops) {
      if (!j) pose(i, spec.enter);
      else player.advance(1 / fps);
      // A 24 Hz hold can have a fractional number of 60 Hz review
      // frames. Carry that fraction into the next lap on both sides.
      clock = spec.enter + ((t + 1e-10) % spec.hold);
    } else pose(i, clock);
    const lap = loops
      ? "第 " + (1 + Math.floor((t + 1e-10) / spec.hold)) + " 圈"
      : changes
        ? request
          ? player.state.label + " · " + player.phase()
          : "切换前"
        : i === 0 && catalog.length === 4
          ? "定格"
          : spec.once
            ? "完整动作"
            : t < spec.enter
              ? "起手"
              : t < spec.enter + spec.hold
                ? "持续"
                : "收势";
    heading(
      label,
      lap + "     " + (changes ? t : clock).toFixed(3) + " s      #" + String(j).padStart(3, "0"),
      Boolean(request),
    );
    if (changes) {
      const width = (h * source.cellWidth) / source.cellHeight;
      g.save();
      g.beginPath();
      g.rect(0, bar, w, h);
      g.clip();
      g.imageSmoothingQuality = "high";
      g.drawImage(transition.canvas, (w - width) / 2, bar, width, h);
      g.restore();
    } else original(g, 0, bar, w, h, spec, clock, { ...cam, zoom: 1040 / h });
    view.draw(model, cam);
    g.drawImage(screen, w, bar, w, h);
    return frame.toDataURL().split(",")[1];
  };
  return catalog.map(({ id, hold, total, once }) => ({ id, hold, total, once }));
}

const save = (path, data) => writeFileSync(path, Buffer.from(data, "base64"));
function ffmpeg(...args) {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args], {
    windowsHide: true,
    stdio: "inherit",
  });
}

// These montages are bookmarks for inspection, not a substitute for
// looking through the numbered pairs at their original rate and by hand.
async function contactSheets() {
  const { catalog, original, useVariant, pose, loadHomewear, homewearAt } = window.studio;
  const snapshots = {};
  const captions = {
    png: "原版 PNG",
    base: "基础服装 · 共用动作",
    shared: "本轮礼服 · 共用动作",
    fit: "本轮礼服 · 校准动作",
    pink: "居家睡衣 · 同步手势",
  };
  const canvas = (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height });
  async function board(name, w, h, marks, kinds = ["png", "fit"], cols = 1, anchor = null) {
    const header = 32,
      rowH = h + header;
    const out = canvas(w * cols * kinds.length, rowH * Math.ceil(marks.length / cols)),
      g = out.getContext("2d");
    const surface = canvas(w * 2, h * 2),
      view = poseView(surface);
    try {
      for (const [k, kind] of kinds.entries()) {
        if (kind === "pink") await loadHomewear();
        else if (kind !== "png") await useVariant(kind);
        for (const [j, [index, t, x, y, zoom]] of marks.entries()) {
          const px = w * ((j % cols) * kinds.length + k),
            py = Math.floor(j / cols) * rowH;
          const spec = catalog[index],
            cam = { x, y: 729 - y, zoom };
          g.fillStyle = j % 2 ? "#dce5f1" : "#e6ebf3";
          g.fillRect(px, py, w, rowH);
          g.fillStyle = kind === "fit" ? "#584c80" : "#38475f";
          g.fillRect(px, py, w, header);
          g.fillStyle = "#fff";
          g.font = '14px "Microsoft YaHei"';
          g.textAlign = "left";
          g.fillText(captions[kind], px + 12, py + 21);
          g.textAlign = "right";
          g.fillText(
            (kind === "pink" ? "骨架 " : kinds.length === 2 ? spec.label + "   " : "") +
              (kind === "pink" ? spec.rigTime(t) : t).toFixed(3) +
              " s",
            px + w - 12,
            py + 21,
          );
          if (kind === "png") {
            original(g, px, py + header, w, h, spec, t, { ...cam, zoom: (zoom * 1040) / h });
          } else {
            if (kind !== "pink") pose(index, t);
            const subject = kind === "pink" ? homewearAt(spec, t) : window.studio.model;
            if (anchor) {
              const bone = subject.bone(anchor);
              cam.x = bone.x + x;
              cam.y = bone.y - y;
            }
            view.draw(subject, { ...cam, zoom: 2 * zoom });
            g.drawImage(surface, px, py + header, w, h);
          }
        }
      }
      snapshots[name] = out.toDataURL().split(",")[1];
    } finally {
      view.dispose();
    }
  }
  await board("fitting", 434, 263, [
    [0, 0, 0, 333, 1.55],
    [0, 0, 0, 433, 1.15],
    [0, 0, -8, 557, 1.27],
    [0, 0, -6, 665, 1.7],
  ]);
  await board(
    "working-detail",
    458,
    243,
    [0.7, 1.45, 4 + 55 / 60, 4 + 56 / 60, 5.05].map((t) => [2, t, 0, 364, 1.17]),
  );
  await board(
    "waiting-detail",
    276,
    441,
    [0.65, 1.15, 2, 4.35, 4.85, 5.1].map((t) => [3, t, 103, 448, 1.03]),
    undefined,
    2,
  );
  await board(
    "thinking-detail",
    425,
    274,
    [0.85, 1.21, 2, 5.9].map((t) => [1, t, -47, 302, 1.28]),
  );
  await board(
    "wrist-detail",
    306,
    220,
    [
      [0, 0, -122, 418, 2.01],
      [1, 2, -33, 288, 2.2],
      [2, 2.05, -56, 365, 2.2],
      [3, 2, 130, 288, 2.01],
    ],
    undefined,
    2,
  );
  await board(
    "thinking-grip",
    384,
    225,
    [
      [1, 1.1, 14, -14, 2.25],
      [1, 1.46, 10, -17, 2.45],
      [1, 2.4, 10, -17, 2.45],
      [1, 5.84, 14, -14, 2.25],
    ],
    ["pink", "fit"],
    1,
    "wrist.r",
  );
  await board(
    "motion-layers",
    308,
    401,
    [
      [2, 1.45, 0, 270, 0.795],
      [3, 2.1, 0, 270, 0.795],
      [1, 1.4, 0, 270, 0.795],
    ],
    ["png", "base", "shared", "fit"],
  );
  if (catalog.length === 8) {
    await board(
      "idle-detail",
      296,
      210,
      [0, 2.8, 2.9, 5.55, 5.65, 10.08].map((t) => [0, t, 0, 195, 1.16]),
      undefined,
      2,
    );
    await board(
      "notification-detail",
      290,
      530,
      [0.35, 0.73, 1.08, 2.03, 2.9, 3.57].map((t) => [4, t, -112, 397, 1.04]),
      undefined,
      2,
    );
    await board(
      "done-detail",
      310,
      299,
      [0.23, 0.49, 0.95, 1.78, 2.5, 2.79].map((t) => [5, t, 0, 192, 1.03]),
      undefined,
      2,
    );
    await board(
      "error-detail",
      316,
      391,
      [1.35, 1.58, 1.76, 2.14, 4.42, 4.61].map((t) => [6, t, -59, 391, 1.05]),
      undefined,
      2,
    );
    await board(
      "sleeping-detail",
      310,
      265,
      [0.55, 1.18, 2.3, 3.38, 4.8, 5.12].map((t) => [7, t, 0, 210, 1.16]),
      undefined,
      2,
    );
  }
  await useVariant("fit");
  return snapshots;
}

export function writeReviewPage(out, takes) {
  const counts = Object.fromEntries(takes.map(({ id, count }) => [id, count]));
  const template = readFileSync(new URL("./review.html", import.meta.url), "utf8");
  writeFileSync(
    join(out, "review.html"),
    template.replace('"__FILM__"', JSON.stringify({ counts, fps })),
  );
}

export async function captureFitting(page, out) {
  await page.addScriptTag({ content: referencePlayer() });
  const specs = await page.evaluate(prepareReview, fps);
  save(join(out, "standing.png"), await page.evaluate(() => window.renderPair({ i: 0 }, 0)));
  const full = specs.length === 8;
  const motions = full ? specs.map((_, i) => i) : [2, 3, 1];
  const cuts = [
    ["thinking-to-work", 1, [[57, 2]], 2.5],
    ["waiting-permission-to-work", 3, [[135, 2]], 2.5],
  ];
  if (full)
    cuts.push(
      ["idle-to-thinking", 0, [[169, 1]], 2.1],
      ["working-to-done", 2, [[62, 5]], 3.5],
      [
        "notification-to-work",
        4,
        [
          [57, 1],
          [112, 2],
        ],
        3.8,
      ],
      ["done-to-sleeping", 5, [[68, 7]], 3.6],
      ["error-to-waiting", 6, [[96, 3]], 2.5],
      ["sleeping-to-idle", 7, [[199, 0]], 1.7],
    );
  const takes = [
    ...motions.map((i) => ({
      i,
      id: specs[i].id,
      count: Math.ceil(specs[i].total * fps - 1e-7) + 1,
    })),
    ...cuts.map(([id, i, changes, tail]) => ({
      i,
      id,
      changes,
      count: changes.at(-1)[0] + Math.round(tail * fps) + 1,
    })),
    ...motions
      .filter((i) => !specs[i].once)
      .map((i) => ({
        i,
        id: specs[i].id + "-loop",
        loops: 3,
        count: Math.ceil(3 * specs[i].hold * fps - 1e-7),
      })),
  ];
  const single = process.argv.includes("--take")
    ? process.argv[process.argv.indexOf("--take") + 1]
    : null;
  if (single && !takes.some((t) => t.id === single)) throw Error("Unknown take " + single);
  if (!single) {
    const sheets = await page.evaluate(contactSheets);
    for (const [name, image] of Object.entries(sheets)) save(join(out, name + ".png"), image);
    if (!process.argv.includes("--film")) return;
  }
  // Keep the lossless pairs available for the artist. All movies are
  // derived from the same numbered frames, without motion interpolation.
  for (const take of takes) {
    const { id, count } = take;
    if (single && id !== single) continue;
    console.log("Drawing", id, count);
    const frames = join(out, "frames", id);
    mkdirSync(frames, { recursive: true });
    for (let start = 0; start < count; start += 6) {
      const images = await page.evaluate(
        ([take, start, n]) =>
          Array.from({ length: n }, (_, k) => window.renderPair(take, start + k)),
        [take, start, Math.min(count - start, 6)],
      );
      for (const [k, data] of images.entries())
        save(join(frames, String(start + k).padStart(4, "0") + ".png"), data);
    }
    ffmpeg(
      "-framerate",
      String(fps),
      "-i",
      join(frames, "%04d.png"),
      "-frames:v",
      String(count),
      "-an",
      "-c:v",
      "libx264",
      "-crf",
      "13",
      "-preset",
      "veryfast",
      "-threads",
      "4",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      join(out, id + ".mp4"),
    );
  }
  if (single) return;
  assembleReview(out, takes, full);
}

export function assembleReview(out, takes, full) {
  function assemble(name, subset) {
    const list = join(out, name + ".txt");
    // MP4 container durations are rounded to milliseconds. Use the
    // exact frame count at each join so the 60 Hz clock stays uniform.
    const entries = subset.map(
      ({ id, count }) => "file '" + id + ".mp4'\nduration " + (count / fps).toFixed(6) + "\n",
    );
    writeFileSync(list, entries.join(""));
    const movie = join(out, name + ".mp4");
    ffmpeg("-f", "concat", "-i", list, "-c:v", "copy", "-movflags", "+faststart", movie);
    if (name === "compare")
      ffmpeg(
        "-i",
        movie,
        "-c:v",
        "copy",
        "-bsf:v",
        "setts=pts=2*PTS:dts=2*DTS:duration=2*DURATION,h264_metadata=tick_rate=" + fps,
        "-movflags",
        "+faststart",
        join(out, "compare-half.mp4"),
      );
  }
  assemble(
    "compare",
    takes.filter((t) => !t.loops),
  );
  assemble(
    "loops",
    takes.filter((t) => t.loops),
  );
  if (full)
    assemble(
      "remaining",
      takes.filter((t) => !t.loops && !t.changes && (t.i === 0 || t.i >= 4)),
    );
  writeReviewPage(out, takes);
}
