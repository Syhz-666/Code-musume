// Run independently of the desktop build. The .rig remains byte-for-byte untouched.
import { mkdirSync, readFileSync as read, writeFileSync as write } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import pngPair from "../base/lab/png-pair.cjs";
import { installTorso } from "../base/torso.mjs";
import { installGarment } from "./garment.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
export const out = join(root, "artifacts/design/preprocessed/skeletal-lab/homewear-v1");
const archive = join(root, "apps/pet/assets/homewear-original");
export const builtin = join(root, "apps/pet/assets/builtin");
const text = (name) => read(join(here, name), "utf8");
const image = (file) => "data:image/png;base64," + read(file).toString("base64");
export function baseRig() {
  return JSON.parse(gunzipSync(read(join(builtin, "base.rig"))));
}
export function example() {
  const rig = baseRig();
  const form = JSON.parse(read(join(archive, "musume.json"))).forms.find((f) => f.id === "default");
  const clips = {};
  for (const { id } of rig.catalog) {
    if (!form.clips[id]) throw Error("Missing original homewear clip " + id);
    for (const name of [id + "-enter", id, id + "-exit"]) {
      if (form.clips[name]) clips[name] = form.clips[name];
    }
  }
  const files = {};
  for (const clip of Object.values(clips)) {
    const src = clip.image || form.image;
    files[src] ??= image(join(archive, src));
  }
  installTorso(rig, image(join(here, "../base/art/torso.png")));
  installGarment(rig, image(join(here, "art/pink.png")));
  return { rig, original: { ...form, clips, files } };
}

function build() {
  mkdirSync(out, { recursive: true });
  const { rig, original } = example();
  const lib = [
    text("../build/player.js"),
    text("../base/material.js"),
    text("../base/motion-player.mjs").replace("export function", "function"),
    text("garment.mjs").replaceAll("export function", "function"),
    pngPair.toString(),
  ].join("\n");
  const html = text("studio.html")
    .replace("/*LIB*/", () => lib.replace(/<\/script/gi, "<\\/script"))
    .replace('"__DATA__"', () => JSON.stringify(rig))
    .replace('"__ORIGINAL__"', () => JSON.stringify(original));
  write(join(out, "preview.html"), html);
  console.log("Wrote", join(out, "preview.html"));
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
