// Offline comparison only. The desktop never imports the archived recording.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { baseRig } from "../codex/build.mjs";
import { codexPerformance } from "../codex/performance.mjs";
import { codexTimeline } from "../codex/timeline.mjs";
import { prepareCostume } from "./performance.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const builtin = join(root, "apps/pet/assets/builtin");
const original = join(builtin, "../codex-original");
export const out = join(root, "artifacts/design/preprocessed/skeletal-lab/costume-homewear-codex");
export const timing = { rate: 60, hold: 19 };
const text = (name) => readFileSync(join(here, name), "utf8");
const url = (path) =>
  "data:image/" +
  (path.endsWith(".webp") ? "webp" : "png") +
  ";base64," +
  readFileSync(path).toString("base64");
const art = (path) => url(join(here, "..", `${path}.png`));

function prepare() {
  const { forms } = JSON.parse(readFileSync(join(builtin, "musume.json"), "utf8"));
  const {
    changes,
    forms: [layout],
  } = JSON.parse(readFileSync(join(original, "musume.json"), "utf8"));
  const { columns, cellWidth, cellHeight } = layout;
  const clips = {};
  const takes = {};
  for (const [from, to] of [
    ["default", "codex"],
    ["codex", "default"],
  ]) {
    const take = forms.find((f) => f.id === from).clips[`form-to-${to}`];
    if (!take.rig || take.fps !== timing.rate) throw Error(`Unexpected costume clock: ${to}`);
    takes[to] = take;
    clips[to] = {
      ...changes[to],
      columns,
      cellWidth,
      cellHeight,
      seconds: (take.frames - 1) / take.fps,
    };
  }
  const data = baseRig();
  const fitting = baseRig();
  codexPerformance(fitting, codexTimeline(fitting.catalog, layout.clips, true));
  const orders = prepareCostume(
    data,
    {
      torso: art("base/art/torso"),
      pink: art("homewear/art/pink"),
      ...Object.fromEntries(
        ["gown", "armlets", "sleeves", "veils", "limbs"].map((k) => [k, art(`codex/art/${k}`)]),
      ),
    },
    takes,
    fitting.skeleton.animations.find((take) => take.name === "idle"),
  );
  return { data, orders, clips, timing, source: url(join(original, clips.codex.image)) };
}
async function build() {
  const { build: bundle } = createRequire(join(root, "apps/pet/package.json"))("vite");
  const result = await bundle({
    root: here,
    publicDir: false,
    configFile: false,
    logLevel: "error",
    envFile: false,
    build: {
      write: false,
      minify: false,
      lib: { entry: join(here, "studio.mjs"), name: "Costumes", formats: ["iife"] },
    },
  });
  const code = [
    text("../build/player.js"),
    text("../base/material.js"),
    result[0].output[0].code,
  ].join("\n");
  const payload = gzipSync(JSON.stringify(prepare()), { level: 2 }).toString("base64");
  const page = text("studio.html")
    .replace("<!--PAYLOAD-->", () => payload)
    .replace("/*STUDIO*/", () => code.replace(/<\/script/gi, "<\\/script"));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "preview.html"), page);
  console.log(join(out, "preview.html"));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
