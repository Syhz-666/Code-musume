// Photograph the actual offline player. The PNGs and movies are for manual
// side-by-side review, never inputs to the animation.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { out, timing } from "./build.mjs";

const { chromium } = createRequire(import.meta.url)(
  "../../../../../apps/pet/node_modules/playwright-core",
);
const folder = join(out, "review");
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const names = ["codex", "default"];
const film = process.argv.includes("--film");
const dry = process.argv.includes("--unlit");
const { rate, hold } = timing;
const sizes = [];
const pngDir = (id) => join(folder, id + (dry ? "-unlit" : ""));
const lines = [];
const edge = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await edge.newPage({ viewport: { width: 1180, height: 976 } });
  await page.route(/^https?:/, (route) => route.abort());
  page.on("pageerror", (e) => lines.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") lines.push(m.text());
  });
  await page.goto(pathToFileURL(join(out, "preview.html")).href);
  await page.waitForFunction(
    () => window.studio || document.getElementById("status").textContent.includes("失败"),
  );
  if (!(await page.evaluate(() => Boolean(window.studio)))) throw Error(lines.join("\n"));
  if (!dry) await page.screenshot({ path: join(out, "studio.png") });
  // Each half is 576 × 624. The same source time is used on both sides.
  // Include the end pose for scrubbing, without adding a frame to the take.
  for (const id of names) {
    mkdirSync(pngDir(id), { recursive: true });
    const total = await page.evaluate((id) => window.studio.clips[id].seconds, id);
    const count = Math.round(rate * total);
    sizes.push(count + 1);
    for (let i = 0; i <= count; i++) {
      const png = await page.evaluate(
        ({ id, time, index, fx }) => {
          const { original, paint } = window.studio;
          const image = paint(id, time, fx),
            w = image.width,
            h = image.height;
          const canvas = Object.assign(document.createElement("canvas"), {
            width: w * 2,
            height: h + 52,
          });
          const g = canvas.getContext("2d");
          g.fillStyle = fx ? "#e6ecf6" : "#28334a";
          g.fillRect(0, 0, 2 * w, h + 52);
          g.fillStyle = "#233451";
          g.fillRect(0, 0, 2 * w, 52);
          g.fillStyle = fx ? "#c6d2e3" : "#445570";
          g.fillRect(w - 2, 52, 2, h);
          g.imageSmoothingQuality = "high";
          original(g, 0, 52, w, h, id, time);
          g.drawImage(image, w, 52);
          g.font = "600 20px Microsoft YaHei UI, sans-serif";
          g.fillStyle = "#e4eefe";
          g.fillText("原版换装", 24, 34);
          g.fillText(fx ? "新版骨架" : "新版骨架 · 关光效", w + 23, 34);
          g.fillStyle = "#bdeafb";
          g.textAlign = "center";
          g.fillText(id === "codex" ? "居家睡衣 → Codex" : "Codex → 居家睡衣", w * 0.62, 34);
          g.font = "19px Consolas, monospace";
          g.textAlign = "right";
          g.fillText(`${time.toFixed(3)} s    #${String(index).padStart(3, "0")}`, 2 * w - 25, 33);
          return canvas.toDataURL("image/png").split(",")[1];
        },
        { id, time: i / rate, index: i, fx: !dry },
      );
      writeFileSync(
        join(pngDir(id), `${String(i).padStart(4, "0")}.png`),
        Buffer.from(png, "base64"),
      );
      if (lines.length) throw Error(lines.join("\n"));
    }
    console.log(id, count, "frames and the resting pose");
  }
} finally {
  await edge.close();
}
if (film) {
  const prefix = dry ? "unlit" : "compare";
  const input = names.flatMap((id) => [
    "-framerate",
    String(rate),
    "-i",
    join(pngDir(id), "%04d.png"),
  ]);
  // The exported neutral endpoint already accounts for one hold frame.
  const filter = `${sizes
    .map(
      (n, i) =>
        `[${i}:v]trim=end_frame=${n},fps=${rate},tpad=stop_mode=clone:stop=${hold - 1}[p${i}]`,
    )
    .join(";")};[p0][p1]concat=n=2:v=1:a=0,setpts=N/(${rate}*TB)[reel]`;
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
  const solo = ";[reel]split[comparison][pair];[pair]crop=iw/2:ih-52:iw/2:52[new]";
  const outputs = dry
    ? ["-map", "[reel]", ...encode, join(out, `${prefix}.mp4`)]
    : [
        "-map",
        "[comparison]",
        ...encode,
        join(out, `${prefix}.mp4`),
        "-map",
        "[new]",
        ...encode,
        join(out, "costume.mp4"),
      ];
  execFileSync(
    ffmpeg,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      ...input,
      "-filter_complex",
      filter + (dry ? "" : solo),
      ...outputs,
    ],
    { stdio: "inherit" },
  );
  console.log(join(out, `${prefix}.mp4`));
}
