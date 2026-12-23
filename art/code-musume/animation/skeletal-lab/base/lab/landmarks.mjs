// Sample the solved output. The analytic gesture/IK code is not used here.

import { readFileSync, writeFileSync } from "node:fs";
import { createCharacter } from "../../build/helpers.mjs";

const v = Number(process.argv[2] || 15),
  rate = 120;
const data = JSON.parse(
  readFileSync(v === 15 ? "checks/character.json" : "../base-v" + v + "/checks/character.json"),
);
const a = createCharacter(data),
  out = [];
const rad = Math.PI / 180;
const polar = (b, d) => [
  166 + b.x + Math.cos(b.rotation * rad) * d,
  729 - b.y - Math.sin(b.rotation * rad) * d,
];
const at = (b) => polar(a.bone(b), 0),
  tip = (b) => polar(a.bone(b), a.bone(b).length);
for (const spec of data.catalog) {
  const arr = [];
  a.play(spec.id, { mix: 0, loop: false });
  a.update(0);
  for (let n = 0; n < Math.ceil(spec.total * rate); n++) {
    if (n) a.update(1 / rate);
    const h = a.bone("expression"),
      th = h.rotation * rad,
      C = Math.cos(th),
      S = Math.sin(th);
    const head = ([x, y]) => [
      166 + C * (x - 166 - h.x) + S * (729 - y - h.y),
      213 + S * (x - 166 - h.x) - C * (729 - y - h.y),
    ];
    const joint = (k) => {
      const digits = ["little", "ring", "middle", "index", "thumb"];
      const tips = digits.map((l) => tip(l + "3" + k));
      return {
        shoulder: at("arm" + k),
        elbow: at("forearm" + k),
        wrist: at("wrist" + k),
        palm: at("palm" + k),
        angle: a.bone("palm" + k).rotation,
        tips,
        local: tips.map(head),
        hair: tip("hairTip" + k),
        knee: at("shin" + k),
        ankle: at("ankle" + k),
      };
    };
    arr.push({
      t: n / rate,
      head: [166 + h.x, 729 - h.y, -h.rotation],
      neck: at("neck"),
      hip: at("hips"),
      r: joint(".r"),
      l: joint(".l"),
    });
  }
  out.push(arr);
}
writeFileSync(
  "lab/joints-" + v + ".json",
  JSON.stringify(out, (k, v) => (typeof v === "number" ? +v.toFixed(5) : v)),
);
console.log(
  v,
  "body poses",
  out.map((a) => a.length),
);
