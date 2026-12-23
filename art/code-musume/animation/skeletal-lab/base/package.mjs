import { readFileSync as read, writeFileSync as write } from "node:fs";

const insert =
  (file, module = false) =>
  () =>
    read(file, "utf8")
      .replace(/<\/script/gi, "<\\/script")
      .replace(module ? "export function makePlayer" : "/*unneeded*/", "function makePlayer");
write(
  "preview.html",
  read("viewer.html", "utf8")
    .replace("/*ENGINE*/", insert("../build/player.js"))
    .replace("/*SAMPLER*/", insert("material.js"))
    .replace("/*CONTROLLER*/", insert("motion-player.mjs", true))
    .replace('"__RIG_JSON__"', insert("checks/character.json")),
);
