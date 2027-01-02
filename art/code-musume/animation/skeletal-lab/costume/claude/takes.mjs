// Author the beats on the original film clock. Bone 2D evaluates the
// continuous curves at the preview rate, including when stepping backwards.
import { motion } from "../../base/curves.mjs";
import { mix, smooth } from "../../codex/garment.mjs";
import { arm, fingers, gesture, spine } from "../performance.mjs";
import { routes } from "./routes.mjs";

const seconds = (rows) => rows.map(([f, ...p]) => [f / 24, ...p]);
const at = (take, id, prop, keys) => motion(take, id, prop, seconds(keys));
const sides = [".r", ".l"];
// Each row is frame, hips (x, y), lean, throat, head, neck length,
// lag at the hair root, lag at the tips, outward movement of both locks.
const body = {
  blossom: [
    [6, 0.1, 0.6, 0.1, 0, 0.1, 0, 0.1, 0.1, 0.1],
    [13, -0.6, -2.6, -0.52, -0.23, -0.65, -0.017, -0.9, -1.6, -0.45],
    [22, 0.55, 0.68, -1.55, -0.6, -0.84, 0.016, -1.27, -1.68, 0.4],
    [32, 0.7, -0.32, -1.24, -0.25, -0.58, 0.009, 0.06, 0.49, 0.08],
    [42, 0.68, -1, -1.06, -0.18, -0.15, -0.005, 0.32, 0.12, 0.37],
    [50, -0.47, -2.3, -0.66, 0.23, 0.75, -0.019, 0.57, 0.94, 1.54],
    [57, -1.48, 1.28, 0.5, 0.15, 0.68, 0.009, 1.72, 2.75, 4.24],
    [65, -1.25, 0.84, 0.23, -0.05, 0.24, 0.017, 0.03, -0.31, 7.46],
    [70, -0.37, 0.32, -0.21, -0.53, -0.54, 0.008, -0.73, -1.33, 8.41],
    [76, 0.48, -1.79, -0.42, -0.28, -0.4, -0.01, -0.92, -0.8, 6.76],
    [84, 0.28, -0.83, 0, 0.05, 0.11, 0.002, 0.47, 0.86, 1.05],
    [89, 0, 0.53, 0.09, 0.09, 0.19, 0.005, 0.28, 0.42, -0.49],
    [95, 0, 0.1, 0.02, 0, 0.01, 0, -0.1, -0.2, 0.13],
  ],
  unwind: [
    [5, 0, -0.3, 0, 0, 0, 0, 0, 0, 0],
    [11, 0.22, -0.8, 0.36, 0.27, 0.45, -0.002, 0.4, 0.5, -0.3],
    [18, -1.2, -1.37, 1.09, 0.78, 1.61, -0.019, 1.57, 2.35, -0.2],
    [25, -2.32, -3.56, 1.54, 1.51, 4.3, -0.075, 3.18, 4.08, 0.3],
    [31, -2.72, -3.67, 1.56, 1.94, 4.94, -0.074, 3.83, 4.75, 0.05],
    [39, -2.54, -2.25, 1.57, 1.82, 4.69, -0.054, 2.68, 2.16, 1.54],
    [48, -2.6, 0.4, 1.83, 2.24, 5.24, 0.008, 2.24, 2.94, 3.91],
    [57, -2.74, -0.95, 2.19, 2.56, 5.55, 0.019, 2.85, 4.14, 3.08],
    [65, -2.52, -1.8, 1.89, 2.19, 5.81, 0.012, 2.17, 2.65, 0.43],
    [72, -2.41, -1.03, 1.6, 2.22, 5.43, 0.011, 2, 2.59, -0.07],
    [78, -1.85, 0.07, 1.38, 1.68, 4.43, 0.002, 1.46, 1.64, 0.63],
    [84, -0.23, -1.37, 0.22, 0.37, 1.51, -0.007, -1.37, -2.6, 0.18],
    [89, 0.21, -0.54, -0.1, -0.17, -0.35, 0, -1.76, -2.3, -0.37],
    [95, 0, 0.3, 0, 0, 0, 0, 0.19, 0.45, 0.09],
  ],
  unfold: [
    [6, 0, 0.18, 0, 0, 0, 0, 0, 0, 0.1],
    [11, 0.14, -1.86, 0, 0.36, 0.39, -0.016, 0.03, 0, 0.59],
    [16, 0, 0.84, -0.1, -0.2, -0.33, 0.018, -0.3, -0.49, 1.68],
    [20, -0.21, 0.2, 0.42, 0.21, 0.31, 0.012, 0.16, 0.27, 0.9],
    [26, -2.45, -2.17, 2.65, 2.35, 4.68, -0.016, 4.83, 6.3, 0.45],
    [30, -3.51, -2.53, 3.11, 2.81, 4.86, -0.027, 6.44, 7.87, 0.83],
    [34, -3.3, -1.69, 2.88, 2.55, 4.58, -0.019, 4.66, 4.14, 0.65],
    [40, -1.11, -1.72, 0.49, 0.44, 0.92, -0.006, -1.48, -2.36, 0.26],
    [44, 0, -2.37, -0.11, -0.36, -0.64, -0.024, -2.5, -3.75, 0.62],
    [49, 0.1, 2.03, -0.23, -0.18, -0.09, 0.022, 0.38, 0.34, 4.35],
    [56, 0, 0.83, 0.03, 0.2, 0.19, 0.01, 0.28, 0.48, 6.74],
    [63, 0, -0.82, 0.13, 0.21, 0.31, 0.006, -0.27, -0.55, 4.35],
    [74, 0, 0.62, 0.04, 0.03, 0.01, 0.016, 0.19, 0.3, 3.92],
    [80, 0, -0.53, 0, 0, -0.12, 0.002, 0, -0.27, 3.62],
    [87, 0, -2.52, -0.11, -0.05, -0.23, -0.02, -0.14, -0.1, 2.08],
    [92, 0, 0.21, 0.03, 0, 0.03, 0.003, -0.05, -0.05, -0.65],
    [97, 0, 0.39, 0.03, 0.03, 0.06, 0.004, 0.07, 0.14, 0.14],
    [103, 0, -0.08, 0, 0, 0, 0, 0, 0.03, 0],
  ],
  cascade: [
    [8, 0.1, -0.31, 0.06, 0.05, 0.09, 0, 0.09, 0.1, 0.02],
    [14, -0.85, -2.15, 1.14, 0.91, 1.37, -0.013, 1.34, 2.14, 0.3],
    [20, -2.06, -1.14, 1.62, 1.03, 1.87, -0.004, 1.7, 2.67, 0.68],
    [27, -2.14, 0.76, 1.53, 0.91, 1.41, 0.013, 0.85, 0.67, 1.2],
    [33, -1.74, 0.1, 1.55, 0.52, 0.78, 0.01, 0.31, 0.68, 1.72],
    [41, -1.92, -1.24, 1.2, 0.18, 0.33, -0.007, 0.51, 0.67, 2.64],
    [51, -1.63, 0.69, 1.06, 0.15, 0.3, 0.011, 0.65, 1.32, 2.54],
    [59, -1.7, 0.24, 1.21, 0.11, 0.38, 0.006, 0.89, 0.81, 1.98],
    [65, -1.58, -0.43, 1.18, 0.11, 0.29, -0.002, 0.43, 0.3, 1.46],
    [72, -0.95, -1.64, 0.66, -0.08, -0.13, -0.018, -0.68, -1.04, 1.33],
    [80, 0.38, -0.69, -0.29, -0.36, -0.2, -0.004, -1.14, -1.55, 0.1],
    [87, 0.13, 0.7, -0.04, 0.12, 0.15, 0.01, 0.34, 0.61, -0.46],
    [94, 0, -0.32, 0.04, 0.07, 0.19, -0.002, 0.05, 0.14, 0.16],
    [101, 0, 0.01, 0, 0, 0, 0, -0.04, -0.09, 0],
  ],
};
// Clavicle, upper arm, forearm and palm are in the chest frame. Last
// columns are the projected lengths while a hand travels towards the viewer.
// The depth bones restore the width of the wrist before the fingers bend.
const lead = {
  blossom: [
    [7, 0, 22, 30, 22],
    [9, 0.5, 20, 21, 16, 0.98, 0.94],
    [11, 0.9, 16, -11, -5, 0.94, 0.79],
    [14, 1.6, 13, -58, -50, 0.87, 0.87],
    [17, 2, 12, -93, -87, 0.84, 0.96],
    [21, 1.8, 11, -115, -106, 0.834],
    [25, 1.32, 10, -121, -110, 0.83],
    [33, 1.26, 10.8, -119.8, -110, 0.848],
    [42, 1.1, 11, -120, -109, 0.841],
    [46, 1.48, 13, -118, -110, 0.83],
    [49, 2, 16, -122, -116, 0.826, 0.964],
    [51, 2.17, 17, -134, -127, 0.821, 0.95],
    [53, 2.48, 20, -153, -147, 0.832, 0.914],
    [55, 2.9, 23, -173, -169, 0.857, 0.882],
    [57.5, 3.32, 25, -191, -187, 0.874, 0.936],
    [60, 3.07, 26, -196, -187, 0.899, 0.961],
    [63, 2.96, 26, -195, -183, 0.913, 0.962],
    [65.5, 2.7, 29, -195, -184, 0.911, 0.946],
    [68.4, 2.85, 37, -216, -208, 0.904, 0.945],
    [72.1, 2.65, 47.4, 95, 99, 0.918, 0.96],
    [75.7, 1.72, 40.1, 67, 75, 0.942],
    [79, 0.72, 32.8, 50, 57, 0.937],
    [84, -0.1, 21.2, 31.5, 24],
    [88, -0.24, 19, 26, 18],
    [93, 0.12, 22, 31, 22.5],
    [97, 0, 21.54, 30.24, 22.16],
  ],
  unwind: [
    [5, 0, 21.53, 30.24, 22.16],
    [7, 0.1, 19.7, 23, 18, 0.98, 0.93],
    [10, 0.94, 14, -24, -17, 0.92, 0.86],
    [13, 1.84, 12.3, -83, -72, 0.875, 0.95],
    [16, 1.93, 11, -109, -102, 0.84],
    [19, 1.3, 9, -122.7, -110, 0.819],
    [24, 1.24, 8.6, -124.3, -112, 0.829],
    [31, 1.12, 9.3, -123.2, -111.5, 0.834],
    [40, 1.29, 8.87, -123.8, -112, 0.831],
    [48, 1.14, 9.35, -123.3, -111, 0.84],
    [56, 1.08, 9.8, -122.2, -110.54, 0.85],
    [65, 1.26, 9.45, -123.4, -111, 0.846],
    [73, 1.14, 9.68, -122.76, -110.6, 0.85],
    [77, 1.32, 10.4, -120.6, -109, 0.85],
    [80, 1.83, 11.78, -100, -95, 0.871],
    [83, 1.72, 14, -63, -65, 0.891, 0.94],
    [85, 1, 17, -20, -26, 0.945, 0.88],
    [87, 0.35, 21.62, 17, 6, 0.984, 0.97],
    [90, -0.11, 23.55, 34, 25.3],
    [94, 0, 21.1, 29.5, 22],
    [97, 0, 21.54, 30.24, 22.16],
  ],
  unfold: [
    [6, 0, 21.53, 30.24, 22.16],
    [9, 0.19, 26, 37, 37, 0.981],
    [11, 0.87, 28.6, 17, 24, 0.91, 0.71],
    [13, 1.15, 26, -34, -21, 0.844, 0.57],
    [15, 1.3, 22, -79, -66, 0.81, 0.72],
    [17.5, 1.1, 21, -104, -94, 0.814, 0.806],
    [21, 0.74, 19.2, -105.5, -96, 0.818, 0.79],
    [28, 0.61, 17.6, -106.8, -97, 0.8, 0.766],
    [35, 0.83, 18.2, -107, -96, 0.802, 0.776],
    [41, 1, 19.5, -106.3, -96, 0.808, 0.797],
    [42.3, 1.6, 22.6, -105, -99, 0.81, 0.769],
    [43.3, 2.4, 27, -113, -106, 0.833, 0.62],
    [44.55, 2.95, 30.62, -141, -133, 0.858, 0.456],
    [45.45, 3.31, 33.27, -178, -169, 0.859, 0.402],
    [46.2, 3.6, 39, -216, -218, 0.86, 0.444],
    [47.4, 3.56, 40.5, -249, -250, 0.888, 0.61],
    // The palms open towards the viewer. Keep a soft elbow below
    // each cape point and retain a little forearm foreshortening.
    [49.1, 3.73, 42.4, 98.5, 98, 0.914, 0.754],
    [53, 3.28, 42, 90.4, 93.1, 0.95, 0.79],
    [56, 2.97, 41, 89.8, 96.4, 0.959, 0.816],
    [64, 2.73, 40.2, 88.4, 94.6, 0.968, 0.83],
    [71, 2.8, 40.6, 88.9, 95.1, 0.964, 0.834],
    [77, 2.7, 39.9, 87.7, 92.2, 0.965, 0.832],
    [81, 2.2, 36, 78, 81, 0.969, 0.875],
    [85, 1.11, 31, 61, 59, 0.986, 0.944],
    [89, 0.11, 23.3, 33.6, 26],
    [92, -0.32, 17.8, 24.2, 17.2],
    [96, 0.03, 21.8, 31, 22],
    [100, 0, 21.53, 30.24, 22.16],
  ],
  cascade: [
    [9, 0, 21.53, 30.24, 22.16],
    [12, 0.6, 23.4, 33.6, 33, 0.986],
    [16, 1.62, 42.8, 61, 67, 0.963, 0.97],
    [20, 3.64, 67.65, 93.6, 98, 0.931, 0.968],
    [24, 5.64, 78.51, 112.5, 116.3, 0.917, 0.964],
    [27, 6.14, 81.8, 116.8, 127.4, 0.914, 0.96],
    [32, 5.81, 79.93, 114.58, 122.4, 0.915, 0.965],
    [40, 5.9, 79.84, 114.08, 122.1, 0.91, 0.97],
    [47, 5.97, 80.3, 115.2, 123.7, 0.914, 0.975],
    [55, 5.72, 79.74, 113.95, 122.64, 0.912, 0.965],
    [61, 5.85, 79.91, 114.56, 123.15, 0.91, 0.96],
    [65, 5.61, 78.88, 112.54, 121.6, 0.911, 0.967],
    [69, 4.56, 68.3, 99.4, 104.7, 0.93, 0.98],
    [73, 3.28, 49.84, 76.8, 81.43, 0.952],
    [77, 1.29, 33.84, 52.41, 59.31, 0.959],
    [81, 0.31, 23.2, 33.21, 28.16, 0.983],
    [85, -0.14, 19.88, 26.7, 18.11],
    [90, 0.14, 22.36, 31.42, 23.52],
    [97, 0, 21.53, 30.24, 22.16],
  ],
};
const other = {
  blossom: [
    [8, 0.1, 22, 31, 23],
    [22, 0.21, 23, 31.8, 24.6],
    [43, 0, 22.23, 31, 23],
    [54, 0.74, 25, 35, 27.4],
    [65, 1.43, 32, 43, 39.2],
    [71, 1.48, 35, 48, 47],
    [76, 0.93, 32, 42, 40.3],
    [84, 0.08, 22.81, 31.64, 23.51],
    [88, -0.14, 20.22, 28, 20],
    [93, 0.05, 21.8, 30.64, 22.36],
  ],
  unwind: [
    [6, 0, 21.54, 30.24, 22.16],
    [18, 0.21, 22.51, 31, 23],
    [30, -0.13, 20.33, 29.05, 21.6],
    [47, 0.29, 23.76, 32.88, 26.5],
    [61, 0.11, 22.88, 31.66, 24.35],
    [74, 0.12, 22.61, 31.29, 23.13],
    [85, 0.3, 24, 32.83, 24.12],
    [91, -0.11, 20.81, 29.7, 21.45],
  ],
  cascade: [
    [8, 0, 21.54, 30.24, 22.16],
    [18, 0.45, 25.3, 35, 29.1],
    [27, 0.83, 27, 37.2, 32.79],
    [40, 0.42, 24.18, 33, 24.6],
    [56, 0.35, 24.75, 34, 25.83],
    [68, 0.45, 25.14, 34.3, 26.23],
    [82, -0.13, 20.6, 28.3, 19.64],
    [88, 0.13, 22.02, 30.8, 22.85],
    [96, 0, 21.54, 30.24, 22.16],
  ],
};
// Two types of finger acting come from the existing heart and open-palm
// attachments. The neutral painted hand is shared at the hand-off.
function hand(take, skin, source, side, ranges) {
  if (!ranges.length) return;
  const combined = { bones: {}, slots: {} };
  for (const [kind, start, full, release, rest] of ranges) {
    const close = kind === "heart";
    const gesture = close ? source.error : source["waiting-permission"];
    // Stop part-way through the roll of the open hand. This exposes
    // the palm's upper edge when it supports the trailing sleeve.
    const times = close
      ? [0.414, 1.035, 4.97, 5.292]
      : kind === "lift"
        ? [0.259, 0.469, 4.586, 4.789]
        : [0.259, 0.472, 4.585, 4.789];
    const piece = { bones: {}, slots: {} };
    fingers(piece, skin, gesture, close ? ".r" : ".l", side, [
      [0, 0],
      ...times.map((t, i) => [t, [start, full, release, rest][i] / 24]),
      [gesture.duration, take.duration],
    ]);
    const join = (a, b) =>
      a.concat(
        b.filter(
          (k) =>
            k.time > start / 24 &&
            k.time < rest / 24 &&
            (close || k.time <= full / 24 || k.time >= release / 24),
        ),
      );
    const id = `hand${side}`;
    const old = combined.slots[id]?.attachment ?? [{ time: 0, name: id }];
    combined.slots[id] = {
      attachment: [...join(old, piece.slots[id].attachment), { time: rest / 24, name: id }],
    };
    for (const [bone, channels] of Object.entries(piece.bones)) {
      combined.bones[bone] ??= {};
      const dst = combined.bones[bone];
      for (const [prop, keys] of Object.entries(channels)) {
        const startKey = { ...keys[0], time: start / 24 },
          endKey = { ...keys.at(-1), time: rest / 24 };
        const prev = dst[prop] ?? [keys[0]];
        dst[prop] = [...join([...prev, startKey], keys), endKey];
      }
    }
  }
  Object.assign(take.bones, combined.bones);
  Object.assign(take.slots, combined.slots);
}
const poses = {
  blossom: [
    ["heart", 9, 20, 53, 64],
    ["offer", 64.1, 71, 74, 85],
  ],
  unwind: [["heart", 6, 17, 78, 87]],
  unfold: [
    ["heart", 9, 16.5, 40.3, 44.3],
    ["offer", 44.4, 50.3, 79, 91],
  ],
  cascade: [["lift", 11, 23.5, 67, 82]],
};
// Move the chest and face together. On the active side release the
// fitting's relaxed wrist offsets as soon as the gesture takes over.
const calibrations = {
  blossom: [
    [17, 76],
    [7, 14, 78, 88],
  ],
  unwind: [
    [20, 73],
    [5, 12, 81, 91],
  ],
  unfold: [
    [14, 65],
    [7, 13, 85, 94],
  ],
  cascade: [
    [14, 61],
    [8, 20, 76, 87],
  ],
};
function fit(take, id, rests) {
  const { from, to } = routes[id],
    [blend, active] = calibrations[id];
  const value = (pose, key, prop, normal) => rests[pose].bones[key]?.[prop]?.[0].value ?? normal;
  function channel(key, prop, normal, hand = false) {
    const reference = value("default", key, prop, normal);
    const start = value(from, key, prop, normal),
      end = value(to, key, prop, normal);
    const input = take.bones[key]?.[prop];
    const baseline =
      input ??
      [0, ...(hand ? active : blend), take.duration * 24].map((f) => ({
        time: f / 24,
        value: reference,
      }));
    motion(
      take,
      key,
      prop,
      baseline.map(({ time, value: v }) => {
        const f = time * 24,
          alpha = smooth(...blend, f);
        const rel = hand
          ? 1 - smooth(active[0], active[1], f) * smooth(active[3], active[2], f)
          : 1;
        return [time, ...v.map((p, i) => p + (mix(start[i], end[i], alpha) - reference[i]) * rel)];
      }),
    );
  }
  channel("chest", "translate", [0, 0]);
  channel("head", "scale", [1, 1]);
  channel("head", "translate", [0, 0]);
  channel("head", "rotate", [0]);
  for (const side of sides) {
    const active = side === ".r" || id === "unfold";
    channel(`hair${side}`, "rotate", [0]);
    channel(`hairTip${side}`, "rotate", [0]);
    channel(`clavicle${side}`, "translate", [0, 0], active);
    channel(`arm${side}`, "scalex", [1], active);
    for (const name of ["arm", "forearm", "elbowRim", "inside", "bend", "wrist", "carpus"])
      channel(name + side, "rotate", [0], active);
    for (const [name, depth] of [
      ["arm", "upperDepth"],
      ["forearm", "depth"],
    ]) {
      const keys = take.bones[name + side].scalex;
      motion(
        take,
        depth + side,
        "scalex",
        keys.map(({ time, value: [len] }) => [time, 1 / len]),
      );
    }
  }
}

const smiles = {
  blossom: [
    [6, 0],
    [20, 0.25],
    [37, 0.32],
    [50, 0.08],
    [58, 0.69],
    [68, 1],
    [74, 0.96],
    [86, 0.44],
    [94, 0.08],
  ],
  unwind: [
    [5, 0],
    [17, 0.41],
    [27, 0.81],
    [38, 0.76],
    [46, 0.51],
    [58, 0.88],
    [68, 0.83],
    [77, 0.67],
    [88, 0.32],
    [95, 0.01],
  ],
  unfold: [
    [6, 0],
    [17, 0.08],
    [26, 0.14],
    [39, 0.05],
    [47, 0.42],
    [56, 0.87],
    [66, 1],
    [80, 0.93],
    [90, 0.42],
    [98, 0.13],
  ],
  cascade: [
    [10, 0],
    [23, 0.61],
    [32, 0.78],
    [42, 0.48],
    [59, 0.71],
    [67, 0.66],
    [80, 0.25],
    [94, 0.08],
  ],
};
const gaze = {
  blossom: [
    [6, 0, 0],
    [13, 0.1, -1.2],
    [20, 0.18, -1.9],
    [29, 0.08, 0.22],
    [46, 0, -0.28],
    [53, -1.63, -0.45],
    [61, -2.1, 0.47],
    [70, -0.81, 0.67],
    [81, 0.1, -0.37],
    [92, 0, 0],
  ],
  unfold: [
    [7, 0, 0],
    [14, 0, -2.78],
    [22, -0.68, -2.12],
    [30, 0.68, 0.61],
    [37, 0.2, 0.27],
    [43, 0, -2.23],
    [49, -0.23, 0.29],
    [57, 0, 0.83],
    [74, 0, 0.24],
    [86, 0, -0.86],
    [95, 0, 0],
  ],
  cascade: [
    [8, 0, 0],
    [17, -1.6, -0.76],
    [24, -2.1, 0.26],
    [32, -0.58, 0.76],
    [42, 0, 0.07],
    [62, 0, 0.42],
    [72, -1.8, -0.35],
    [79, -1.21, -1.06],
    [87, 0.23, 0.14],
    [97, 0, 0],
  ],
};
function face(take, id) {
  const rows = [[0, 0], ...smiles[id], [take.duration * 24, 0]];
  at(
    take,
    "smile",
    "scalex",
    rows.map(([f, q]) => [f, 1 + 0.12 * q]),
  );
  at(
    take,
    "corners",
    "translate",
    rows.map(([f, q]) => [f, 0, 2.77 * q]),
  );
  for (const side of sides) {
    if (gaze[id])
      at(take, `iris${side}`, "translate", [[0, 0, 0], ...gaze[id], [take.duration * 24, 0, 0]]);
  }
}
export function composeActions(data, clips, fitted) {
  const { skeleton } = data,
    skin = skeleton.skins[0].attachments;
  const sources = Object.fromEntries(skeleton.animations.map((a) => [a.name, a]));
  const rests = { default: sources.idle, ...fitted };
  // The Claude garment reads its resting hair angle from "idle".
  // Author with the base rest above, then register the fitted rest for it.
  const all = [fitted.claude, sources.notification];
  for (const [outfit, idle] of Object.entries({ default: sources.idle, codex: fitted.codex })) {
    if (idle) all.push({ ...idle, name: `${outfit}Idle`, id: `${outfit}Idle` });
  }
  for (const [id, { seconds: duration }] of Object.entries(clips)) {
    const closing = id === "unwind";
    const expression = closing ? sources.sleeping : sources.notification;
    const map = closing
      ? [
          [0, 0],
          [0.13, 16],
          [0.33, 22],
          [0.563, 26],
          [0.71, 29],
          [4.495, 40],
          [4.67, 44],
          [4.8, 48],
          [expression.duration, duration * 24],
        ]
      : [
          [0, 0],
          [0.4, 14],
          [1.8, 66],
          [expression.duration, duration * 24],
        ];
    const take = gesture(
      id,
      duration,
      expression,
      map.map(([t, f]) => [t, f / 24]),
    );
    spine(take, sources.idle, seconds(body[id]));
    face(take, id);
    for (const side of sides) {
      const main = side === ".r" || id === "unfold";
      let keys = main ? lead[id] : other[id];
      if (id === "unfold")
        keys = keys.map(([f, c, a, b, w, u, l = 1]) => {
          const gather = smooth(11, 16, f) * smooth(47, 42, f);
          const left = side === ".r" ? 1 : -1;
          return [f, c, a, b - 2.4 * gather * left, w - 7 * gather * left, u, l - 0.074 * gather];
        });
      // Keep the rotation continuous over the shoulder, including
      // the last key, so the hand never spins back a full turn.
      const wrap = main && (id === "blossom" || id === "unfold");
      arm(
        take,
        side,
        seconds(
          keys.map(([f, c, a, b, w]) =>
            wrap && f >= (id === "blossom" ? 71 : 49)
              ? [f, c, a, b - 360, w - 360]
              : [f, c, a, b, w],
          ),
        ),
      );
      if (wrap) {
        for (const bone of ["forearm", "elbowRim", "bend", "inside"]) {
          const end = take.bones[bone + side].rotate.at(-1);
          end.value[0] +=
            (side === ".r" ? 1 : -1) * (bone === "forearm" || bone === "elbowRim" ? 360 : 180);
        }
      }
      for (const [joint, i] of [
        ["arm", 5],
        ["forearm", 6],
      ])
        at(take, joint + side, "scalex", [
          [0, 1],
          ...keys.map((row) => [row[0], row[i] ?? 1]),
          [duration * 24, 1],
        ]);
      if (main) hand(take, skin, sources, side, poses[id]);
    }
    fit(take, id, rests);
    all.push(take);
  }
  skeleton.animations = all;
}
