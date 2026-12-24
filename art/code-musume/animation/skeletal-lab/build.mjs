// Keep exported projects, embedded previews and frame caches outside the source tree.

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const version = 19;
const here = fileURLToPath(new URL(".", import.meta.url));
const lab = resolve(here, "../../../../artifacts/design/preprocessed/skeletal-lab");
const isolated = process.argv.includes("--verify");
const dir = join(lab, "base-v" + version + (isolated ? "-verify" : ""));
for (const name of ["checks", "videos", "review"]) mkdirSync(join(dir, name), { recursive: true });
cpSync(join(here, "build"), join(lab, "build"), { recursive: true });
cpSync(join(here, "base"), dir, { recursive: true });
if (!isolated) {
  // Keep the historical measurements untouched. Use the same probes on the
  // current player so that the two versions use identical camera and units.
  const archive = join(here, "audit-v14-loop");
  cpSync(archive, join(lab, "audit-v14-loop"), { recursive: true, force: false });
  const tests = join(lab, "audit-v" + version + "-loop");
  mkdirSync(tests, { recursive: true });
  for (const name of ["common.mjs", "dynamics.mjs", "runtime.mjs", "arbitrary.mjs", "render.cjs"]) {
    const script = readFileSync(join(archive, name), "utf8");
    writeFileSync(
      join(tests, name),
      script.replaceAll("../base-v14/", "../base-v" + version + "/"),
    );
  }
}
const tasks = ["rig.mjs", "package.mjs", "verify.mjs"];
if (isolated) tasks.push("interruptions.mjs", "lab/interruption-rates.mjs");
for (const step of tasks) {
  execFileSync(process.execPath, [step], { cwd: dir, stdio: "inherit" });
}
console.log(join(dir, "preview.html"));
