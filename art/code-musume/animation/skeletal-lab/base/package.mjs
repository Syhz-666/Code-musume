import { readFileSync as read, writeFileSync as write } from "node:fs";
import pngAssets from "./lab/png-assets.cjs";
import pngPair from "./lab/png-pair.cjs";
import registry from "./versions.json" with { type: "json" };

const template = (file) =>
  read(file, "utf8").replaceAll("__RIG_VERSION__", registry.labels[registry.current]);
const insert =
  (file, module = false) =>
  () =>
    read(file, "utf8")
      .replace(/<\/script/gi, "<\\/script")
      .replace(module ? "export function makePlayer" : "/*unneeded*/", "function makePlayer");
write(
  "preview.html",
  template("viewer.html")
    .replace("/*ENGINE*/", insert("../build/player.js"))
    .replace("/*SAMPLER*/", insert("material.js"))
    .replace("/*CONTROLLER*/", insert("motion-player.mjs", true))
    .replace('"__RIG_JSON__"', insert("checks/character.json")),
);
// Keep the atlas out of the rig. Only the offline comparison embeds PNGs.
write(
  "review.html",
  template("comparison.html")
    .replace("/*ENGINE*/", insert("../build/player.js"))
    .replace("/*SAMPLER*/", insert("material.js"))
    .replace("/*PAIR*/", () => pngPair.toString())
    .replace('"__RIG_JSON__"', insert("checks/character.json"))
    .replace('"__ATLAS_JSON__"', () => JSON.stringify(pngAssets())),
);
