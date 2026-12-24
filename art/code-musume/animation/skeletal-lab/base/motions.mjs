import { animateFace, motion, smooth } from "./acting.mjs";
import { animateHands, releaseMap } from "./hands.mjs";
import { reaching } from "./reach.mjs";
// All numbers are seconds or degrees. A take contains a continuous entrance,
// an exactly periodic hold and the release, or a complete one-shot.
export const catalog = [
  ["idle", "陪着你", "轻呼吸、眨眼与发梢回落", 0, 243 / 24, 0, 1.79],
  ["thinking", "思考中", "右手托下巴，略微偏头", 60 / 48, 120 / 24, 30 / 60, 2.3],
  ["working", "干活中", "双手在腰前交替敲击", 36 / 48, 88 / 24, 30 / 60, 1.33],
  ["waiting-permission", "等你处理", "左掌朝前举稳，等待回应", 37 / 44, 85 / 24, 24 / 48, 1.86],
  ["notification", "有个提醒", "左手两次小挥手后收回", 0, 66 / 24, 0, 1.16],
  ["done", "这轮好了", "轻轻点头，张嘴笑一拍", 0, 61 / 24, 0, 1.44],
  ["error", "这轮遇到问题", "右手放在胸前，垂眼担心", 33 / 24, 3.5, 33 / 60, 2.48],
  ["sleeping", "休息一会儿", "放松肩膀，闭眼浅眠", 17 / 24, 91 / 24, 17 / 48, 2.42],
].map(([id, label, description, enter, hold, exit, poster]) => ({
  id,
  label,
  description,
  enter,
  hold,
  exit,
  poster,
  total: enter + hold + exit,
  once: ["notification", "done"].includes(id),
}));

for (const spec of catalog) if (spec.enter) spec.releaseMap = releaseMap(spec);

export function makeMotion(spec, rig) {
  const { id, total: T } = spec;
  const { newAnimation, sides, shoulderTrack, elbowCurves } = rig;
  const loop = id === "working" || id === "sleeping" ? spec : undefined;
  const a = { ...newAnimation(id, +T.toFixed(9)), id };
  // Axial compensation is sampled from the same monotone cubic as the
  // shaft, not a second eased tween. The relative error is dimensionless.
  const project = (parent, child, keys) => {
    if (!keys || keys.every(([, v]) => v === 1)) return;
    motion(a, parent, "scalex", keys, loop);
    const undo = [];
    function split(t0, t1, v0, v1) {
      if (
        t1 - t0 > 0.00016 &&
        [0.25, 0.5, 0.75].some((f) => {
          const [v] = smooth(keys, t0 + (t1 - t0) * f, loop);
          return Math.abs(v * ((1 - f) / v0 + f / v1) - 1) > 0.000024;
        })
      ) {
        const t = (t0 + t1) / 2,
          [v] = smooth(keys, t, loop);
        split(t0, t, v0, v);
        split(t, t1, v, v1);
      } else undo.push({ time: t0, value: [1 / v0] });
    }
    for (let j = 1; j < keys.length; j++)
      split(keys[j - 1][0], keys[j][0], keys[j - 1][1], keys[j][1]);
    undo.push({ time: T, value: [1 / keys.at(-1)[1]] });
    a.bones[child] ??= {};
    a.bones[child].scalex = undo;
  };
  const posture = animateFace(spec, a, rig);
  for (const [k, s] of sides) {
    const { ca, upper, fore, wrist, length, reach, near, view } = reaching(spec, posture, s);
    for (const [name, points] of Object.entries({
      clavicle: ca,
      arm: upper,
      forearm: fore,
      elbowRim: fore,
      wrist,
      carpus: wrist,
      bend: fore,
      inside: fore,
    })) {
      const f = s * (name === "bend" || name === "inside" || name === "carpus" ? 0.5 : 1);
      motion(
        a,
        name + k,
        "rotate",
        points.map(([t, v]) => [t, v * f]),
        loop,
      );
    }
    project("arm" + k, "upperDepth" + k, length);
    project("forearm" + k, "depth" + k, reach);
    if (near)
      motion(
        a,
        "palm" + k,
        "scale",
        near.map(([t, v]) => [t, v, v]),
        loop,
      );
    shoulderTrack(a, k, s);
    elbowCurves(a, k, s);
    if (view) animateHands(spec, a, k, s, view);
  }
  return a;
}
