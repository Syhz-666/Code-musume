// Compare the registered (pre-atlas) PNGs and two actual players. One
// camera and one clock. The magnifiers crop the very same rendered pose.
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const cuts = require("../project-frames.cjs");

function camera() {
  const { actor, data } = lab;
  const panel = (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height });
  const sprite = panel(960, 1000),
    view = poseView(sprite),
    scale = 2.5;
  const source = panel(960, 1000),
    src = source.getContext("2d");
  const cache = new Map();
  const decode = async (url) => {
    const im = new Image();
    im.src = url;
    await im.decode();
    return im;
  };
  const film = panel(1488, 844);
  let sheet;
  const shot = (i, t) => {
    actor.play(data.catalog[i].id, { loop: false, mix: 0 });
    actor.update(t);
    view.draw(actor, { x: 0, y: 529, zoom: scale });
    return sprite;
  };
  window.priorShot = ({ i, t }) => shot(i, t).toDataURL();
  const label = (g, text, x, y, ink = "#e4edf7", size = 20) => {
    g.font = "600 " + size + 'px "Microsoft YaHei UI", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = ink;
    g.fillText(text, x, y);
  };
  const panelWidth = 480;
  function paint(g, images, top, height, cx, cy, zoom, colors) {
    g.imageSmoothingQuality = "high";
    const w = (panelWidth * scale) / zoom,
      h = (height * scale) / zoom;
    images.forEach((im, k) => {
      const left = 12 + k * (panelWidth + 12);
      g.fillStyle = colors?.[k] ?? "#203044";
      g.fillRect(left, top, panelWidth, height);
      g.drawImage(
        im,
        480 + (cx - 166) * scale - w / 2,
        500 + (cy - 200) * scale - h / 2,
        w,
        h,
        left,
        top,
        panelWidth,
        height,
      );
    });
  }
  window.comparePose = async ({ i, t, parts, prior, strip, idx, count }) => {
    src.clearRect(0, 0, source.width, source.height);
    src.save();
    src.imageSmoothingQuality = "high";
    src.globalCompositeOperation = "lighter";
    for (const {
      tag,
      src: bytes,
      f,
      registration: [rw, left, top],
    } of parts) {
      if (!cache.has(tag)) cache.set(tag, await decode("data:image/png;base64," + bytes));
      src.globalAlpha = f;
      src.drawImage(
        cache.get(tag),
        480 + (left - 96.5) * 3.82 * scale,
        500 + (13 + (top - 64.5) * 3.82) * scale,
        rw * 3.82 * scale,
        201 * 3.82 * scale,
      );
    }
    src.restore();
    for (const k of cache.keys()) if (!parts.some((r) => r.tag === k)) cache.delete(k);
    const images = [source, await decode(prior), shot(i, t)];
    const hair = strip === "temple";
    const names = hair
      ? [
          rig.labels[18] + "  ·  原来的白底",
          data.rigVersion + "  ·  同一位置",
          data.rigVersion + "  ·  更换底色",
        ]
      : ["原片  ·  打包前 PNG", rig.labels[18] + "  ·  调整前", data.rigVersion + "  ·  当前骨架"];
    const region = {
      lift: [234, 157, 218, 2.31],
      nod: [332, 171, 244, 1.8],
      corner: [269, 102, 219, 3.75],
      temple: [408, 37, 174, 4.97],
    }[strip];
    const rowH = region?.[0] + 37;
    if (strip && !idx) sheet = panel(1488, 56 + count * rowH);
    const dst = strip ? sheet : film,
      g = dst.getContext("2d");
    if (!strip || !idx) {
      g.fillStyle = "#f3f6fa";
      g.fillRect(0, 0, dst.width, dst.height);
      const inks = hair ? ["#864531", "#11675b", "#11675b"] : ["#1e3958", "#864531", "#11675b"];
      for (const [k, n] of names.entries()) label(g, n, 252 + 492 * k, 27, inks[k], 22);
    }
    if (strip) {
      const top = 52 + idx * rowH;
      paint(
        g,
        hair ? [images[1], images[2], images[2]] : images,
        top,
        ...region,
        hair ? ["#1c2433", "#1c2433", "#3b7871"] : null,
      );
      label(
        g,
        data.catalog[i].label + "     " + t.toFixed(3) + " s",
        744,
        top + region[0] + 18,
        "#304659",
        17,
      );
      if (idx + 1 < count) return null;
    } else {
      paint(g, images, 53, 493, 166, 192, 1.29);
      const thinking = i === 1;
      paint(g, images, 555, 235, ...(thinking ? [157, 210, 2.22] : [170, 265, 1.83]));
      const s = data.catalog[i];
      label(
        g,
        s.label + "      " + t.toFixed(2) + " / " + s.total.toFixed(2) + " s",
        744,
        814,
        "#23435a",
      );
      const w = (1456 * t) / s.total;
      g.fillStyle = "#d9e4ef";
      g.fillRect(16, 836, 1456, 4);
      g.fillStyle = "#1c7c70";
      g.fillRect(16, 836, w, 4);
    }
    return dst.toDataURL().split(",")[1];
  };
  return data.catalog.map((s) => s.total);
}

module.exports = async (current) => {
  const prior = await current.context().browser().newPage();
  await prior.route(/^https?:/, (r) => r.abort());
  try {
    await prior.goto(pathToFileURL(resolve("../base-v18/preview.html")).href + "#review");
    await prior.waitForFunction(() => window.ready);
    const times = await current.evaluate(camera);
    assert.deepEqual(await prior.evaluate(camera), times, "unequal clip lengths");
    const render = async (i, t, extra = {}) => {
      const before = await prior.evaluate((q) => window.priorShot(q), { i, t });
      const png = await current.evaluate((q) => window.comparePose(q), {
        i,
        t,
        prior: before,
        parts: cuts(i, t),
        ...extra,
      });
      return png && Buffer.from(png, "base64");
    };
    for (const [strip, i, beats] of [
      ["temple", 0, [0]],
      ["corner", 0, [0, 3.625]],
      ["lift", 1, [1.25, 44 / 24, 55 / 24, 76 / 24, 4.75, 5.625]],
      ["nod", 5, [0, 6 / 24, 14 / 24, 24 / 24, 44 / 24, 54 / 24]],
    ]) {
      for (const [idx, t] of beats.entries()) {
        const frame = await render(i, t, { strip, idx, count: beats.length });
        if (frame) writeFileSync("checks/" + strip + ".png", frame);
      }
    }
    if (!process.argv.includes("--film")) return;
    const movie = "review/portrait.mp4";
    const sink = spawn(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-framerate",
        "60",
        "-vcodec",
        "png",
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "3",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "12",
        "-preset",
        "veryfast",
        "-movflags",
        "+faststart",
        movie,
      ],
      { stdio: ["pipe", "inherit", "inherit"] },
    );
    const closed = once(sink, "close");
    let count = 0;
    try {
      for (const i of [1, 5]) {
        const size = Math.round(times[i] * 60);
        for (let j = 0; j < size; j++) {
          const buf = await render(i, j / 60);
          if (!sink.stdin.write(buf)) await once(sink.stdin, "drain");
          count++;
        }
      }
    } finally {
      sink.stdin.end();
    }
    assert.equal((await closed)[0], 0);
    const n = execFileSync("ffprobe", [
      "-v",
      "error",
      "-count_frames",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=nb_read_frames",
      "-of",
      "csv=p=0",
      movie,
    ]);
    assert.equal(count, 558);
    assert.equal(Number(n), count);
    console.log(count, "synchronised frames decoded");
  } finally {
    await prior.close();
  }
};
