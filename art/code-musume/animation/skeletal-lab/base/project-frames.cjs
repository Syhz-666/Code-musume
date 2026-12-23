// Source-frame recipe for the comparison film only. Same segment boundaries,
// crops, duplicated poses and neutral dissolves as the original packing scripts.
// The numeric tests always read the installed sprite atlas itself.
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const names = [
  "idle-cutout-v2",
  "thinking-cutout-v3",
  "working-cutout-v4",
  "attention-v1/waiting",
  "notification-cutout-v2/refined",
  "done-cutout-v1/refined",
  "error-cutout-v1/refined",
  "sleeping-cutout-v1/refined",
];
const registration = [
  [105, 44, 8],
  [105, 45, 8],
  [103, 46, 7],
  [109, 42, 7],
  [120, 44, 8],
  [106, 42, 8],
  [108, 42, 8],
  [102, 46, 7],
];
const stages = Object.values(JSON.parse(fs.readFileSync("source/measurements.json")));
const take = (i, n) => [{ i, n, f: 1 }];
const neutral = take(0, 0);
const mix = (a, b, u) =>
  [...a.map((p) => ({ ...p, f: p.f * (1 - u) })), ...b.map((p) => ({ ...p, f: p.f * u }))].filter(
    (p) => p.f > 0.000001,
  );
const ease = (t) => t * t * (3 - t * 2);
const frames = (i, a, b) => Array.from({ length: b - a + 1 }, (_, j) => take(i, a + j));
function start(f, n) {
  for (let j = 0; j < n; j++) f[j] = mix(neutral, f[j], ease(j / (n - 1)));
  return f;
}
function loop(f, n) {
  for (let j = 0; j < n; j++)
    f[f.length - n + j] = mix(f[f.length - n + j], f[0], ease(j / (n - 1)));
  return f;
}
const sample = (f, n) =>
  Array.from({ length: n }, (_, i) => {
    const u = (i * (f.length - 1)) / (n - 1);
    return mix(f[Math.floor(u)], f[Math.ceil(u)], u % 1);
  });
const all = [loop(frames(0, 0, 242), 24)];
{
  const up = start(frames(1, 0, 59), 8),
    stay = loop(frames(1, 60, 179), 16),
    down = sample(frames(1, 180, 216), 30);
  all.push([...up, ...stay, ...start(down.reverse(), 8).reverse()]);
}
{
  const up = start(frames(2, 0, 35), 8),
    stay = loop(frames(2, 36, 123), 16);
  all.push([...up, ...stay, ...sample(up.slice().reverse(), 30)]);
}
{
  const up = start(frames(3, 0, 36), 6),
    stay = loop(frames(3, 36, 120), 12);
  all.push([...up, ...stay, ...sample(up.slice().reverse(), 24)]);
}
{
  const motion = frames(4, 4, 47).concat(frames(4, 79, 99));
  all.push([...start(motion.slice(0, 23), 3), ...start(motion.slice(22).reverse(), 3).reverse()]);
}
all.push([...start(frames(5, 21, 45), 4), ...start(frames(5, 45, 80).reverse(), 4).reverse()]);
{
  const up = start(frames(6, 4, 36), 5);
  all.push([...up, up.at(-1), ...up.slice().reverse()]);
}
{
  const up = start(frames(7, 0, 16), 5);
  all.push([...up, ...loop(frames(7, 16, 106), 12), ...up.slice().reverse()]);
}
const cache = new Set();
for (const [i, rows] of stages.entries()) {
  assert.equal(rows.length, all[i].length);
  rows.forEach((r, j) => {
    if (i === 6 && r.seg === "-exit") r.t += 2.5;
    for (const { i: id, n } of all[i][j]) assert(fs.existsSync(path(id, n)));
  });
}
function path(i, n) {
  return "../../frames/workbuddy-" + names[i] + "/frames/" + String(n).padStart(4, "0") + ".png";
}
module.exports = (i, t) => {
  const rows = stages[i];
  // The skeleton interpolates between keys. Use the closest source exposure
  // for the reference, so a 1/24 s blink is never shown one frame late.
  let j = 0;
  while (j + 1 < rows.length && rows[j + 1].t < t + 0.00001) j++;
  if (j + 1 < rows.length && rows[j + 1].t - rows[j].t < 0.1 && t - rows[j].t > rows[j + 1].t - t)
    j++;
  const current = all[i][j].map((q) => q.i + "/" + q.n);
  const list = all[i][j].map(({ i: id, n, f }, k) => {
    const tag = current[k],
      src = cache.has(tag) ? null : fs.readFileSync(path(id, n)).toString("base64");
    return { tag, src, registration: registration[id], f };
  });
  cache.clear();
  for (const tag of current) cache.add(tag);
  return list;
};
// Retain the source exposure recipe for the independent body-motion study.
Object.assign(module.exports, { stages, registration, all, path, names });
