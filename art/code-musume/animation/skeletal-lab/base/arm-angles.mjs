// Atlas registration. Each row corresponds to the same cross section in the
// four paintings. First point = edge against the ribcage at rest, second =
// outside of the arm. Both arms share the source and retain their own inking.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
export const views = [
  {
    name: "rest",
    flex: 9,
    pins: [
      [325, 267, 36, 320, 36],
      [380, 231, 97, 356, 97],
      [440, 252, 164, 354, 164],
      [500, 254, 214, 354, 214],
      [552, 262, 260, 353, 260],
      [590, 267, 285, 356, 285],
      [615, 271, 310, 362, 310],
      [648, 272, 339, 367, 339],
      [700, 276, 386, 368, 386],
      [760, 287, 441, 362, 441],
      [830, 295, 500, 362, 500],
    ],
  },
  {
    name: "bend",
    flex: 45,
    pins: [
      [325, 820, 48, 865, 48],
      [380, 779, 114, 907, 114],
      [440, 798, 179, 902, 179],
      [500, 797, 222, 896, 222],
      [552, 798, 257, 889, 257],
      [590, 799, 294, 884, 279],
      [615, 808, 335, 884, 298],
      [648, 832, 374, 923, 339],
      [700, 876, 419, 959, 392],
      [760, 926, 464, 998, 444],
      [830, 969, 501, 1032, 480],
    ],
  },
  {
    name: "unfold",
    flex: 81,
    pins: [
      [325, 157, 740, 200, 740],
      [380, 114, 810, 242, 801],
      [440, 136, 880, 242, 863],
      [500, 145, 939, 249, 918],
      [552, 164, 1000, 253, 959],
      [590, 186, 1054, 254, 982],
      [615, 204, 1080, 258, 993],
      [648, 260, 1090, 289, 989],
      [700, 323, 1077, 332, 992],
      [760, 377, 1060, 376, 992],
      [830, 429, 1047, 409, 984],
    ],
  },
  {
    name: "wave",
    flex: 115,
    pins: [
      [325, 773, 768, 820, 764],
      [380, 735, 845, 860, 807],
      [440, 773, 913, 876, 867],
      [500, 803, 980, 894, 907],
      [552, 840, 1042, 910, 950],
      [590, 879, 1092, 919, 975],
      [615, 920, 1116, 925, 969],
      [648, 968, 1078, 943, 947],
      [700, 1000, 1031, 967, 911],
      [760, 1021, 975, 982, 885],
      [830, 1059, 877, 992, 856],
    ],
  },
];
const sat = (v) => Math.min(1, Math.max(v, 0));
const smooth = (v) => sat(v) ** 2 * (3 - 2 * sat(v));
const mix = (a, b, t) => a + (b - a) * t;
// Native slot opacity uses source-over. At any interior pixel only the two
// adjacent views contribute, with the shared silhouette underneath.
export function opacity(i, flex) {
  if (!i) return 1;
  return smooth((flex - views[i - 1].flex) / (views[i].flex - views[i - 1].flex));
}
export function registerViews({ images, project, slice, sides }) {
  const src = "art/arm-views.png",
    png = readFileSync(src),
    W = png.readUInt32BE(16),
    H = png.readUInt32BE(20);
  const decode = (input) =>
    execFileSync("ffmpeg", ["-v", "error", "-i", "-", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], {
      input,
      maxBuffer: 24e6,
    });
  const pixels = decode(png),
    body = decode(Buffer.from(images.body.split(",")[1], "base64"));
  const { width: w, height: h } = project.images.find((i) => i.name === "body");
  const maps = views.map(() => Buffer.alloc(4 * w * h));
  const uvRows = views.map(({ pins }) =>
    Array.from({ length: 832 }, (_, y) => {
      const j = pins.findIndex(([r]) => r > y);
      if (j < 1) return undefined;
      const p = pins[j - 1],
        q = pins[j];
      return p.slice(1).map((v, c) => mix(v, q[c + 1], (y - p[0]) / (q[0] - p[0])));
    }),
  );
  for (const [k, s] of sides)
    for (let y = 338; y < 822; y++) {
      const [a, b] = s < 0 ? [95, 336] : [550, 792];
      const ends = smooth((y - 338) / 70) * smooth((822 - y) / 67);
      for (let x = a; x < b; x++) {
        const j = (y * w + x) * 4;
        if (body[j + 3] < 245) continue;
        const { u } = slice(k, s, x + 0.5, y + 0.5);
        if (u <= 0.045 || u >= 0.993) continue;
        const flexZone = smooth((y - 561) / 36) * smooth((680 - y) / 45);
        const edge =
          smooth((u - 0.045) / 0.14) *
          smooth((1 - u - mix(0.045, 0.01, flexZone)) / mix(0.14, 0.055, flexZone));
        for (const [i, tex] of maps.entries()) {
          const [x0, y0, x1, y1] = uvRows[i][y];
          const fu = 0.028 + 0.944 * u;
          const px = mix(x0, x1, fu) - 0.5,
            py = mix(y0, y1, fu) - 0.5;
          const X = Math.floor(px),
            Y = Math.floor(py),
            t = px - X,
            r = py - Y;
          assert(X >= 0 && X < W - 1 && Y >= 0 && Y < H - 1);
          const p = (Y * W + X) * 4;
          for (let c = 0; c < 4; c++) {
            const at = p + c;
            const v = mix(
              mix(pixels[at], pixels[at + 4], t),
              mix(pixels[at + 4 * W], pixels[at + 4 * W + 4], t),
              r,
            );
            tex[j + c] = Math.round(
              c === 3 ? v * edge * ends * (i === 3 ? 1 - 0.24 * flexZone : 1) : v,
            );
          }
        }
      }
    }
  for (const [i, tex] of maps.entries()) {
    const name = "arm-" + views[i].name;
    const bytes = execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        w + "x" + h,
        "-i",
        "-",
        "-f",
        "image2pipe",
        "-c:v",
        "png",
        "-",
      ],
      { input: tex, maxBuffer: 24e6 },
    );
    images[name] = "data:image/png;base64," + bytes.toString("base64");
    project.images.push({ name, id: "tex_" + name, width: w, height: h });
  }
}
export function linkArmViews({ skin, doc, zones, newSlot, sides }) {
  for (const [k] of sides)
    for (const group of ["upper", "fore"]) {
      const slot = group + k,
        master = skin.attachments[slot][slot],
        index = doc.slots.findIndex((p) => p.id === slot);
      const links = views.map(({ name }, i) => {
        const id = slot + "-" + name;
        skin.attachments[id] = {
          [id]: {
            ...master,
            name: id,
            path: "arm-" + name,
            link: { source: slot, slot, skin: "base", deform: true },
          },
        };
        zones[group].push(id);
        const linked = newSlot({ name: id, id, bone: doc.slots[index].bone, attachment: id });
        linked.color = [1, 1, 1, i === 0 ? 1 : 0];
        return linked;
      });
      doc.slots.splice(index + 1, 0, ...links);
    }
}
export function animateViews(a, frames, k, s, neutral) {
  for (const group of ["upper", "fore"])
    for (let i = 1; i < views.length; i++) {
      const id = group + k + "-" + views[i].name;
      a.slots[id] = {
        rgba: frames.map(({ time, turn, curve }) => ({
          time,
          value: [1, 1, 1, opacity(i, neutral + turn * s)],
          curve: curve?.flatMap ? Array(4).fill(curve).flat() : undefined,
        })),
      };
    }
}
