// A single offline review file. The Pet build never imports the gallery.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const app = join(root, "apps/pet");
const assets = join(app, "assets");
const out = join(root, "artifacts/design/preprocessed/skeletal-lab/gallery");
const preview = join(out, "preview.html");
const { build, loadConfigFromFile } = createRequire(join(app, "package.json"))("vite");
const config = await loadConfigFromFile(
  { command: "build", mode: "production" },
  join(app, "vite.config.ts"),
  app,
);
const rig = config.config.plugins.find((p) => p.name === "builtin-rig-player");
const [bundle] = await build({
  root: app,
  configFile: false,
  envFile: false,
  publicDir: false,
  plugins: [rig],
  logLevel: "error",
  build: {
    write: false,
    minify: true,
    target: "chrome105",
    lib: { entry: join(here, "gallery.mjs"), formats: ["iife"], name: "MotionGallery" },
  },
});
const code = bundle.output.find((chunk) => chunk.isEntry).code;
const text = (path) => readFileSync(join(here, path), "utf8");
const image = (path) =>
  "data:image/" +
  (path.endsWith(".webp") ? "webp" : "png") +
  ";base64," +
  readFileSync(join(assets, path)).toString("base64");
const [html, tail] = text("gallery.html")
  .replace("/*STYLES*/", () => text("gallery.css"))
  .replace("__AVATAR__", () => image("branding/avatar.png"))
  .split("<!--GALLERY-->");
mkdirSync(out, { recursive: true });
writeFileSync(preview, html);
// Keep reference sheets out of the JS bundle and the initial decode. Only
// open the cells for the selected comparison, including split PNG takes.
for (const folder of ["homewear-original", "codex-original", "claude-original"]) {
  const { forms, changes } = JSON.parse(readFileSync(join(assets, folder, "musume.json"), "utf8"));
  const names = new Set(Object.values(changes ?? {}).map((clip) => clip.image));
  for (const form of forms) {
    for (const [key, clip] of Object.entries(form.clips)) {
      if (!key.endsWith("-still")) names.add(clip.image ?? form.image);
    }
  }
  for (const name of names) {
    const id = `${folder}/${name}`;
    appendFileSync(
      preview,
      `<script id="${id}" type="application/octet-stream">${image(id)}</script>\n`,
    );
  }
}
appendFileSync(preview, `<script>${code.replace(/<\/script/gi, "<\\/script")}</script>${tail}`);
console.log(preview);
