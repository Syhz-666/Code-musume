import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const pet = join(root, "apps/pet");
const builtin = join(pet, "assets/builtin");
const archive = join(pet, "assets/claude-original");
export const out = join(root, "artifacts/design/preprocessed/skeletal-lab/claude-live");
const raw = (file) => readFileSync(file).toString("base64");
const png = (path) => "data:image/png;base64," + raw(join(here, path));
const text = (file) => readFileSync(join(here, file), "utf8");

function build() {
  const { forms } = JSON.parse(readFileSync(join(archive, "musume.json")));
  const source = forms.find((s) => s.id === "claude");
  const files = {};
  for (const [id, clip] of Object.entries(source.clips)) {
    if (id.startsWith("form-to-") || id.endsWith("-still")) continue;
    const image = clip.image ?? source.image;
    files[image] ??= "data:image/webp;base64," + raw(join(archive, image));
  }
  const art = {
    torso: png("../base/art/torso.png"),
    dress: png("art/turnaround.png"),
    linen: png("art/sleeves.png"),
    capes: png("art/cape.png"),
  };
  // A single file also works from file://. Scope each module so the
  // fitting and the shared player see the same bindings as in the app.
  const modules = [
    ["../base/motion-player.mjs", "makePlayer"],
    ["../base/retarget.mjs", "fitTimeline, fittingPlayer, fitGesture, openPalms"],
    ["../base/torso.mjs", "installTorso"],
    ["timeline.mjs", "claudeTimeline"],
    ["performance.mjs", "claudePerformance"],
    ["garment.mjs", "claudeCamera, installClaude, dressClaude"],
  ];
  const runtime = modules.map(([file, names]) => {
    const code = text(file)
      .replace(/^import .*;$/gm, "")
      .replace(/^export /gm, "");
    return "const { " + names + " } = (()=>{\n" + code + "\nreturn {" + names + "};})();";
  });
  // Live interruptions use the actual outgoing atlas player as the reference.
  const original = ["sprite-layout", "sprite-playback", "sprite-transition"].map((name) =>
    stripTypeScriptTypes(readFileSync(join(pet, "src", name + ".ts"), "utf8"))
      .replace('import { spriteFramePosition } from "./sprite-layout";', "")
      .replace(/^export /gm, ""),
  );
  const lib = [
    text("../build/player.js"),
    text("../base/material.js"),
    ...runtime,
    ...original,
  ].join("\n");
  const html = text("studio.html")
    .replace("/*LIB*/", () => lib.replace(/<\/script/gi, "<\\/script"))
    .replace('"__ART__"', () => JSON.stringify(art))
    .replace('"__SOURCE__"', () => JSON.stringify({ ...source, files }))
    .replace("__BASE__", () => raw(join(builtin, "base.rig")));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "preview.html"), html);
  console.log(join(out, "preview.html"));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
