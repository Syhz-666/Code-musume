import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { installTorso } from "../base/torso.mjs";
import { installGarment } from "./garment.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  root = resolve(here, "../../../../..");
export const first = process.argv.includes("--first");
export const full = process.argv.includes("--full");
if (first && full) throw Error("Choose one fitting, --first or --full");
const fitting = first || full;
export const out = join(
  root,
  "artifacts/design/preprocessed/skeletal-lab",
  full ? "codex-round2" : first ? "codex-round1" : "codex-v1",
);
const builtin = join(root, "apps/pet/assets/builtin");
const original = join(builtin, "../codex-original");
const text = (f) => readFileSync(join(here, f), "utf8");
const url = (f) =>
  "data:image/" +
  (f.endsWith(".webp") ? "webp" : "png") +
  ";base64," +
  readFileSync(f).toString("base64");
export function baseRig() {
  return JSON.parse(gunzipSync(readFileSync(join(builtin, "base.rig"))));
}
function fabrics() {
  return {
    torso: url(join(here, "../base/art/torso.png")),
    gown: url(join(here, "art/gown.png")),
    armlets: url(join(here, "art/armlets.png")),
    sleeves: url(join(here, "art/sleeves.png")),
    veils: url(join(here, "art/veils.png")),
    limbs: url(join(here, "art/limbs.png")),
  };
}
export function example() {
  const data = baseRig();
  const sheets = fabrics();
  installTorso(data, sheets.torso);
  installGarment(data, sheets);
  return data;
}
function build() {
  mkdirSync(out, { recursive: true });
  const data = fitting ? baseRig() : example();
  const form = JSON.parse(readFileSync(join(original, "musume.json"))).forms.find(
    (f) => f.id === "codex",
  );
  const files = {};
  for (const [id, clip] of Object.entries(form.clips)) {
    if (id.startsWith("form-to-") || id.endsWith("-still")) continue;
    if (first && !/^(idle|thinking|working|waiting-permission)(-enter|-exit)?$/.test(id)) continue;
    const file = clip.image ?? form.image;
    files[file] ??= url(join(original, file));
  }
  const lib = [
    "../build/player.js",
    "../base/material.js",
    "../base/motion-player.mjs",
    "../base/retarget.mjs",
    "performance.mjs",
    "timeline.mjs",
    "garment.mjs",
    ...(fitting ? ["../base/torso.mjs", "fitting.mjs"] : []),
  ]
    .map((file) => {
      // The standalone file works offline under file:// without a module
      // server. Garment helpers are already in scope before the fitting.
      const js = text(file);
      if (!file.endsWith(".mjs")) return js;
      return js
        .replace(
          /^(?:import|export) \{[^}]+\} from "(?:\.\/garment|\.\.\/base\/retarget)\.mjs";/gm,
          "",
        )
        .replace(/^export (?=function |const )/gm, "");
    })
    .join("\n");
  // Only the offline fitting can compare the homewear hand in motion.
  // Scope the existing garment helpers so their names cannot shadow Codex.
  const pajamas = fitting
    ? "const homewearPattern = (()=>{\n" +
      text("../homewear/garment.mjs").replace(/^export /gm, "") +
      "\nreturn { installGarment, dress };})();"
    : "";
  const html = text("studio.html")
    .replace("/*LIB*/", () => (lib + "\n" + pajamas).replace(/<\/script/gi, "<\\/script"))
    .replace('"__FITTING__"', () =>
      JSON.stringify(
        fitting ? { first, ...fabrics(), pink: url(join(here, "../homewear/art/pink.png")) } : null,
      ),
    )
    .replace('"__DATA__"', () => JSON.stringify(data))
    .replace('"__SOURCE__"', () => JSON.stringify({ ...form, files }));
  writeFileSync(join(out, "preview.html"), html);
  console.log(join(out, "preview.html"));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
