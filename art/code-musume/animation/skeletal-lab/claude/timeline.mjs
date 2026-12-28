import { fitTimeline } from "../base/retarget.mjs";

// Source frame numbers are local to a take, including its approach and
// release. The release may run twice as fast as the loop in the atlas.
export function claudeTimeline(base, clips) {
  const beats = {
    // Match the reference with a single clock for the entire shared pose.
    // Keep the eye and finger tracks together through the blink and release.
    thinking: [
      [4.6, 0.663],
      [6.8, 0.78],
      [10.1, 0.89],
      [14.1, 0.982],
      [17.8, 1.062],
      [21.5, 1.105],
      [26, 1.134],
      [39, 1.198],
      [55.6, 1.97],
      [59.5, 4.591],
      [62.7, 4.93],
      [66.3, 5.214],
      [71.9, 5.65],
      [87, 5.94],
      [120, 6.306],
      [127, 6.355],
      [132, 6.395],
      [137.5, 6.449],
      [143, 6.504],
      [147, 6.57],
      [151, 6.657],
      [154, 6.709],
    ],
    working: [
      [4, 0.23],
      [7.5, 0.33],
      [10.5, 0.373],
      [13.6, 0.429],
      [18, 0.502],
      [21, 0.552],
      [24, 0.617],
      [27, 0.68],
      // Both hands settle together. The following strikes deliberately
      // have different lengths on the two sides of the waist chain.
      [41, 1.166],
      [46.6, 1.349],
      [53.7, 1.672],
      [61.7, 2.146],
      [66.7, 2.346],
      [73.4, 2.681],
      [78, 2.965],
      [82.3, 3.208],
      [87.8, 3.478],
      [92.1, 3.783],
      [95.9, 3.938],
      [100.2, 4.093],
      [114, 4.477],
      [120, 4.546],
      [124.4, 4.626],
      [127.5, 4.69],
      [130.5, 4.756],
      [134, 4.84],
    ],
    "waiting-permission": [
      [5, 0.083],
      [9, 0.25],
      [12, 0.413],
      [15, 0.562],
      [18, 0.688],
      [21, 0.776],
      [25, 0.811],
      [101, 4.408],
      [105, 4.448],
      [109, 4.527],
      [112, 4.655],
      [116, 4.79],
      [120, 4.85],
    ],
    notification: [
      [4, 0.09],
      [7, 0.226],
      [10, 0.364],
      [13, 0.547],
      [17, 0.792],
      [24, 0.9985],
      [32, 1.189],
      [38, 1.3955],
      [45, 1.586],
      [50, 1.831],
      [54, 1.992],
      [58, 2.193],
      [63, 2.396],
      [70, 2.64],
    ],
    done: [
      [10, 0.257],
      [18, 0.43],
      [24, 0.56],
      [28, 0.797],
      [45, 1.25],
      [66, 1.575],
      [73, 1.846],
      [86, 2.12],
    ],
    error: [
      [4, 0.47],
      [7, 0.54],
      [9, 0.64],
      [12, 0.789],
      [15, 0.942],
      [19, 1.044],
      [24, 1.193],
      [116, 4.98],
      [121, 5.042],
      [125, 5.109],
      [128, 5.165],
      [131, 5.216],
      [134, 5.267],
      [137, 5.35],
    ],
    sleeping: [
      [7, 0.119],
      [22, 0.455],
      [33, 0.55],
      [53, 0.628],
      [199, 4.534],
      [216, 4.562],
      [226, 4.615],
      [234, 4.712],
      [242, 4.813],
    ],
  };
  const clocks = new Map();
  for (const { id } of base) {
    const clip = clips[id],
      entry = clips[`${id}-enter`],
      release = clips[`${id}-exit`];
    const start = entry?.frames ?? 0,
      end = start + clip.frames;
    const frameTime = (n) =>
      n < start
        ? n / entry.fps
        : (entry ? start / entry.fps : 0) +
          Math.min(n - start, clip.frames) / clip.fps +
          (n > end ? (n - end) / release.fps : 0);
    for (const k of beats[id] ?? []) k[0] = frameTime(k[0]);
    clocks.set(id, frameTime);
  }
  const catalog = fitTimeline(base, clips, beats);
  const still = {
    idle: 31,
    thinking: 78,
    working: 70,
    "waiting-permission": 48,
    notification: 32,
    done: 39,
    error: 63,
    sleeping: 94,
  };
  for (const take of catalog) {
    take.frameTime = clocks.get(take.id);
    take.poster = take.frameTime(still[take.id]);
  }
  return catalog;
}
