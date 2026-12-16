import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const setup = process.argv[2];
const dir = dirname(setup);
const version = JSON.parse(readFileSync("apps/pet/src-tauri/tauri.conf.json", "utf8")).version;
const files = [`code-musume_${version}_x64-setup.exe`, `code-musume-${version}-windows-x64.zip`];
assert.equal(basename(setup), files[0]);
const manifest = JSON.parse(
  readFileSync(join(dir, "checksums.json"), "utf8").replace(/^\uFEFF/, ""),
);
assert.deepEqual(manifest.map((item) => item.file).sort(), [...files].sort());
for (const entry of manifest) {
  const hash = createHash("sha256");
  for await (const block of createReadStream(join(dir, entry.file))) hash.update(block);
  assert.equal(hash.digest("hex"), entry.sha256, entry.file);
  console.log("SHA-256 OK", entry.file);
}
