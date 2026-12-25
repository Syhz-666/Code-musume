import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const base = "../../../../../apps/pet/assets/builtin/";
const archive = "../../../../../apps/pet/assets/homewear-original/";
const { forms } = JSON.parse(readFileSync(base + "musume.json"));
const original = JSON.parse(readFileSync(archive + "musume.json")).forms[0];
const states = [
  "idle",
  "thinking",
  "working",
  "waiting-permission",
  "notification",
  "done",
  "error",
  "sleeping",
];
const ff = (args, input) =>
  execFileSync("ffmpeg", ["-v", "error", ...args], { input, maxBuffer: 80e6 });
const save = (file, w, h, data) =>
  ff(["-f", "rawvideo", "-s", w + "x" + h, "-pix_fmt", "rgba", "-i", "-", "-y", file], data);
const w = 192,
  h = 208,
  n = 6;
const record = {};
for (const item of forms) {
  const form = item.id === "default" ? original : item;
  const dir = item.id === "default" ? archive : base;
  // Rig posters are derived output, not a reference animation.
  if (form.id === "base-rig") continue;
  const cache = new Map();
  const get = (name, t) => {
    const c = form.clips[name],
      path = c.image || form.image;
    const i = c.row * form.columns + c.column + Math.round((c.frames - 1) * t);
    if (!cache.has(path))
      cache.set(path, ff(["-i", dir + path, "-f", "rawvideo", "-pix_fmt", "rgba", "-"]));
    const pixels = cache.get(path),
      f = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      const idx = ((Math.floor(i / 16) * h + y) * 16 + (i % 16)) * w * 4;
      pixels.copy(f, y * w * 4, idx, idx + w * 4);
    }
    return f;
  };
  const a = {};
  record[form.id] = a;
  const sheet = Buffer.alloc(w * h * 4 * n * 8),
    ref = Buffer.alloc(w * h * 4 * 8);
  states.forEach((name, r) => {
    const phase = ["-enter", "", "-exit"].map((ext) =>
      form.clips[name + ext] ? name + ext : null,
    );
    a[name] = phase.map(
      (id) =>
        id && {
          name: id,
          image: form.clips[id].image || form.image,
          frames: form.clips[id].frames,
          fps: form.clips[id].fps,
        },
    );
    const samples =
      phase[0] && phase[2]
        ? [
            [0, 0.61],
            [1, 0],
            [1, 0.34],
            [1, 0.62],
            [1, 0.92],
            [2, 0.51],
          ]
        : phase[0]
          ? [
              [0, 0.46],
              [0, 0.91],
              [1, 0.1],
              [1, 0.39],
              [1, 0.61],
              [1, 0.86],
            ]
          : [0, 0.23, 0.4, 0.56, 0.72, 0.9].map((t) => [1, t]);
    for (const [j, [q, t]] of samples.entries()) {
      const f = get(phase[q], t);
      for (let y = 0; y < h; y++)
        f.copy(sheet, ((r * h + y) * n + j) * w * 4, y * w * 4, (y + 1) * w * 4);
      if (j === (r === 4 ? 1 : r === 5 ? 3 : 2)) f.copy(ref, r * h * w * 4);
    }
  });
  save("checks/" + form.id + "-source.png", w * n, 8 * h, sheet);
  save("checks/" + form.id + "-reference.png", w, 8 * h, ref);
}
writeFileSync("references.json", JSON.stringify(record, null, 2));
