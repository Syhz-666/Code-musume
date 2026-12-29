// Fit to the visible lip stroke in the original PNG takes. Width, change
// in corner lift, x/y translation (rig axes), opacity. Idle stays the bind
// expression. Opening is a separate channel, only present in the done take.
const lips = {
  idle: [1, 0, 0, 0, 0.72],
  thinking: [1, 0.06, 0.35, 0.13, 0.79],
  working: [1, 0.31, -0.93, -2.94, 0.76],
  "waiting-permission": [1, 0.35, 0.75, 0.19, 0.71],
  notification: [1.035, -0.09, 1.46, 0.37, 0.75],
  done: [1.038, -0.818, -2.5, 1.01, 0.79],
  error: [0.301, -1.14, 0.72, -1.36, 0.94],
  sleeping: [0.515, -0.45, -0.78, -0.51, 0.43],
};
export function mouthPose(id) {
  const [width, corners, x, y, alpha] = lips[id];
  return { width, corners, x, y, alpha };
}

// Head-local landmarks from the 61 registered "done" exposures. Use the
// centre of the visible lip ink, not just jaw opening. The closed smile
// moves down during the nod, before the first open exposure at 15/24.
// Frame, x, y (positive down), width ratio, additional corner lift,
// face pitch and cheek tension. The mouth closes before pitch relaxes.
const grin = [
  [0, 0, 0, 1, 0, 0, 0],
  [3, -0.28, 0.88, 1, 0.95, 0.16, 0.14],
  [6, -1.08, 2.25, 0.979, 1.56, 0.4, 0.37],
  [9, -1.38, 3.41, 0.965, 1.68, 0.62, 0.63],
  [12, -1.66, 3.95, 0.943, 1.54, 0.8, 0.72],
  [14, -2.41, 4.53, 0.925, 1.17, 0.9, 0.74],
  [15, -2.53, 5.32, 0.91, 0.07, 0.95, 0.8],
  [17, -2.82, 5.27, 0.966, -0.53, 0.98, 0.94],
  [19, -2.74, 5.16, 1.026, -0.23, 1, 0.99],
  [22, -2.67, 5.02, 1.04, 0, 1, 1],
  [28, -2.45, 4.86, 1.038, 0, 0.993, 0.982],
  [35, -2.0, 4.75, 1.036, 0.04, 0.979, 0.959],
  [39, -1.77, 4.65, 1.027, -0.06, 0.873, 0.9],
  [41, -1.55, 4.44, 0.991, -0.52, 0.76, 0.84],
  [43, -1.09, 3.69, 0.93, 0.03, 0.624, 0.7],
  [44, -1.05, 2.68, 0.962, 1.04, 0.532, 0.56],
  [46, -1.37, 1.84, 0.977, 1.52, 0.37, 0.422],
  [48, -1.64, 1.36, 0.958, 1.45, 0.222, 0.31],
  [52, -1.03, 0.48, 0.979, 1.21, 0.044, 0.17],
  [56, -0.34, 0.09, 1, 0.39, -0.02, 0.06],
  [60, 0, 0, 1, 0, 0, 0],
];

export function animateGrin(opening, { smooth, move, turn, line }) {
  const keys = grin.map(([n, ...q]) => [n / 24, ...q]);
  const times = [...new Set([...keys, ...opening].map((row) => row[0]))].sort((a, b) => a - b);
  const frames = times.map((t) => {
    const [x, y, width, lift, nod, cheek] = smooth(keys, t);
    const [open] = smooth(opening, t);
    return { t, x, y, width, lift, nod, cheek, open };
  });
  const track = (fn) => frames.map((p) => [p.t, ...fn(p)]);
  // As the lower lip separates, it moves the centre of the ink by 5.9
  // units. Compensate the upper lip so the mouth keeps its measured path.
  move(
    "smile",
    track(({ x, y, open, lift }) => [x, 5.91 * open - y - 0.27 * lift]),
  );
  line(
    "smile",
    "scalex",
    track(({ width }) => [width]),
  );
  const { corners } = mouthPose("done");
  move(
    "corners",
    track(({ open, lift }) => [0, 11 * corners * open + lift]),
  );
  move(
    "bridge",
    track(({ nod }) => [-1.56 * nod, -2.68 * nod]),
  );
  // The cheeks recede on either side of the chin as the face pitches.
  // The far contour rises a little faster than the near one.
  move(
    "jawline",
    track(({ nod, open }) => [1.57 * nod, 0.85 * nod - 0.79 * open]),
  );
  turn(
    "jawline",
    track(({ nod }) => [-1.18 * nod]),
  );
  line(
    "jawline",
    "scalex",
    track(({ nod, cheek }) => [1 - 0.034 * nod + 0.008 * cheek]),
  );
  move(
    "malar.r",
    track(({ nod, cheek }) => [-1.81 * nod, 1.94 * cheek - 0.94 * nod]),
  );
  move(
    "malar.l",
    track(({ nod, cheek }) => [1.87 * nod, -3.62 * nod + 1.31 * cheek]),
  );
  // Keep the throat seated at the skull while the hair and face roll.
  // The base remains weighted to chest/clavicles. Shortening makes the
  // exposed neck a little wider, with no change to the shoulder positions.
  move(
    "throat",
    track(({ nod }) => [0.43 * nod, 0]),
  );
  turn(
    "throat",
    track(({ nod }) => [5.93 * nod]),
  );
  line(
    "throat",
    "scalex",
    track(({ nod }) => [1 + 0.084 * nod]),
  );
}
