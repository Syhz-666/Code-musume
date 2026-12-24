// Run explicitly from the exported lab. A normal rig rebuild must never replace shipped assets.
const assert = require("node:assert/strict");
const { readFileSync, writeFileSync } = require("node:fs");
const { gzipSync } = require("node:zlib");
const { current, labels } = require("../versions.json");

module.exports = async (page) => {
  const dir = "../../../../../apps/pet/assets/builtin/";
  const { forms } = JSON.parse(readFileSync(`${dir}musume.json`));
  const form = forms.find((f) => f.id === "base-rig");
  const { cellWidth: w, cellHeight: h, columns, clips } = form;
  const bytes = readFileSync("checks/character.json");
  const { catalog, rigVersion } = JSON.parse(bytes);
  assert.equal(rigVersion, labels[current]);
  assert.equal(catalog.length, 8);
  for (const [i, { id }] of catalog.entries()) {
    assert.equal(clips[id].row * columns + clips[id].column, i);
    assert.equal(clips[id].frames, 1);
  }
  const sheet = await page.evaluate(
    ({ w, h, columns, rigVersion }) => {
      if (rig.data.rigVersion !== rigVersion) throw Error("Stale rig preview");
      const canvas = document.createElement("canvas");
      canvas.width = w * columns;
      canvas.height = h * Math.ceil(rig.data.catalog.length / columns);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      for (const [i, spec] of rig.data.catalog.entries()) {
        const pose = rig.sample(spec, spec.poster);
        const width = (pose.width * h) / pose.height;
        ctx.drawImage(
          pose,
          (i % columns) * w + (w - width) / 2,
          Math.floor(i / columns) * h,
          width,
          h,
        );
      }
      return canvas.toDataURL("image/png").split(",")[1];
    },
    { w, h, columns, rigVersion },
  );
  const compressed = gzipSync(bytes, { level: 9 });
  writeFileSync(`${dir}base.rig`, compressed);
  writeFileSync(dir + form.image, Buffer.from(sheet, "base64"));
  console.log(rigVersion, "8 stills and", compressed.length, "compressed rig bytes");
};
