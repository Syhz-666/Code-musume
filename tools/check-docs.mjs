import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const read = (file) => readFileSync(file, "utf8");
export function checkDocs(files) {
  for (const file of files.filter((p) => p.endsWith(".md") && existsSync(p))) {
    const content = read(file);
    assert(
      content.trim() && !content.includes("\uFFFD") && !/^<{7} /m.test(content),
      `Invalid Markdown file: ${file}`,
    );
    const text = content.replace(/```[\s\S]*?```/g, "");
    for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:[a-z]+:|#|\/)/i.test(link)) continue;
      const target = resolve(dirname(file), decodeURIComponent(link.split("#")[0]));
      assert(existsSync(target), `Broken local link in ${file}: ${link}`);
    }
  }
}
export function checkRelease(tag) {
  const version = JSON.parse(read("apps/pet/src-tauri/tauri.conf.json")).version;
  assert.match(version, /^\d+\.\d+\.\d+(-[\w.-]+)?$/);
  assert.equal(tag ?? `v${version}`, `v${version}`);
  for (const [file, crate] of [
    ["apps/pet/src-tauri/Cargo.toml", "pet"],
    ["hooks/cli/Cargo.toml", "code-musume-hook"],
  ]) {
    assert.equal(read(file).match(/^version\s*=\s*"([^"]+)"/m)?.[1], version, file);
    const packages = read("Cargo.lock").replaceAll("\r", "").split("[[package]]");
    assert(
      packages.some((p) => p.includes(`name = "${crate}"\nversion = "${version}"`)),
      `Cargo.lock version: ${crate}`,
    );
  }
  const guide = read("docs/使用说明-2026-10-14.md");
  assert.equal(guide.split(/\r?\n/)[0], `# 代码娘 ${version} 使用说明`);
  const notes = read(`docs/releases/v${version}.md`);
  assert(
    notes.includes(`v${version}`) && /\p{Script=Han}/u.test(notes),
    "Missing versioned Chinese notes",
  );
}
