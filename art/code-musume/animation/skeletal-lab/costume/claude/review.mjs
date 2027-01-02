// Capture the offline stage itself. Each pair is sampled at the same
// instant. These PNGs are for visual review only and never enter the rig.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { clips, out } from "./build.mjs";
import { hold, label, order, rate, timeAt } from "./routes.mjs";

const { chromium } = createRequire(import.meta.url)(
  "../../../../../../apps/pet/node_modules/playwright-core",
);
const film = process.argv.includes("--film");
const fx = !process.argv.includes("--unlit");
const entry = process.argv.find((v) => v.startsWith("--entry="))?.slice(8) || "neutral";
const names = {
  neutral: "",
  breath: "呼吸中",
  closing: "正在闭眼",
  closed: "双眼闭合",
  opening: "正在睁眼",
};
if (!Object.hasOwn(names, entry)) throw Error(`Unknown entry ${entry}`);
const destination = entry === "neutral" ? out : join(out, "handoff", entry);
const only = process.argv.find((v) => v.startsWith("--only="))?.slice(7);
const which = only ? only.split(",") : order;
if (!which.every((id) => order.includes(id))) throw Error(`Unknown direction ${only}`);
const dir = (id) => join(destination, "review", id + (fx ? "" : "-unlit"));
const png = (path, b64) => writeFileSync(path, Buffer.from(b64, "base64"));
const number = (n) => String(n).padStart(4, "0");
const across = 5,
  down = 7,
  pageSize = across * down;
// One sheet of real idle motion precedes the first change frame.
const preroll = entry === "neutral" ? 0 : pageSize;

// Save the enlarged pair and fit a copy into a two-up 144 × 156 strip.
// Keep the actual in-between frames even when multiple ticks share one cel.
function capture({ id, sec, i, last, heading, effects, cols, rows, trigger, pre, caption }) {
  const { original, paint, clips, idlePhase, triggerTime } = window.studio;
  const phase = idlePhase(id, triggerTime(id, trigger));
  const b = paint(id, sec, effects, phase);
  const w = b.width,
    h = b.height;
  const max = rows * cols,
    index = i % max;
  const canvas = (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height });
  if (!index) {
    window.contact = canvas(292 * cols, 159 * Math.ceil(Math.min(max, last - i + 1) / cols));
  }
  window.pair ??= canvas(2 * w, h + 52);
  const pair = window.pair;
  const g = pair.getContext("2d");
  g.fillStyle = effects ? "#253247" : "#e8edf6";
  g.fillRect(0, 0, 2 * w, h + 52);
  g.fillStyle = "#182338";
  g.fillRect(0, 0, 2 * w, 52);
  g.fillStyle = effects ? "#485469" : "#c9d4e1";
  g.fillRect(w - 1, 52, 1, h);
  g.imageSmoothingQuality = "high";
  if (sec < 0) g.drawImage(b, 0, 52);
  else original(g, 0, 52, w, h, id, sec);
  g.drawImage(b, w, 52);
  g.fillStyle = "#d6e0f0";
  g.font = "bold 18px Microsoft YaHei UI, sans-serif";
  g.fillText(sec < 0 ? "共同待机" : "原版", 22, 33);
  g.fillText(["新版骨架", caption, !effects && "关光效"].filter(Boolean).join(" · "), w + 22, 33);
  g.textAlign = "right";
  g.fillStyle = "#ffc49c";
  g.fillText(heading, w - 21, 33);
  g.font = "16px Consolas,monospace";
  g.fillStyle = "#d6e0f0";
  const tag = i < pre ? `−${pre - i}` : String(i - pre).padStart(3, "0");
  g.fillText(`${sec.toFixed(3)} s   ${tag} / ${last - pre}`, 2 * w - 24, 32);
  g.textAlign = "left";
  const s = window.contact.getContext("2d");
  const x = (index % cols) * 292,
    y = Math.floor(index / cols) * 159;
  window.small ??= canvas(576, 312);
  const small = window.small.getContext("2d");
  small.drawImage(pair, 0, 52, 2 * w, h, 0, 0, 576, 312);
  s.fillStyle = effects ? "#101927" : "#9ba7b6";
  s.fillRect(x, y, 292, 159);
  s.drawImage(window.small, x, y, 288, 156);
  s.font = "11px Consolas,monospace";
  s.fillStyle = effects ? "#f7e2cd" : "#172641";
  s.fillText(i - pre, x + 3, y + 12);
  if (sec >= 0)
    s.fillText(
      Math.min(clips[id].frames - 1, Math.floor(sec * clips[id].fps + 1e-6)),
      x + 3,
      y + 24,
    );
  return {
    png: pair.toDataURL().split(",")[1],
    sheet: index === max - 1 || i === last ? window.contact.toDataURL().split(",")[1] : null,
  };
}

const edge = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await edge.newPage({ viewport: { width: 1260, height: 968 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route(/^https?:/, (route) => route.abort());
  await page.goto(`${pathToFileURL(join(out, "preview.html")).href}?still`);
  await page.waitForFunction(
    () => window.studio || document.querySelector("#status").textContent.includes("失败"),
  );
  if (!(await page.evaluate(() => Boolean(window.studio)))) throw Error(errors.join("\n"));
  if (fx && !only && !preroll) {
    await page.evaluate(() => window.studio.seek(155));
    await page.screenshot({ path: join(out, "studio.png") });
  }
  for (const id of which) {
    const last = clips[id].last + preroll;
    mkdirSync(dir(id), { recursive: true });
    for (let i = 0; i <= last; i++) {
      const frame = await page.evaluate(capture, {
        id,
        sec: timeAt(clips[id], i - preroll),
        trigger: entry,
        pre: preroll,
        caption: names[entry],
        i,
        last,
        heading: label(id),
        effects: fx,
        cols: across,
        rows: down,
      });
      if (errors.length) throw Error(errors.join("\n"));
      png(join(dir(id), `${number(i)}.png`), frame.png);
      if (frame.sheet) {
        const first = i - (i % pageSize);
        png(join(dir(id), `sheet-${number(first)}.png`), frame.sheet);
        console.log(id, first - preroll, "..", i - preroll);
      }
    }
  }
} finally {
  await edge.close();
}
if (film) {
  const inputs = order.flatMap((id) => [
    "-framerate",
    String(rate),
    "-i",
    join(dir(id), "%04d.png"),
  ]);
  const stops = order.map(
    (id, i) =>
      "[" +
      i +
      ":v]trim=end_frame=" +
      (clips[id].last + preroll + 1) +
      ",tpad=stop_mode=clone:stop=" +
      (hold - 1) +
      "[p" +
      i +
      "]",
  );
  const concat =
    order.map((_, i) => `[p${i}]`).join("") +
    "concat=n=" +
    order.length +
    ":v=1:a=0,setpts=N/(" +
    rate +
    "*TB)";
  const filter =
    stops.join(";") +
    ";" +
    concat +
    (fx ? ",split[pair][both];[both]crop=iw/2:ih-52:iw/2:52[solo]" : "[pair]");
  const encode = [
    "-r",
    String(rate),
    "-c:v",
    "libx264",
    "-crf",
    "15",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
  ];
  const video = join(destination, fx ? "compare.mp4" : "unlit.mp4");
  execFileSync(
    process.env.FFMPEG_PATH || "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      ...inputs,
      "-filter_complex",
      filter,
      "-map",
      "[pair]",
      ...encode,
      video,
      ...(fx ? ["-map", "[solo]", ...encode, join(destination, "costume.mp4")] : []),
    ],
    { stdio: "inherit" },
  );
  console.log(video);
}
