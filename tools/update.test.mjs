import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = join(import.meta.dirname, "..");
const config = join(root, "apps/pet/src-tauri");
const read = (file) => readFileSync(file, "utf8").replaceAll("\r", "");

// Passive CI cannot click through the interactive NSIS maintenance page.
// Guard the two page callbacks as well as the real installer's /P behaviour.
test("the upgrade wizard skips both removal and directory selection for registered upgrades", () => {
  const nsis = JSON.parse(read(join(config, "tauri.release.conf.json"))).bundle.windows.nsis;
  assert.equal(nsis.installMode, "currentUser");
  const template = read(join(config, nsis.template));
  const init = template.split("Function .onInit\n")[1].split("FunctionEnd")[0];
  assert.match(init, /SemverCompare "\$\{VERSION\}" \$R0\s+Pop \$R0\s+\$\{If\} \$R0 = 1/);
  assert.match(init, /StrCpy \$MusumeUpgrade 1\s+StrCpy \$UpdateMode 1/);
  assert.match(init, /\$\{AndIf\} \$MusumeUpgrade <> 1\s+SetErrorLevel 2\s+Abort/);
  assert.match(template, /Page custom PageReinstall PageLeaveReinstall/);
  assert.match(
    template,
    /MUI_PAGE_CUSTOMFUNCTION_PRE SkipDirectoryOnUpgrade\s+!insertmacro MUI_PAGE_DIRECTORY/,
  );
  for (const page of ["PageReinstall", "SkipDirectoryOnUpgrade"]) {
    const body = template.split(`Function ${page}\n`)[1];
    assert.match(body, /^\s*\$\{IfThen\} \$MusumeUpgrade = 1 \$\{\|\} Abort/);
  }
});

test("one installer and one array entry are sufficient, stale or modified packages are rejected", (t) => {
  const base = join(root, ".test-artifacts");
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "update-manifest-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { version } = JSON.parse(read(join(config, "tauri.conf.json")));
  const file = `code-musume_${version}_x64-setup.exe`;
  const setup = join(dir, file);
  const entry = { file, sha256: createHash("sha256").update("fixture").digest("hex") };
  writeFileSync(setup, "fixture");
  function verify(manifest) {
    writeFileSync(join(dir, "checksums.json"), `\uFEFF${JSON.stringify(manifest)}`);
    const result = spawnSync(process.execPath, ["tools/check-packages.mjs", setup], {
      cwd: root,
      windowsHide: true,
    });
    if (result.error) throw result.error;
    return result.status;
  }
  assert.equal(verify([entry]), 0);
  assert.equal(verify(entry), 1);
  assert.equal(verify([entry, { ...entry, file: "obsolete.zip" }]), 1);
  writeFileSync(setup, "changed");
  assert.equal(verify([entry]), 1);
});
