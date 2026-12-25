const { readFileSync } = require("node:fs");
module.exports = () => {
  const root = "../../../../../apps/pet/assets/homewear-original/";
  const form = JSON.parse(readFileSync(root + "musume.json", "utf8")).forms.find(
    (f) => f.id === "default",
  );
  const files = {};
  for (const [id, clip] of Object.entries(form.clips)) {
    if (id.startsWith("form-")) continue;
    const name = clip.image || form.image;
    files[name] ??= "data:image/png;base64," + readFileSync(root + name).toString("base64");
  }
  return { ...form, files };
};
