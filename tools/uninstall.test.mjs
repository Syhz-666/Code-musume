import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("uninstaller checks ownership and keeps unrelated files in an isolated profile", {
  skip: process.platform !== "win32",
}, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "code-musume-uninstall-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = readFileSync("apps/pet/src-tauri/windows/uninstall.ps1", "utf8");
  const encode = (value) => Buffer.from(value, "utf16le").toString("base64");
  assert(encode(`${source}\nStart-CodeMusumeRemoval\n`).length < 32000);
  // Only load the functions. No production entry point, registry or live credentials.
  const command = encode(`${source}\n& $env:MUSUME_FIXTURE_SCRIPT`);
  const result = spawnSync(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-OutputFormat",
      "Text",
      "-WindowStyle",
      "Hidden",
      "-EncodedCommand",
      command,
    ],
    {
      windowsHide: true,
      encoding: "utf8",
      timeout: 30000,
      env: {
        ...process.env,
        MUSUME_FIXTURE: dir,
        MUSUME_FIXTURE_SCRIPT: join(process.cwd(), "tools/test-uninstall.ps1"),
      },
    },
  );
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS isolated removal/);
});
