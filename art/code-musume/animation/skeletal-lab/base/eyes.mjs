// The original offsets were measured in head space, after undoing roll.
// All Y values here are positive DOWN. R is the character's right eye
// (image left). The catchlight moves a little differently from the iris.
const mix = (a, b, t) => a + (b - a) * t;
const sat = (v) => Math.min(1, Math.max(0, v));
const z = (t) => [t, 0, 0, 0, 0, 0, 0];
// t, R/L sight vectors (x,y per eye), lid heights at the crown relative
// to their rest values. Do not put a free oscillation on the eyeballs.
function sight({ id, enter: E, hold: H, total: T }) {
  const F = E + H;
  switch (id) {
    case "idle":
      return [
        z(0),
        [1.52, 0.25, 0.42, 0.06, 0.3, 0.47, 0.16],
        [2.95, -0.12, -0.15, -0.16, 0.5, 0.01, 0.29],
        [3.85, -0.56, 0.11, -0.4, 0.56, 0.15, 0.39],
        [4.44, -0.09, -0.26, -0.02, 0.19, 0, 0],
        [6.18, 0.23, 0.56, 0.15, 0.26, 0.71, 0.2],
        [7.09, -0.21, 0.26, -0.15, 0.58, 0.27, 0.42],
        [7.7, -0.62, 0, -0.47, 0.36, 0, 0.32],
        [8.53, -0.39, -0.25, -0.1, 0.17, -0.24, 0.08],
        z(T),
      ];
    case "thinking": {
      const anchor = (t) => [t, 0.07, -0.38, 0.19, -0.56, 0.01, -0.64];
      return [
        z(0),
        z(0.72),
        [1.065, 0.23, -0.35, 0.26, -0.12, -0.18, -0.41],
        anchor(E),
        [1.52, -0.29, -0.78, -0.06, -1.22, -0.27, -1.16],
        [1.83, -1.13, -2.26, -0.5, -2.65, -0.23, -1.58],
        [2.04, -1.78, -3.38, -0.89, -3.61, -0.41, -1.53],
        [2.28, -2.24, -4.35, -1.16, -4.17, -0.51, -1.61],
        [2.85, -2.57, -4.79, -1.42, -4.58, -0.69, -2.21],
        [3.55, -2.74, -4.53, -1.26, -4.83, -0.49, -1.16],
        [4.18, -2.47, -4.78, -1.07, -4.79, -0.51, -1.04],
        [4.54, -2.19, -4.27, -1.04, -4.56, -0.32, -0.89],
        [4.88, -1.81, -2.73, -0.63, -2.71, 0, -0.06],
        [5.27, -0.4, 0.51, -0.56, 0.62, 0.29, 0.08],
        [5.58, -0.16, 0.33, -0.21, 0.21, 0.11, 0.08],
        [5.98, 0.04, -0.36, 0.21, -0.41, 0.09, -0.35],
        anchor(F),
        [6.43, -0.12, 0.04, 0.01, 0.1, 0.09, 0],
        z(T),
      ];
    }
    case "working": {
      const keys = (t) => [t, -0.26, 3.63, -0.06, 3.98, 5.6, 6.31];
      return [
        z(0),
        [0.23, -0.05, 0.1, -0.29, 0.63, 0.36, 0.62],
        [0.43, -0.33, 1.17, -0.47, 1.63, 1.13, 1.91],
        [0.537, -0.39, 3.14, -0.29, 3.67, 5.11, 6.09],
        keys(E),
        [1.25, 0.03, 3.92, 0.13, 4.18, 5.79, 6.44],
        [2.07, -0.04, 3.53, 0.11, 3.87, 5.71, 6.04],
        [2.94, 0.22, 3.89, 0.38, 4.13, 5.87, 6.22],
        [3.79, -0.21, 3.51, 0, 3.76, 5.46, 5.89],
        keys(F),
        [4.536, -0.39, 3.14, -0.29, 3.67, 5.11, 6.09],
        [4.626, -0.36, 0.92, -0.48, 1.31, 1.18, 1.79],
        [4.77, -0.14, 0.1, -0.24, 0.52, 0.33, 0.41],
        z(T),
      ];
    }
    case "waiting-permission": {
      const ask = (t) => [t, 0.16, -1.36, 0.22, -0.35, -0.46, -0.39];
      return [
        z(0),
        [0.34, -0.91, -1.72, 0.06, -0.21, -1.38, 0.84],
        [0.53, -0.33, -1.34, -0.23, -0.34, -0.96, 0.54],
        ask(E),
        [1.51, 0.45, -1.32, 0.12, -0.36, -0.44, -0.45],
        [1.9, 0.44, -1.04, -0.19, -0.26, -0.47, -0.72],
        [2.3, -0.18, 0.24, -0.56, 0.31, 0.23, 0.17],
        [2.73, -0.92, -0.87, -0.71, -0.89, -0.83, -0.68],
        [3.2, -1.21, -0.92, -0.9, -1.41, -0.93, -0.95],
        [3.58, -1.41, -1.19, -0.81, -1.76, -1.09, -1.06],
        [4.07, 0.48, -1.89, 0.31, -0.78, -0.34, -0.72],
        ask(F),
        [4.587, -0.33, -1.34, -0.23, -0.34, -0.96, 0.54],
        [4.694, -0.91, -1.72, 0.06, -0.21, -1.38, 0.84],
        z(T),
      ];
    }
    case "notification":
      return [
        z(0),
        [0.21, -0.37, -0.25, -0.32, 0.59, 0.04, 1.01],
        [0.59, 0.67, -0.31, 0.25, 0.36, 0.71, 0.59],
        [0.89, 1.02, -0.62, 0.56, 0.23, 0.52, 0.16],
        [1.26, 0.42, 0.18, 0.11, 0.44, 0.74, 0.62],
        [1.59, -0.38, -0.99, 0.06, 0.12, 0.85, 0.15],
        [1.82, -0.15, -0.22, -0.25, 0.34, 0.32, 0.78],
        [2.19, 0.42, 0.47, 0.06, 0.88, 0.45, 1.22],
        [2.49, -0.06, 0.53, -0.35, 0.95, 0.14, 0.91],
        z(T),
      ];
    case "done":
      return [
        z(0),
        [0.13, 0.25, 0.41, 0.11, 1.91, 1.43, 2.98],
        [0.25, -0.25, 1.18, 0.57, 2.57, 2.79, 4.12],
        [0.45, -0.63, 2.22, -0.39, 3.03, 3.54, 4.71],
        [0.625, -0.57, 2.04, -0.63, 3.17, 3.27, 5.17],
        [0.71, -0.33, 1.91, -0.85, 3.39, 3.07, 5.29],
        [1.07, -0.05, 1.53, -0.84, 3.11, 2.84, 5.07],
        [1.46, 0.51, 1.24, -0.33, 2.93, 2.44, 4.52],
        [1.65, 0.76, 0.93, 0.16, 2.72, 2.22, 4.04],
        [1.81, 0.75, 0.92, 0.24, 2.37, 1.6, 3.59],
        [2.04, -0.06, 0.55, 0.04, 1.68, 0.64, 1.89],
        [2.21, -0.05, 0.36, 0.04, 1.15, 0.18, 0.91],
        [2.35, 0.12, 0.28, 0.19, 1.06, 0.12, 0.63],
        [2.42, 0.05, 0.19, 0.11, 0.65, 0.08, 0.4],
        [2.5, 0, 0, 0, 0, 0, 0],
        z(T),
      ];
    case "error": {
      // The source holds one frame. Its recovery reverses the original 24 Hz
      // approach at 60 Hz. Mirror the gaze with exactly the same timing.
      const entry = [
        z(0),
        [0.238, -0.43, 0.21, -0.14, 0.56, -0.13, 0.03],
        [0.296, -0.55, 0.38, -0.23, 0.87, -0.14, 0.28],
        [0.355, -0.79, 1.21, -0.48, 1.76, 3.65, 6.67],
        [0.525, -0.51, 1.63, -0.21, 2.16, 4.37, 6.23],
        [0.73, -0.1, 1.81, 0.2, 1.51, 3.88, 5.13],
        [1, 0.15, 2.36, 0.33, 1.43, 4.49, 4.94],
        [32 / 24, 0.48, 2.41, 0.19, 1.33, 4.75, 5.05],
      ];
      return [
        ...entry,
        [E, ...entry.at(-1).slice(1)],
        ...entry.toReversed().map(([t, ...p]) => [F + (32 - t * 24) / 60, ...p]),
        z(T),
      ];
    }
    case "sleeping": {
      const a = [
        z(0),
        z(0.071),
        [0.201, -0.23, 1.55, -0.29, 2, 0, 0],
        [0.328, -0.26, 3.52, -0.44, 4.22, 0, 0],
        [0.475, -0.39, 5.12, -0.53, 5.62, 0, 0],
        [16 / 24, 0, 2, 0, 2, 0, 0],
      ];
      return [
        ...a,
        [E, ...a.at(-1).slice(1)],
        ...a.toReversed().map(([t, ...v]) => [F + (16 - 24 * t) / 48, ...v]),
        z(T),
      ];
    }
  }
}
// t, right and left closure, pressed heights of the two upper envelopes.
// The contour can still move after contact. This matters on waking up,
// on the rising smile-blink, and when the raised palm settles.
function blinks({ id, enter: E, hold: H, total: T }) {
  const F = E + H;
  const relax = (t) => [t, 0, 0];
  switch (id) {
    case "idle":
      return [
        relax(3.207),
        [3.29, 0.09, 0.11, 199.3, 185.4],
        [3.375, 0.19, 0.22, 202.4, 189.1],
        [3.442, 0.49, 0.53, 211.8, 199.3],
        [3.5, 0.778, 0.751, 220.5, 209.6],
        [3.552, 1, 1, 224.6, 214.3],
        [3.621, 1, 1, 222.9, 211.73],
        [3.728, 1, 1, 225.4, 214.68],
        [3.748, 1, 0.991, 225.08, 214.49],
        [3.792, 0.824, 0.752, 221.36, 209.5],
        [3.88, 0.498, 0.48, 212.8, 198.7],
        [3.946, 0.235, 0.239, 203.71, 189.7],
        [4.041, 0.095, 0.11, 199.84, 185.9],
        relax(4.147),
        relax(7.178),
        [7.297, 0.086, 0.104, 199.3, 185.1],
        [7.372, 0.274, 0.28, 204.8, 190.15],
        [7.425, 0.513, 0.54, 212.7, 198.7],
        [7.491, 0.695, 0.708, 216.3, 203.7],
        [7.546, 0.866, 0.925, 220.4, 209.12],
        [7.589, 1, 1, 222.8, 211.3],
        [7.637, 1, 1, 225.56, 214.47],
        [7.698, 1, 1, 223.16, 212.2],
        [7.751, 0.706, 0.659, 215.7, 203.1],
        [7.82, 0.44, 0.408, 209.69, 195.7],
        [7.92, 0.179, 0.185, 201.65, 188.07],
        [8.024, 0.065, 0.071, 198.3, 184.02],
        relax(8.102),
      ];
    case "thinking":
      return [
        relax(4.591),
        [4.67, 0.074, 0.094, 198.6, 183.73],
        [4.712, 0.159, 0.178, 201.74, 186.9],
        [4.751, 0.606, 0.6, 211.84, 198.24],
        [4.8, 0.704, 0.688, 217.1, 202.7],
        [4.835, 0.757, 0.731, 221.34, 206.4],
        [4.887, 0.881, 0.862, 225.92, 210.67],
        [4.93, 1, 1, 228.42, 213.8],
        [5.082, 1, 1, 226.43, 212.31],
        [5.214, 1, 1, 226.2, 211.65],
        [5.25, 0.972, 0.963, 224.4, 209.03],
        [5.296, 0.84, 0.78, 220.71, 205.89],
        [5.356, 0.642, 0.632, 214.7, 199.21],
        [5.432, 0.251, 0.248, 204.6, 189.14],
        [5.536, 0.079, 0.062, 199, 183.8],
        relax(5.65),
      ];
    case "working":
      return [
        relax(0.53),
        [0.56, 0.27, 0.198, 209.58, 193.54],
        [0.586, 0.837, 0.686, 228.24, 208.23],
        [0.619, 0.826, 0.698, 227.92, 208.38],
        [0.651, 0.458, 0.398, 216.52, 201.69],
        [0.668, 0.408, 0.372, 215.57, 201.2],
        [0.696, 0.047, 0.065, 204.93, 189.68],
        relax(0.738),
        relax(F + 0.014),
        [4.449, 0.112, 0.119, 206.52, 192.14],
        [4.468, 0.435, 0.391, 216.16, 201.12],
        [4.49, 0.795, 0.65, 226.81, 207.83],
        // The PNG's lowest lid is at 4.50. It cuts back to open between
        // 4.517 and 4.533. Center the short recovery on that cut, keeping
        // both the deeper right eyelid and the visible left iris.
        [4.5, 0.85, 0.698, 228.1, 208.39],
        [4.51, 0.849, 0.696, 228.07, 208.33],
        [4.521, 0.73, 0.584, 224.49, 204.84],
        [4.533, 0.537, 0.385, 218.51, 198.54],
        [4.547, 0.308, 0.19, 211.51, 192.09],
        [4.559, 0.145, 0.069, 206.14, 188.72],
        [4.572, 0.031, 0.01, 202.29, 186.72],
        [4.598, 0.003, 0.002, 199.51, 185.21],
        relax(4.626),
      ];
    case "waiting-permission":
      return [
        relax(1.858),
        [1.949, 0.112, 0.048, 200.15, 183.78],
        [2.008, 0.574, 0.485, 213.63, 196.29],
        [2.049, 0.745, 0.633, 219.97, 201.44],
        [2.092, 0.803, 0.806, 223.4, 206.16],
        [2.135, 0.841, 0.884, 226.82, 210.16],
        [2.19, 1, 1, 233.16, 216.9],
        [2.293, 1, 1, 234.11, 217.39],
        [2.346, 1, 1, 232.94, 216.5],
        [2.38, 0.818, 0.893, 228.83, 211.89],
        [2.427, 0.651, 0.622, 217.53, 201.41],
        [2.465, 0.512, 0.473, 212.62, 196.69],
        [2.52, 0.154, 0.169, 202.05, 187.34],
        [2.581, 0.073, 0.078, 198.71, 184.33],
        relax(2.647),
      ];
    case "error":
      return [
        relax(0.367),
        [0.418, 0.583, 0.646, 217, 208.2],
        relax(0.468),
        // The return includes one deep exposure at 5.242. Keep it on
        // its PNG time, with a short lead and recovery at 60 Hz.
        relax(5.177),
        [5.192, 0.085, 0.038, 202.75, 188.3],
        [5.208, 0.276, 0.191, 208.42, 193.16],
        [5.225, 0.372, 0.436, 211.4, 200.72],
        [5.242, 0.583, 0.646, 217, 208.2],
        [5.258, 0.372, 0.421, 211.34, 201.33],
        [5.275, 0.272, 0.219, 208.53, 194.59],
        [5.292, 0.085, 0.05, 200.44, 187.34],
        [5.309, 0.011, 0.023, 197.5, 183.2],
        relax(5.326),
      ];
    case "sleeping": {
      const a = [
        relax(0.071),
        [0.131, 0.073, 0.089, 199, 184.45],
        [0.216, 0.271, 0.286, 204, 190.24],
        [0.292, 0.48, 0.495, 211.11, 197.38],
        [0.333, 0.588, 0.597, 214.55, 200.81],
        [0.367, 0.649, 0.665, 216.81, 203.23],
        [0.416, 0.793, 0.827, 223.24, 209.63],
        [0.469, 0.859, 0.986, 227.56, 213.76],
        [0.548, 0.996, 1, 231.14, 218.43],
        [16 / 24, 1, 1, 233.02, 220.29],
      ];
      return [
        ...a,
        [E, ...a.at(-1).slice(1)],
        [1.81, 1, 1, 232.72, 220.02],
        [2.92, 1, 1, 232.23, 219.91],
        [3.98, 1, 1, 232.61, 220.09],
        ...a.toReversed().map(([t, ...v]) => [F + (16 - t * 24) / 48, ...v]),
      ];
    }
    default:
      return [];
  }
}
export function eyeActing(spec, { s, k, move, add, smooth, opacity }) {
  const { id, total: T, enter: E, hold: H } = spec;
  const right = s < 0,
    work = id === "working",
    sleep = id === "sleeping",
    happy = id === "done",
    think = id === "thinking",
    idle = id === "idle";
  const sightline = sight(spec),
    base = right ? 197.08 : 182.05,
    shutTop = right ? 232.24 : 217.86;
  const travel = shutTop - base;
  // Relative arc heights at the temporal and nasal corners. Values are
  // distinct for the expression, including the arch of the idle blink.
  const [lateral, nasal] =
    {
      idle: right ? [1.28, 1.68] : [1.36, 6.43],
      thinking: right ? [-5.77, 1.02] : [-5.11, 5.43],
      working: right ? [3.24, 2.21] : [-1.4, 2.06],
      "waiting-permission": right ? [2.44, 5.09] : [-1.04, 8.11],
      sleeping: right ? [-1.54, 2.83] : [-0.6, 8.28],
    }[id] || (right ? [1.37, -1.91] : [0.59, 4.32]);
  const blink = blinks(spec);
  const keys = [
    [0, 0],
    [T, 0],
    ...blink.map(([t, r, l, ry, ly]) => [t, right ? r : l, right ? ry : ly]),
  ].sort((a, b) => a[0] - b[0]);
  const times = [
    ...new Set([...sightline, ...keys, ...(spec.exit ? [[E], [E + H]] : [])].map((a) => a[0])),
  ].sort((p, q) => p - q);
  const lidRows = keys.map(([t, v, y]) => {
    const p = smooth(sightline, t),
      dy = p[right ? 4 : 5];
    return [t, v, y == null ? 0 : y - base - dy];
  });
  // The lower rim of the smile follows the cheeks. The image-left
  // cheek comes up early. Both release after the mouth has closed.
  const smileLids = [
    [0, 0, 0],
    [0.13, 0.41, 0.14],
    [0.25, 0.56, 0.15],
    [0.45, 0.59, 0.058],
    [0.71, 0.57, 0.049],
    [1.07, 0.605, 0.107],
    [1.46, 0.604, 0.19],
    [1.65, 0.618, 0.183],
    [1.81, 0.581, 0.294],
    [2.04, 0.546, 0.411],
    [2.21, 0.556, 0.48],
    [2.35, 0.544, 0.499],
    [2.42, 0.332, 0.22],
    [2.5, 0, 0],
    [T, 0, 0],
  ];
  const motion = times.map((t) => {
    const p = smooth(sightline, t),
      dy = p[right ? 4 : 5];
    const [v, height] = smooth(lidRows, t);
    const d = right ? 0 : 2,
      dx = p[d],
      down = p[d + 1];
    // The lower lid comes up under the iris as the cheek rises. Keep
    // this contribution out of the closed silhouette.
    const narrow = think
      ? (right ? 0.133 : 0.103) + (right ? 0.393 : 0.514) * sat((-down - 0.48) / 3.83)
      : happy
        ? smooth(smileLids, t)[right ? 0 : 1]
        : work
          ? 0.081
          : id === "waiting-permission"
            ? 0.08
            : id === "error"
              ? 0.152
              : 0;
    const phase = spec.exit
      ? smooth(
          [
            [0, 0],
            [E, 1],
            [E + H, 1],
            [T, 0],
          ],
          t,
        )[0]
      : happy
        ? 1
        : sat(dy / 3.04);
    const up = v + (1 - v) * sat(dy / travel);
    const low = v + (1 - v) * narrow * phase;
    const middle =
      dy +
      height -
      up * travel +
      (think ? 0.18 : sleep ? (right ? 0.12 : -0.57) : idle ? (right ? -0.02 : -0.41) : 0) * v;
    const edge =
      middle +
      v *
        (lateral -
          (idle
            ? right
              ? -8
              : -5.1
            : think
              ? right
                ? -5.44
                : -5.36
              : work
                ? right
                  ? -4
                  : -9.6
                : sleep
                  ? right
                    ? 0.64
                    : 2.36
                  : id === "waiting-permission"
                    ? right
                      ? 1.04
                      : -0.79
                    : right
                      ? -10
                      : -9));
    const inside = edge + v * (nasal - lateral);
    return [t, v, up, low, edge, 2 * middle - 0.5 * (edge + inside), inside, dx, down];
  });
  const shut = motion.map(([t, v]) => [t, v]);
  for (const [j, part] of ["out", "crest", "in"].entries())
    move(
      "arc-" + part + k,
      motion.map((row) => [
        row[0],
        (s *
          (sleep ? (right ? 1.14 : j === 2 ? 3.48 : 4.54) : think ? 0.92 : idle ? 1.37 : 1.29) *
          row[1] ** 2) /
          0.344,
        -row[4 + j] / 0.344,
      ]),
    );
  move(
    "lid" + k,
    motion.map(([t, v, up]) => [t, 0, -68 * up]),
  );
  move(
    "lower" + k,
    motion.map(([t, v, up, low]) => [t, 0, 21 * low]),
  );
  // Carry the very end of the lash onto the closed arc. The drawing
  // flattens here on waking, it should not keep the open eye's upturn.
  const wingDrop = think
    ? right
      ? 1.28
      : 0.61
    : sleep
      ? right
        ? 1.24
        : 1.33
      : id === "waiting-permission"
        ? right
          ? 1.5
          : 1.58
        : 0;
  const thickness = think
    ? -1.04
    : id === "waiting-permission"
      ? -1.51
      : sleep
        ? -0.37
        : idle
          ? 0.34
          : work
            ? -0.6
            : 0;
  move(
    "lash-depth" + k,
    add(shut, (v) => [0, (-v * thickness) / 0.052]),
  );
  move(
    "wing" + k,
    add(shut, (v) => [
      (-s * (right ? 7.94 : sleep ? 5.91 : 8.32) * v) / 0.158,
      (-wingDrop * v * v) / 0.158,
    ]),
  );
  // Refine the line of sight independently from the reflection. The
  // character's head moves first on a nod. On the typing loop the
  // pupil follows the key plane, the corneal light is higher than it.
  // The thinking gaze releases before contact of the lids. On re-opening
  // the pupils settle before the lashes; a separate glint channel avoids
  // sliding the highlight down the eyelid. Use the same keys on reverse.
  const correction = (t, dy, v) => {
    const follow = (t) => {
      if (think)
        return smooth(
          [
            [0, 0],
            [4.591, 0],
            [4.67, 0.27],
            [4.712, 1.07],
            [4.753, right ? 3.21 : 4.16],
            [4.8, 4.19],
            [4.93, 3.06],
            [5.25, 2.89],
            [5.356, 3.06],
            [5.432, 1.64],
            [5.536, 0.38],
            [5.65, 0],
            [T, 0],
          ],
          t,
        )[0];
      if (work)
        return -smooth(
          [
            [0, 0],
            [0.23, right ? 0.29 : 0.91],
            [0.43, 1.43],
            [0.537, 1.96],
            [0.696, 1.62],
            [E, 0.32],
            [E + H, 0.32],
            [4.452, 1.62],
            [4.536, 1.96],
            [4.626, 1.43],
            [4.77, right ? 0.29 : 0.91],
            [T, 0],
          ],
          t,
        )[0];
      if (id === "waiting-permission")
        return smooth(
          [
            [0, 0],
            [1.858, 0],
            [2.008, 1.04],
            [2.135, 1.86],
            [2.38, 2.56],
            [2.465, right ? 3.16 : 3.74],
            [2.52, 0.91],
            [2.647, 0],
            [T, 0],
          ],
          t,
        )[0];
      if (sleep) return -(right ? 0.57 : 0.99) * sat(dy / 1.9);
      if (id === "error") return -(right ? 1.18 : 1.55) * v;
      return 0;
    };
    const vertical = follow(t);
    const gate = spec.exit
      ? smooth(
          [
            [0, 0],
            [Math.min(0.41, 0.64 * E), 1],
            [E, 1],
            [E + H, 1],
            [T - 0.06, 0.28],
            [T, 0],
          ],
          t,
        )[0]
      : smooth(
          [
            [0, 0],
            [0.26, 1],
            [T - 0.4, 1],
            [T, 0],
          ],
          t,
        )[0];
    if (think) {
      // In the registered PNG, after the chin lands the pupil rises by
      // about five drawing units relative to its socket. This motion must
      // survive averaging of the two eye tracks in acting.mjs.
      const lifted = sat((-dy - 0.51) / 3.95);
      const contact = sat((t - 0.72) / (E - 0.72)) * sat((T - t) / (T - E - H));
      return [0, vertical + contact * (0.59 - 0.55 * lifted)];
    }
    if (work)
      return [(right ? -0.96 : 0.37) * gate, vertical - (right ? 1.21 : 0.62) * sat(dy / 3.42)];
    if (id === "waiting-permission")
      return [(right ? -0.55 : -0.41) * gate, vertical - 0.16 * gate];
    if (id === "notification") return [(right ? -1.32 : 0.22) * gate, -1.76 * gate];
    if (happy) return [(right ? -0.74 : -0.56) * gate, (right ? -1.59 : -0.15) * gate];
    if (id === "error") return [(right ? -1.13 : 0.34) * gate, vertical - 0.78 * gate];
    return [0, vertical];
  };
  const gaze = motion.map(([t, v, , , , , , x, y]) => {
    const [dx, dy] = correction(t, y, v);
    return [t, x + dx, -y - dy];
  });
  // A highlight stays on the lit part of the cornea, anchored to the iris.
  move(
    "glint" + k,
    motion.map(([t, v, , , , , , x, y]) => {
      const catchDown = 9.51 * v ** 1.21;
      const shift =
        id === "waiting-permission" && !right
          ? smooth(
              [
                [0, 0],
                [0.34, 3.57],
                [0.52, 2.91],
                [E, 1.37],
                [1.48, 0.83],
                [2.12, 0],
                [2.78, 2.32],
                [3.32, 3.43],
                [3.63, 4.03],
                [4.11, 1.23],
                [E + H, 1.37],
                [4.59, 2.91],
                [4.69, 3.57],
                [T, 0],
              ],
              t,
            )[0]
          : 0;
      const glintX = work ? (right ? 0.87 : -0.89) * sat(y / 3.57) : shift;
      const [dx, dy] = correction(t, y, v);
      const lift = think ? sat((-y - 0.51) / 3.95) : 0;
      const nod = happy ? sat(right ? y / 1.9 : y / 3.2) : 0;
      const recovery = happy
        ? smooth(
            [
              [0, 0],
              [0.71, 0.05],
              [1.07, 0.44],
              [1.46, 0.96],
              [1.81, 1],
              [2.21, 0.53],
              [2.5, 0],
              [T, 0],
            ],
            t,
          )[0]
        : 0;
      // Reflection relative to the pupil. Lock it to the lit side of the
      // cornea through the nod, while retaining the original blink falloff.
      return [
        t,
        -x * (right ? 0.05 : 0.45) +
          glintX -
          0.86 * dx +
          nod * (right ? 1.0 : -1.04) +
          recovery * (right ? 1.12 : -0.32),
        -y * (think ? 0.035 : 0.103) -
          catchDown +
          0.91 * dy +
          lift * (right ? 1.04 : 0.12) +
          nod * (right ? 1.81 : -1.58) +
          recovery * (right ? 1.17 : -0.48),
      ];
    }),
  );
  opacity("canthus", shut, (v) => Math.max(0, 1 - 1.21 * v ** 0.81));
  opacity("fan", shut, (v) => 0.95 * (1 - v * (sleep || id === "waiting-permission" ? 0.25 : 1)));
  opacity(
    "flick",
    shut,
    (v) => v * (sleep ? (right ? 0.94 : 0.36) : id === "waiting-permission" ? 0.12 : 0),
  );
  opacity("crease", shut, (v) => 0.82 * (1 - v * (idle ? 0.31 : sleep ? 0.58 : 0.44)));
  opacity("crease-glow", shut, (v) => 0.81 * (1 - v * 0.75));
  return { shut, gaze };
}
