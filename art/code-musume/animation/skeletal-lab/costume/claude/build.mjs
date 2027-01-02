// Build an offline file with the existing three garment paintings and
// two reference sheets. No changes to the live atlas or desktop manifest.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { claudePerformance } from "../../claude/performance.mjs";
import { claudeTimeline } from "../../claude/timeline.mjs";
import { baseRig } from "../../codex/build.mjs";
import { codexPerformance } from "../../codex/performance.mjs";
import { codexTimeline } from "../../codex/timeline.mjs";
import { prepare } from "./fitting.mjs";
import { readings } from "./routes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../../.."),
  lab = join(here, "../..");
const assets = join(root, "apps/pet/assets");
export const out = join(root, "artifacts/design/preprocessed/skeletal-lab/costume-claude");
const read = (file) => readFileSync(file, "utf8");
const manifest = (name) => JSON.parse(read(join(assets, name, "musume.json")));
export const clips = readings(manifest("claude-original"));
const url = (name) =>
  "data:image/" +
  (name.endsWith(".webp") ? "webp" : "png") +
  ";base64," +
  readFileSync(name).toString("base64");
const art = (name) => url(join(lab, `${name}.png`));
function rest(id) {
  const fitting = baseRig();
  const timings = manifest(`${id}-original`).forms[0].clips;
  if (id === "codex") codexPerformance(fitting, codexTimeline(fitting.catalog, timings, true));
  else claudePerformance(fitting, claudeTimeline(fitting.catalog, timings));
  return fitting.skeleton.animations.find((a) => a.name === "idle");
}
function pack() {
  const data = baseRig();
  const images = {
    torso: art("base/art/torso"),
    pink: art("homewear/art/pink"),
    ...Object.fromEntries(
      ["gown", "armlets", "limbs", "sleeves", "veils"].map((k) => [k, art(`codex/art/${k}`)]),
    ),
    dress: art("claude/art/turnaround"),
    linen: art("claude/art/sleeves"),
    capes: art("claude/art/cape"),
  };
  const orders = prepare(data, images, clips, { codex: rest("codex"), claude: rest("claude") });
  const originals = {};
  for (const { image } of Object.values(clips))
    originals[image] ??= url(join(assets, "claude-original", image));
  const timings = Object.fromEntries(
    ["codex", "claude"].map((id) => {
      const { frames, fps } = manifest(`${id}-original`).forms[0].clips.idle;
      return [id, { idle: { frames, fps } }];
    }),
  );
  return { data, orders, clips, originals, timings };
}
async function build() {
  const { build: bundle } = createRequire(join(root, "apps/pet/package.json"))("vite");
  const result = await bundle({
    root: here,
    publicDir: false,
    configFile: false,
    envFile: false,
    logLevel: "error",
    build: {
      write: false,
      minify: false,
      lib: { entry: join(here, "studio.mjs"), name: "ClaudeCostumes", formats: ["iife"] },
    },
  });
  const code = [
    read(join(lab, "build/player.js")),
    read(join(lab, "base/material.js")),
    result[0].output[0].code,
  ].join("\n");
  const payload = gzipSync(JSON.stringify(pack()), { level: 2 }).toString("base64");
  const html = read(join(here, "studio.html"))
    .replace("<!--PAYLOAD-->", () => payload)
    .replace("/*STUDIO*/", () => code.replace(/<\/script/gi, "<\\/script"));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "preview.html"), html);
  console.log(join(out, "preview.html"));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
