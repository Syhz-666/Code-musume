import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";

const windows = { skip: process.platform !== "win32" };
const repo = realpathSync.native(join(import.meta.dirname, ".."));
const artifacts = join(repo, ".test-artifacts");
const prefix = "code-musume-uninstall-";

function workspace(t, name = prefix) {
  mkdirSync(artifacts, { recursive: true });
  assert.equal(realpathSync.native(artifacts), artifacts, "redirected test artifacts folder");
  const dir = mkdtempSync(join(artifacts, name));
  t.after(() => {
    assert.equal(dirname(dir), artifacts);
    assert.equal(realpathSync.native(dir), dir, "refusing to clean a redirected fixture");
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function runFixture(dir, env = {}) {
  const script = (name) =>
    readFileSync(join(repo, `apps/pet/src-tauri/windows/${name}.ps1`), "utf8");
  const source = script("package") + script("uninstall") + script("update");
  const encode = (value) => Buffer.from(value, "utf16le").toString("base64");
  assert(encode(`${source}\nStart-CodeMusumeRemoval\n`).length < 32000);
  // Only load the functions. No production entry point, registry or live credentials.
  const command = encode(`${source}
try { & $env:MUSUME_FIXTURE_SCRIPT }
catch {
  [Console]::Error.WriteLine("[uninstall-test] line=$($_.InvocationInfo.ScriptLineNumber) $($_.Exception.Message)")
  exit 1
}`);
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
        ...env,
        MUSUME_FIXTURE: dir,
        MUSUME_FIXTURE_SCRIPT: join(repo, "tools/test-uninstall.ps1"),
      },
    },
  );
  if (result.error) throw result.error;
  return result;
}

test("uninstall preserves unrelated files even with different TEMP and TMP", windows, (t) => {
  const result = runFixture(workspace(t), {
    TEMP: workspace(t, "node-temp-"),
    TMP: workspace(t, "powershell-temp-"),
  });
  assert.equal(result.status, 0, [result.stdout, result.stderr].join("\n"));
  assert.match(result.stdout, /fixture=ready/);
  t.diagnostic(result.stdout.trim());
  assert.match(result.stdout, /PASS isolated removal/);
});

test("uninstall fixture rejects unsafe directories before writing anything", windows, (t) => {
  const occupied = workspace(t);
  const sentinel = join(occupied, "keep.txt");
  writeFileSync(sentinel, "untouched");
  const other = workspace(t, "unrelated-");
  const nested = mkdtempSync(join(other, prefix));
  for (const [dir, reason] of [
    [nested, "wrong-parent"],
    [other, "invalid-name"],
    [occupied, "not-empty entries=1"],
  ]) {
    const before = readdirSync(dir);
    const result = runFixture(dir);
    assert.equal(result.status, 1, result.stdout);
    assert(result.stderr.includes(`fixture=${reason}`), result.stderr);
    assert.deepEqual(readdirSync(dir), before);
  }
  assert.equal(readFileSync(sentinel, "utf8"), "untouched");
});
