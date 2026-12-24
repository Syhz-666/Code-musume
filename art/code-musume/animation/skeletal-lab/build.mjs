// Keep exported projects, embedded previews and frame caches outside the source tree.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import registry from "./base/versions.json" with { type: "json" };

const { current, labels } = registry;
const here = fileURLToPath(new URL(".", import.meta.url));
const lab = resolve(here, "../../../../artifacts/design/preprocessed/skeletal-lab");
const isolated = process.argv.includes("--verify");
// These directory numbers are permanent IDs used by historical comparisons.
const dir = join(lab, "base-v" + current + (isolated ? "-verify" : ""));
for (const name of ["checks", "videos", "review"]) mkdirSync(join(dir, name), { recursive: true });
cpSync(join(here, "build"), join(lab, "build"), { recursive: true });
cpSync(join(here, "base"), dir, { recursive: true });
if (!isolated) {
  // Keep the historical measurements untouched. Use the same probes on the
  // current player so that the two versions use identical camera and units.
  const archive = join(here, "audit-v14-loop");
  cpSync(archive, join(lab, "audit-v14-loop"), { recursive: true, force: false });
  const tests = join(lab, "audit-v" + current + "-loop");
  mkdirSync(tests, { recursive: true });
  for (const name of ["common.mjs", "dynamics.mjs", "runtime.mjs", "arbitrary.mjs", "render.cjs"]) {
    const script = readFileSync(join(archive, name), "utf8");
    writeFileSync(
      join(tests, name),
      script.replaceAll("../base-v14/", "../base-v" + current + "/"),
    );
  }
}
const tasks = ["rig.mjs", "package.mjs", "verify.mjs"];
if (isolated) tasks.push("interruptions.mjs", "lab/interruption-rates.mjs");
for (const step of tasks) {
  execFileSync(process.execPath, [step], { cwd: dir, stdio: "inherit" });
}
if (!isolated) {
  const rows = [
    "# 代码娘骨架版本",
    "",
    "旧工程保留最初的目录名和画面标注。表中仅链接本机已有的文件。",
    "",
    "| 骨架版本 | 原编号 | 用途 | 工程 | 动作预览 |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const [id, label] of Object.entries(labels).reverse()) {
    const link = (file, text) => {
      const path = `base-v${id}/${file}`;
      return existsSync(join(lab, path)) ? `[${text}](${path})` : "—";
    };
    const role = Number(id) === current ? "当前基准" : "历史实验";
    const project = link(id === "1" ? "musume.bone2d" : "musume-base.bone2d", "Bone 2D");
    rows.push(`| ${label} | V${id} | ${role} | ${project} | ${link("preview.html", "打开")} |`);
  }
  writeFileSync(join(lab, "versions.md"), rows.join("\n") + "\n");
}
console.log(labels[current], join(dir, "preview.html"));
