import { angles, library, uv, views } from "./hand-library.mjs";
import {
  action,
  clamp,
  digits,
  lengths,
  lerp,
  poses,
  rad,
  skeleton,
  smooth,
} from "./hand-model.mjs";
import { keyBeats, keyPhase } from "./keyboard.mjs";

const squared = (x) => x * x;
const id = (k, i, j) => digits[i] + (j + 1) + k;
function projected(pose, s) {
  const hand = skeleton(pose),
    chains = [];
  for (const [i, { pts }] of hand.chains.entries()) {
    const parts = [];
    let angle = 0,
      scale = 1;
    for (let j = 0; j < 3; j++) {
      const [u, v] = pts[j],
        [x, y] = pts[j + 1];
      const abs = Math.atan2(s * (x - u), y - v) / rad;
      const len = lengths[i][j];
      const f = Math.hypot(x - u, y - v) / len;
      let rotation = abs - angle;
      while (rotation > 180) rotation -= 360;
      while (rotation < -180) rotation += 360;
      parts.push({
        x: j ? lengths[i][j - 1] : v - 7,
        y: j ? 0 : s * u,
        lerp: f / scale,
        rotation,
        len,
      });
      scale = f;
      angle = abs;
    }
    chains.push(parts);
  }
  return chains;
}
export function fingerRig(k, s, { newBone, doc }) {
  // A uniform scale at a joint is factored back out of the next segment.
  // Its endpoint is the actual projected endpoint, with no inherited shear.
  for (const [i, line] of projected(poses.rest, s).entries())
    for (const [j, b] of line.entries()) {
      const name = id(k, i, j),
        parent = j === 0 ? "palm" + k : id(k, i, j - 1);
      doc.bones.push(
        newBone({
          id: name,
          name,
          parent,
          x: b.x,
          y: b.y,
          rotation: b.rotation,
          length: b.len,
          scaleX: b.lerp,
          scaleY: b.lerp,
          color: [0.43, 0.78, 1, 1],
        }),
      );
    }
}
// Each angle is bound to the SAME chains. A phalanx contribution samples
// its centre line, with a radial residual in palm space. Thus perspective
// foreshortens the length without also narrowing the finger.
function influences(u, v, chains, k, s) {
  if (v < 0.001) return [["wrist" + k, 0, s * u, 1]];
  const w = smooth(1, 12, v);
  if (v <= 6)
    return [
      ["wrist" + k, v, s * u, 1 - w],
      ["palm" + k, v - 7, s * u, w],
    ].filter((p) => p[3] > 0);
  const options = [];
  for (const [i, { pts }] of chains.entries()) {
    for (let j = 0; j < 3; j++) {
      const [x, y] = pts[j],
        [a, b] = pts[j + 1];
      const t = clamp(
        ((u - x) * (a - x) + (v - y) * (b - y)) / Math.max(0.001, squared(a - x) + squared(b - y)),
      );
      const px = lerp(x, a, t),
        py = lerp(y, b, t),
        d = squared(u - px) + squared(v - py);
      options.push({ i, j, px, py, d, t });
    }
  }
  options.sort((a, b) => a.d - b.d);
  const sig = lerp(44, 14, smooth(11, 33, v)),
    direct = smooth(6, 22, v) * 0.923;
  const near = options.slice(0, 5);
  const scores = near.map((g) => Math.exp((near[0].d - g.d) / sig));
  const sum = scores.reduce((a, b) => a + b);
  let a = u,
    b = v;
  const inf = near.map(({ i, j, t, px, py }, n) => {
    const weight = (direct * scores[n]) / sum;
    a -= weight * px;
    b -= weight * py;
    return [id(k, i, j), t * lengths[i][j], 0, weight];
  });
  const x = b / (1 - direct),
    y = (s * a) / (1 - direct);
  if (w < 1) inf.push(["wrist" + k, x, y, (1 - direct) * (1 - w)]);
  inf.push(["palm" + k, x - 7, y, (1 - direct) * w]);
  return inf.filter((p) => p[3] > 1e-11);
}
const geom = (i, j) => {
  const v = j === 0 ? 0 : j === 1 ? 2 : 2 + (j - 1) * 2;
  const r = smooth(0, 12, v);
  return [lerp(lerp(-48, 50, i / 22) * 0.306, lerp(-30.6, 30.6, i / 22), r), v];
};
export function bindHands({ sides, skin, doc, mesh, zones }) {
  zones.hands = [];
  for (const [k, s] of sides) {
    const slot = "hand" + k;
    zones.hands.push(slot);
    for (const item of library) {
      if (
        (s === 1 && ["chin", "heart"].includes(item.name)) ||
        (s === -1 && ["open", "wave"].includes(item.name))
      )
        continue;
      const attachment = item.id + k;
      mesh(
        attachment,
        "palm" + k,
        [
          [0, 0],
          [22, 0],
          [22, 27],
          [0, 27],
        ],
        () => ({ ["palm" + k]: 1 }),
        1,
        {
          path: "hands",
          position: () => [166, 474],
          uv: (i, j) => uv(item, ...geom(i, j)),
        },
      );
      const block = skin.attachments[attachment][attachment],
        { chains } = skeleton(item.pose);
      // UV inverse is affine even after the narrower wrist has been mapped.
      const [u0, v0] = uv(item, 0, 0),
        [u1, v1] = uv(item, 1, 1);
      block.weights = block.weights.map((_, i) =>
        influences(
          (block.uvs[2 * i] - u0) / (u1 - u0),
          (block.uvs[2 * i + 1] - v0) / (v1 - v0),
          chains,
          k,
          s,
        ),
      );
      if (slot !== attachment) {
        skin.attachments[slot][attachment] = block;
        delete skin.attachments[attachment];
        doc.slots.pop();
      }
    }
  }
}
function windowOf(spec, name) {
  const enter = spec.enter,
    back = enter + spec.hold,
    x = spec.exit;
  // The fingers start to turn as the hand clears the cuff, not on state
  // entry. Release the supporting fingers before unfolding the elbow.
  return (
    {
      wave: [0.157, 0.698, 1.819, 2.398],
      open: [0.259, 0.604, back + 0.093, back + 0.39],
      chin: [0.823, 1.119, back + 0.108, back + 0.349],
      heart: [0.414, 1.035, back + 0.101, back + 0.454],
      keys: [0.321, 0.603, back + 0.058, back + 0.343],
    }[name] || [0, enter, back, back + x]
  );
}
// Pair the same opening of the fingers on the way up and down. The
// normalized gesture runs forward on [p,q] and backward on [r,x].
// This also pairs the discrete hand drawings at the blend midpoint.
export function releaseMap(spec) {
  const { id, enter: E, hold: H, total: T } = spec,
    F = E + H;
  if (!E) return;
  // The eyelids retrace the measured 24 Hz closure at 48 Hz on waking.
  if (id === "sleeping")
    return [
      [0, F + 16 / 48],
      [16 / 24, F],
      [E, F],
    ];
  const name = { thinking: "chin", working: "keys", "waiting-permission": "open", error: "heart" }[
    id
  ];
  const [p, q, r, x] = windowOf(spec, name);
  return [
    [0, T],
    [p, x],
    [q, r],
    [E, F],
  ];
}
const progress = (t, [p, q, r, s]) => smooth(p, q, t) * smooth(s, r, t);
export function gesture(spec, name, s, t) {
  const range = windowOf(spec, name),
    amount = progress(t, range);
  const pose = action(name, amount);
  const { enter: E, hold: H } = spec;
  const f = clamp((t - E) / H);
  if (name === "keys") {
    const phase = keyPhase(spec, t) * 16 * Math.PI + (s === 1 ? Math.PI : 0);
    const gain = smooth(range[1] - 0.027, E, t) * smooth(range[2] + 0.027, E + H, t);
    const accent = Math.sin(phase * 0.5 + 1.04);
    // Alternating hands, with the index and middle leading the other
    // fingers. A key press starts at the knuckle and closes the distal arcs.
    for (let i = 0; i < 5; i++) {
      const beat = Math.sin(phase + [2.68, 1.05, -0.41, 0.13, 2.16][i]) * gain;
      if (i === 4) {
        pose[6][1] += beat * 1.42;
        pose[6][2] += 0.43 * beat;
        continue;
      }
      // As the finger lands the knuckle flexes, the last two joints
      // extend a little. An identical rotation on all three joints
      // would retract the fingertip on the downward stroke.
      const press = beat * [0.13, 0.33, 0.695 - 0.35 * accent, 0.755 + 0.29 * accent][i];
      pose[i + 2][1] += 4.56 * press;
      pose[i + 2][2] -= 15.31 * press;
      pose[i + 2][3] -= 12.26 * press;
    }
  }
  if (name === "open" || name === "wave") {
    const beat = name === "wave" ? Math.sin((t - 0.826) * 7.53) : Math.sin(2 * Math.PI * f);
    // Let the palm follow the wrist with a slight lag. Most rotation
    // happens before full extension and relaxes on the return.
    const roll = smooth(0.72, 0.985, amount);
    pose[0] += (name === "wave" ? 5.82 : 1.4) * beat * roll;
    pose[1] += (name === "wave" ? 2.17 : 0.91) * beat * roll;
    for (let i = 0; i < 4; i++) {
      pose[i + 2][0] += (1.56 - i) * 0.86 * beat * amount;
      pose[i + 2][1] += (1.96 - 0.33 * i) * beat * amount;
    }
  }
  if (name === "chin" || name === "heart") {
    const shift = Math.sin(2 * Math.PI * f) * amount;
    pose[6][2] += shift * (name === "chin" ? 0.63 : 1.4);
    if (name === "chin") {
      for (let i = 0; i < 3; i++) pose[i + 2][1] += (1.4 - i * 0.28) * shift;
    }
  }
  return pose;
}
function inverse(x) {
  let a = 0,
    b = 1;
  for (let j = 0; j < 24; j++) {
    const c = (a + b) * 0.5;
    if (smooth(0, 1, c) < x) a = c;
    else b = c;
  }
  return (a + b) * 0.5;
}
export function animateHands(spec, a, k, s, view) {
  const name = spec.id === "notification" ? "wave" : view;
  const [p, q, r, x] = windowOf(spec, name),
    { enter: E, hold: H, total: T } = spec;
  const path = views[name],
    slots = [[0, "hand"]];
  for (let i = 1; i < path.length; i++) {
    const t = inverse((path[i - 1] + path[i]) / 2);
    slots.push([lerp(p, q, t), angles(name, path[i])], [lerp(x, r, t), angles(name, path[i - 1])]);
  }
  a.slots["hand" + k] = {
    attachment: slots.sort((a, b) => a[0] - b[0]).map(([time, n]) => ({ time, name: n + k })),
  };
  const times = new Set([0, E, E + H, T, p, q, r, x]);
  if (name === "keys") {
    for (const [t] of keyBeats(spec)) times.add(t);
    // Finger bones are linear between samples. Resolve the common
    // periodic derivative without shifting any of the 16 accents.
    for (const d of [1 / 240, 1 / 120, 1 / 60, 1 / 40]) {
      times.add(E + d);
      times.add(E + H - d);
    }
  }
  for (const [a, b, n] of [
    [p, q, 32],
    [r, x, 32],
    [E || q, E ? E + H : r, name === "keys" ? 80 : 24],
  ])
    for (let j = 1; j < n; j++) times.add(lerp(a, b, j / n));
  // At an edge-on phalanx even a slow hand roll can rotate the
  // projected axis quickly. Subdivide only those intervals whose
  // reconstructed 2D chain deviates from its true perspective.
  const cache = new Map();
  const at = (t) => {
    if (!cache.has(t)) cache.set(t, projected(gesture(spec, name, s, t), s));
    return cache.get(t);
  };
  const shortest = (v, w) => v + (((w - v + 540) % 360) - 180);
  function split(t0, t1, depth = 0) {
    if (depth >= 10 || t1 - t0 < 1e-6) return;
    const t = (t0 + t1) / 2;
    const from = at(t0),
      to = at(t1),
      goal = skeleton(gesture(spec, name, s, t)).chains;
    let error = 0;
    for (let i = 0; i < 5; i++) {
      let x = (from[i][0].x + to[i][0].x) * 0.5 + 7,
        y = (from[i][0].y + to[i][0].y) * 0.5 * s;
      let theta = 0,
        scale = 1;
      for (let j = 0; j < 3; j++) {
        const l = from[i][j],
          r = to[i][j],
          end = goal[i].pts[j + 1];
        const angle = shortest(l.rotation, r.rotation);
        theta += (l.rotation + angle) * 0.5 * rad;
        scale *= (l.lerp + r.lerp) * 0.5;
        x += Math.cos(theta) * scale * l.len;
        y += Math.sin(theta) * scale * l.len * s;
        error = Math.max(error, Math.hypot(y - end[0], x - end[1]));
      }
    }
    if (error > 0.014) {
      times.add(t);
      split(t0, t, depth + 1);
      split(t, t1, depth + 1);
    }
  }
  const sorted = Array.from(times).sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) split(sorted[i - 1], sorted[i]);
  const setup = projected(poses.rest, s);
  const prev = new Map();
  for (const time of [...new Set([...times].map((t) => +t.toFixed(9)))].sort((a, b) => a - b)) {
    const fingers = projected(gesture(spec, name, s, time), s);
    for (const [i, line] of fingers.entries())
      for (const [j, g] of line.entries()) {
        const key = id(k, i, j),
          base = setup[i][j];
        a.bones[key] ??= { rotate: [], scale: [] };
        const b = a.bones[key];
        let turn = g.rotation - base.rotation;
        const held = prev.get(key) || 0;
        while (turn - held > 180) turn -= 360;
        while (turn - held < -180) turn += 360;
        b.rotate.push({ time, value: [turn] });
        prev.set(key, turn);
        const shrink = g.lerp / base.lerp;
        b.scale.push({ time, value: [shrink, shrink] });
        if (!j) {
          b.translate ??= [];
          b.translate.push({ time, value: [g.x - base.x, g.y - base.y] });
        }
      }
  }
}
