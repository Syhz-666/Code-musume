import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rigSource = (file: string) =>
  fileURLToPath(new URL(`../../art/code-musume/animation/skeletal-lab/${file}`, import.meta.url));

// Tauri 官方基线 + 双入口（架构设计 §8.2）：pet 首屏只加载 Pixi 不加载表单，settings 反之。
export default defineConfig({
  plugins: [
    react(),
    {
      // Reuse the exact player, sampler and controller from the offline preview.
      // No embedded HTML or dynamic evaluation of character data.
      name: "builtin-rig-player",
      resolveId(id) {
        if (id === "virtual:rig-player") return "\0rig-player";
      },
      load(id) {
        if (id !== "\0rig-player") return;
        const source = ["build/player.js", "base/material.js", "base/motion-player.mjs"].map(
          (file) => {
            const path = rigSource(file);
            this.addWatchFile(path);
            return readFileSync(path, "utf8");
          },
        );
        // Use the same clip clock as the fitting without shipping the reference atlases.
        const timings = (outfit: "codex" | "claude") => {
          const reference = fileURLToPath(
            new URL(`./assets/${outfit}-original/musume.json`, import.meta.url),
          );
          this.addWatchFile(reference);
          const { clips } = JSON.parse(readFileSync(reference, "utf8")).forms[0];
          const clock = Object.fromEntries(
            Object.entries<{ frames: number; fps: number }>(clips)
              .filter(([id]) => !id.endsWith("-still") && !id.startsWith("form-to-"))
              .map(([id, { frames, fps }]) => [id, { frames, fps }]),
          );
          return `export const ${outfit}Timings = ${JSON.stringify(clock)};`;
        };
        return [
          ...source,
          "export { RigPlayer, poseView };",
          timings("codex"),
          timings("claude"),
        ].join("\n");
      },
      generateBundle() {
        for (const file of [
          "LICENSE",
          "NOTICE",
          "LICENSE.delaunator",
          "LICENSE.robust-predicates",
        ]) {
          this.emitFile({
            type: "asset",
            fileName: `licenses/bone-2d/${file}.txt`,
            source: readFileSync(rigSource(`build/${file}`)),
          });
        }
      },
    },
    {
      name: "desktop-test-bootstrap",
      resolveId(id) {
        if (id === "virtual:desktop-test") return "\0desktop-test";
      },
      load(id) {
        if (id !== "\0desktop-test") return;
        if (process.env.VITE_E2E !== "1") return "export {};";
        const entry = fileURLToPath(
          new URL(
            "../../tests/desktop/node_modules/@wdio/tauri-plugin/dist-js/index.js",
            import.meta.url,
          ),
        );
        const fontStyle = fileURLToPath(new URL("../../tests/desktop/font.css", import.meta.url));
        return `import ${JSON.stringify(entry.replaceAll("\\", "/"))};import ${JSON.stringify(fontStyle.replaceAll("\\", "/"))};`;
      },
    },
  ],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    outDir: process.env.VITE_E2E === "1" ? "dist-e2e" : "dist",
    target: "chrome105",
    // Vite 8 = Rolldown/Oxc（不再捆绑 esbuild）；布尔值走默认压缩器
    minify: !process.env.TAURI_ENV_DEBUG,
    sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
    rollupOptions: {
      input: {
        pet: "index.html",
        settings: "settings.html",
      },
    },
  },
});
