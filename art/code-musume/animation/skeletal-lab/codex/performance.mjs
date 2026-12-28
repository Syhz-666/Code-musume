const lidChannel =
  /^(arc-out|arc-crest|arc-in|lid|lower|lash-depth|wing|glint|canthus|fan|flick|crease|crease-glow)\./;

// Retarget the existing lid, lash and highlight keys together. A single
// stretch of the old blink also stretches its opening and misses the
// time spent fully closed. Mark the four beats separately on the source
// clock (60 Hz review frames), then convert each to the rig's own time.
function fittingEyes(clip, catalog) {
  const thinking = clip("thinking");
  const waiting = clip("waiting-permission");
  const working = clip("working");
  const clock = (take) => catalog.find((x) => x.id === take.name).rigTime;
  const frame = (take, n) => clock(take)(n / 60);
  function lids(take, update) {
    for (const group of ["bones", "slots"])
      for (const [id, track] of Object.entries(take[group])) {
        if (!lidChannel.test(id)) continue;
        for (const [prop, keys] of Object.entries(track))
          track[prop] = update(keys, waiting[group][id][prop], group, id, prop).sort(
            (a, b) => a.time - b.time,
          );
      }
  }

  // Both ends of the typing loop land *inside* the same long blink.
  // The original shared typing take only squints. Finish that movement
  // with the fully closed arc from the raised-palm take, on both sides.
  lids(working, (keys, source) => {
    const shut = source.find((k) => k.time === 2.293).value;
    const left = keys.filter(
      (k) => k.time < 0.53 || k.time > 4.598 || (k.time >= 1.25 && k.time <= 3.79),
    );
    const add = (n, sourceTime) => {
      const value = sourceTime === null ? shut : keys.find((k) => k.time === sourceTime).value;
      left.push({ time: frame(working, n), value });
    };
    for (const [start, full, release, end] of [
      [76, 80, 91, 95],
      [264, 268, 276, 280],
    ]) {
      add(start, 0.53);
      add(full - 1.6, 0.56);
      add(full - 0.55, 0.586);
      add(full, null);
      add(release, null);
      add(release + 0.65, 0.619);
      add(release + 1.95, 0.668);
      add(end, 0.738);
    }
    return left;
  });

  function blink(take, knots, gestures) {
    const [first, closed, release, end] = knots;
    const cuts = gestures.map((window) => window.map((n) => frame(take, n)));
    lids(take, (keys) => {
      const result = keys.filter(
        ({ time }) =>
          (time <= first || time >= end) && !cuts.some(([lo, , , hi]) => lo <= time && time <= hi),
      );
      for (const gesture of gestures) {
        for (const k of keys) {
          if (k.time < first || k.time > end) continue;
          const i = k.time < closed ? 0 : k.time < release ? 1 : 2;
          const t = (k.time - knots[i]) / (knots[i + 1] - knots[i]);
          result.push({ ...k, time: frame(take, gesture[i] + t * (gesture[i + 1] - gesture[i])) });
        }
      }
      return result;
    });

    // An interrupted lift can put the closing lids of the release right
    // on top of the opening lids of the lift. Finish that blink once.
    // Only the copy played for this cut omits the overlapping closure.
    const [, shut, , open] = gestures[0];
    const [lo, , , hi] = cuts.at(-1);
    const withoutClosure = (tracks) => {
      const copy = { ...tracks };
      for (const [id, track] of Object.entries(tracks)) {
        if (!lidChannel.test(id)) continue;
        copy[id] = {};
        for (const [prop, keys] of Object.entries(track))
          copy[id][prop] = keys.filter((k) => k.time <= lo || k.time >= hi);
      }
      return copy;
    };
    const spec = catalog.find((s) => s.id === take.name);
    spec.finishBlink = (t) => {
      if (t * 60 < shut - 1 || t * 60 >= open) return;
      return { ...take, bones: withoutClosure(take.bones), slots: withoutClosure(take.slots) };
    };
  }
  blink(
    thinking,
    [4.591, 4.93, 5.214, 5.65],
    [
      [93, 100, 104, 110],
      [342, 345, 347, 351],
    ],
  );
  blink(
    waiting,
    [1.858, 2.19, 2.346, 2.647],
    [
      [25, 28.6, 33.4, 37],
      [134.45, 138.1, 142.5, 149],
      [215, 218.5, 226.6, 230],
      [298, 300.4, 302.5, 305],
    ],
  );

  // The eyes no longer blink in the middle of the chin hold. Remove
  // the look down that had been concealed by those closed eyelids.
  for (const side of [".l", ".r"]) {
    for (const [take, from, to] of [
      [thinking, 4.591, 5.65],
      [waiting, 1.858, 2.647],
    ]) {
      const eye = take.bones["iris" + side];
      const keep = eye.translate.filter((k) => k.time <= from || k.time >= to);
      const start = keep.find((k) => k.time === from);
      start.curve = [1 / 3, 0, 2 / 3, 1, 1 / 3, 0, 2 / 3, 1];
      eye.translate = keep;
    }
  }

  if (!catalog.some((s) => s.id === "sleeping")) return;
  const idle = clip("idle"),
    sleep = clip("sleeping");
  // The first blink closes onto a downturned arc. The second stops
  // partway, showing the bottom of the iris. Reuse those exact poses
  // from the lowering lids of the sleep take, before retiming sleep.
  const rests = [
    [164, 0.071],
    [166, 0.201],
    [166.85, 0.333],
    [167.6, 0.475],
    [168, 0.548],
    [171.8, 0.548],
    [173.1, 0.333],
    [174.35, 0.292],
    [176, 0.071],
    [326, 0.071],
    [328, 0.131],
    [330.15, 0.328],
    [333, 0.367],
    [334, 0.367],
    [335, 0.201],
    [336, 0.071],
  ];
  lids(idle, (keys, _, group, id, prop) => {
    const poses = sleep[group][id][prop];
    return keys
      .filter(({ time }) => time < 2.65 || time === 4.44 || time === 6.18 || time > 8.102)
      .concat(
        rests.map(([n, source]) => ({
          time: frame(idle, n),
          value: poses.find((k) => k.time === source).value,
        })),
      );
  });

  // Drowsiness settles more slowly than a blink. Keep the soft arc
  // through the entire breath. The return uses the reverse eye poses.
  const sleepTime = catalog.find((s) => s.id === sleep.name).seconds;
  lids(sleep, (keys) =>
    keys.map((k) => {
      const n = sleepTime(k.time) * 60;
      const delay = n < 90 ? 17 * Math.sin((Math.PI * n) / 90) ** 2 * (n / 90) : 0;
      return delay ? { ...k, time: frame(sleep, n + delay) } : k;
    }),
  );
  // In the Codex atlas the troubled look develops without blinking.
  // Keep the half-lowered lids and remove only the two homewear dips.
  lids(clip("error"), (keys) =>
    keys.filter(({ time }) => time !== 0.418 && (time <= 5.177 || time >= 5.275)),
  );
  // The eyes follow the nod and brighten again when the smile opens.
  const done = clip("done");
  lids(done, (keys) =>
    keys.map((k) => {
      const u = Math.max(0, Math.min(1, (k.time - 0.43) / 0.38));
      const weight = 0.8 - 0.72 * u * u * (3 - 2 * u);
      return { ...k, value: k.value.map((v, j) => keys[0].value[j] * (1 - weight) + v * weight) };
    }),
  );
}

// Direction, depth of the nod and the recovery from it have different
// beats in this take. Author the turn about the neck, keeping the chin
// attached. Body keys use the same atlas clock as the face and dress.
function fittingPoses(clip, catalog, bones) {
  function gesture(take, bone, channel, keys, index = 0) {
    const joint = take.bones[bone];
    const track = joint[channel],
      neutral = track[0].value;
    const { rigTime } = catalog.find((s) => s.id === take.name);
    const points = [
      [0, neutral[index]],
      ...keys.map(([n, v]) => [rigTime(n / 60), v]),
      [take.duration, neutral[index]],
    ];
    // Monotone cubics stop at a reversal, not at every drawing.
    const slopes = points.slice(1).map(([t, v], i) => (v - points[i][1]) / (t - points[i][0]));
    const speed = points.map((_, i) => {
      const a = slopes[i - 1],
        b = slopes[i];
      return a * b > 0 ? (2 * a * b) / (a + b) : 0;
    });
    joint[channel] = points.map(([time, position], i) => {
      const value = [...neutral];
      value[index] = position;
      if (!slopes[i]) return { time, value };
      const curve = value.flatMap((_, j) =>
        j === index
          ? [1 / 3, speed[i] / (3 * slopes[i]), 2 / 3, 1 - speed[i + 1] / (3 * slopes[i])]
          : [1 / 3, 0, 2 / 3, 1],
      );
      return { time, value, curve };
    });
  }
  const idle = clip("idle"),
    done = clip("done"),
    error = clip("error");
  // The smile disappears before she raises her hand. Hold the worried
  // expression through the lowering gesture, then relax near the end.
  const face = catalog.find((spec) => spec.id === error.name);
  for (const tracks of [error.bones, error.slots])
    for (const [id, track] of Object.entries(tracks)) {
      if (!/^(smile|corners|jaw|lip-rim|lip-edge|lip-line|inner-lip)$/.test(id)) continue;
      for (const keys of Object.values(track))
        for (const k of keys) {
          const n = face.seconds(k.time) * 60;
          if (n > 0 && n < 96) k.time = face.rigTime((n * (n / 96) ** 2) / 60);
          else if (n > 269 && n < 300)
            k.time = face.rigTime((300 - 31 * ((300 - n) / 31) ** 3) / 60);
        }
    }
  // A slightly lowered gaze travels with the hand toward the centre.
  for (const side of [".l", ".r"]) {
    const keys = error.bones["iris" + side].translate;
    const settle = keys.find((k) => k.time === face.rigTime(face.enter));
    const position = keys.findIndex((k) => k.time === face.rigTime(face.enter + face.hold));
    const drift = (n, x, y) => ({
      ...settle,
      time: face.rigTime(n / 60),
      value: [settle.value[0] + x, settle.value[1] + y],
    });
    keys.splice(
      position,
      0,
      drift(147, -0.64, -1.4),
      drift(192, -0.8, -1.5),
      drift(226, -0.2, -0.32),
    );
  }
  // Follow the two shallow breaths of the Codex standing take. Its
  // first eyelid closure coincides with a high, relaxed shoulder.
  gesture(
    idle,
    "hips",
    "translate",
    [
      [46, 1.7],
      [118, 7.9],
      [148, 7.5],
      [174, 5.8],
      [217, 1.6],
      [264, -2.4],
      [301, 0],
      [359, 5.6],
      [386, 5.3],
      [438, -0.5],
      [478, -1.1],
      [523, 2],
      [564, 1.4],
      [597, 0],
    ],
    1,
  );
  // A short bow to screen left, then a small counter-tilt as she
  // straightens. The smile continues while the shoulders settle.
  gesture(
    done,
    "hips",
    "translate",
    [
      [2, 0],
      [13, -18],
      [21, -16.5],
      [32, -9],
      [51, 7],
      [67, 8],
      [92, -1],
      [121, -11],
      [143, -16.5],
      [155, -16.7],
      [169, 0],
    ],
    1,
  );
  gesture(done, "neck", "rotate", [
    [2, -5.67],
    [13, -0.25],
    [22, -0.35],
    [39, -2.9],
    [56, -7.4],
    [83, -9.6],
    [118, -9.1],
    [149, -8.2],
    [168, -5.67],
  ]);
  gesture(done, "neck", "scalex", [
    [2, 1.01],
    [14, 0.91],
    [23, 0.93],
    [46, 1.025],
    [75, 1.036],
    [125, 1.015],
    [153, 0.98],
    [168, 1.01],
  ]);
  gesture(done, "head", "rotate", [
    [2, 8.89],
    [13, 11.5],
    [23, 11.7],
    [38, 10.3],
    [57, 8.4],
    [88, 6.9],
    [115, 6.6],
    [150, 6.8],
    [168, 8.89],
  ]);
  const sleep = clip("sleeping");
  // Both hands open slightly on the inhale. They hang nearer the
  // waist as the nod finishes or the eyes close. Swing at the shoulder,
  // keeping the existing elbow, cuff, wrist and finger articulation.
  const swing = (take, keys) => {
    gesture(take, "arm.l", "rotate", keys);
    gesture(
      take,
      "arm.r",
      "rotate",
      keys.map(([n, angle]) => [n, -angle]),
    );
  };
  swing(idle, [
    [42, 6.1],
    [120, 9.9],
    [147, 9.3],
    [187, 6],
    [248, 2.9],
    [286, 3.4],
    [344, 8.6],
    [389, 8.2],
    [451, 4.4],
    [483, 4.1],
    [541, 6.8],
    [592, 6.07],
  ]);
  swing(done, [
    [2, 6.07],
    [16, 6.9],
    [31, 3.7],
    [57, -3.4],
    [72, -3.3],
    [101, -1.6],
    [128, -2.8],
    [150, -3.5],
    [157, -3.2],
    [169, 6.07],
  ]);
  swing(sleep, [
    [12, 6],
    [38, 2],
    [76, -3.6],
    [90, -4.3],
    [131, -5.6],
    [201, -3.7],
    [241, -4.05],
    [267.5, -4.3],
    [279, -3.7],
    [298, 4.4],
    [310, 6.07],
  ]);
  // The small closed mouth relaxes as the eyelids sink.
  for (const k of sleep.bones.corners.translate) {
    const v = Math.min(1, Math.max(0, -k.value[1] / 2.43));
    k.value[1] -= 4.8 * v * v * (3 - 2 * v);
  }
  for (const k of sleep.bones.hips.translate) k.value[1] *= 0.43;
  // Share the vertical travel between the ribs and pelvis. The planted
  // foot constraint needs the projected leg length from these new hip
  // keys, otherwise a bow forces the knee sideways (base/posture.mjs).
  const thigh = bones.find((b) => b.name === "thigh.r"),
    shin = bones.find((b) => b.name === "shin.r");
  const bend = (shin.rotation * Math.PI) / 180;
  const along = thigh.length + shin.length * Math.cos(bend),
    across = shin.length * Math.sin(bend),
    reach = Math.hypot(along, across);
  for (const [take, lower] of [
    [idle, 0.44],
    [done, 0.62],
    [sleep, 0.65],
  ]) {
    const { hips, chest } = take.bones;
    const [x0, y0] = chest.translate[0].value;
    chest.translate = hips.translate.map(({ time, value: [, y], curve }) => ({
      time,
      value: [x0 + (1 - lower) * y, y0],
      curve: curve && [...curve.slice(4), 1 / 3, 0, 2 / 3, 1],
    }));
    for (const key of hips.translate) key.value[1] *= lower;
    for (const side of [".r", ".l"])
      take.bones["thigh" + side].scalex = hips.translate.map(({ time, value: [x, y], curve }) => ({
        time,
        value: [Math.sqrt((reach + y) ** 2 + x ** 2 - across ** 2) / along],
        curve: curve?.slice(4),
      }));
  }
  for (const [take, amount] of [
    [done, 0.32],
    [sleep, 0.6],
  ]) {
    const scale = take.bones.waist.scalex;
    const setup = scale[0].value[0];
    for (const k of scale) k.value[0] = setup + amount * (k.value[0] - setup);
  }
  for (const side of [".r", ".l"]) {
    const iris = done.bones["iris" + side];
    for (const k of iris.translate) {
      const open = Math.min(1, Math.max(0, (k.time - 0.54) / 0.36));
      k.value[1] *= 1 - 1.65 * open;
    }
  }
}

// Apply once to a private, unpacked v1.20 instance, before loading it.
// Retarget the costume's performance without a second rig or baked frames.
export function codexPerformance(data, fitting = null) {
  const { animations, skins } = data.skeleton;
  const skin = skins[0].attachments;
  const clip = (id) => animations.find((a) => a.name === id);
  const wave = clip("notification"),
    ask = clip("waiting-permission");
  const raise = data.catalog.find((s) => s.id === ask.name);
  const { enter, hold, total } = raise;
  const arm =
    /^(clavicle|fold|arm|upperDepth|deltoid|forearm|elbowRim|bend|inside|depth|carpus|wrist|palm|(?:thumb|index|middle|ring|little)[123])\.[lr]$/;
  const opposite = (id) => id.replace(/\.[lr](?=-|$)/, (s) => (s === ".l" ? ".r" : ".l"));
  const channels = (obj, fn) =>
    Object.fromEntries(Object.entries(obj).map(([id, keys]) => [id, fn(keys, id)]));
  // Waiting is an open hand beside the shoulder. Use the shared raise through
  // its first crest and unwind it through the same drawings on release.
  // A cut must retrace that stretch as well, including the wrist turn.
  raise.releaseMap = [
    [0, total],
    [enter, enter + hold],
  ];
  const peak = 0.792;
  const reverse = (curve) => curve?.map((_, i) => 1 - curve[i + 2 - 4 * Math.floor((i % 4) / 2)]);
  const stretch = (keys, prop) => {
    const up = keys.filter((k) => k.time <= peak + 1e-7);
    const result = up.map((k) => ({ ...k, time: (k.time * enter) / peak }));
    const discrete = prop === "attachment";
    for (let i = up.length - 1; i >= (discrete ? 1 : 0); i--) {
      const time = total - ((total - enter - hold) * up[i].time) / peak;
      if (discrete) result.push({ time, name: up[i - 1].name });
      else result.push({ ...up[i], time, curve: reverse(up[i - 1]?.curve) });
    }
    return result;
  };
  for (const [id, track] of Object.entries(wave.bones)) {
    if (arm.test(id) && id.endsWith(".l")) ask.bones[id] = channels(track, stretch);
  }
  for (const [id, track] of Object.entries(wave.slots)) {
    if (/^(upper|fore|hand)\.l/.test(id)) ask.slots[id] = channels(track, stretch);
  }
  for (const id of ["upper.l", "fore.l"])
    ask.deform.base[id] = channels(wave.deform.base[id], stretch);
  // Let the palm relax a little between the lift and the next request.
  for (const [name, factor] of [
    ["wrist.l", 1],
    ["carpus.l", 0.5],
  ]) {
    const keys = ask.bones[name].rotate;
    const i = keys.findIndex((p) => p.time >= enter - 1e-6);
    const base = keys[i].value[0];
    keys.splice(
      i + 1,
      0,
      ...[
        [0.23, -3],
        [0.53, -1.5],
        [0.82, -3.4],
      ].map(([u, v]) => ({
        time: enter + u * hold,
        value: [base + factor * v],
        curve: [0.333, 0, 0.667, 1],
      })),
    );
    keys[i].curve = [0.333, 0, 0.667, 1];
  }
  // Mirror arm tracks in local space. Keep the asymmetric dress, hair,
  // face, torso and lower body in their original orientation.
  const mirrorTracks = (block, match, transform) => {
    const entries = Object.entries(block).filter(([id]) => match(id));
    for (const [id] of entries) delete block[id];
    for (const [id, track] of entries) block[opposite(id)] = transform(track, id);
  };
  mirrorTracks(
    wave.bones,
    (id) => arm.test(id),
    (track) =>
      channels(track, (keys, prop) =>
        keys.map((k) => ({
          ...k,
          value: k.value.map((v, i) =>
            prop === "rotate" || (prop === "translate" && i === 1) ? -v : v,
          ),
        })),
      ),
  );
  mirrorTracks(
    wave.slots,
    (id) => /^(upper|fore|hand)\.[lr]/.test(id),
    (track, id) => {
      if (id !== "hand.l") return track;
      return {
        attachment: track.attachment.map(({ time, name }) => {
          const target = opposite(name);
          if (!skin["hand.r"][target]) {
            const source = skin["hand.l"][name];
            skin["hand.r"][target] = {
              ...source,
              name: target,
              weights: source.weights.map((row) =>
                row.map(([bone, x, y, w]) => [opposite(bone), x, -y, w]),
              ),
            };
          }
          return { time, name: target };
        }),
      };
    },
  );
  // The two upper arms have different numbers of influences at the shoulder.
  // Match by vertex and local bone, never by a shared flattened array index.
  const deform = wave.deform.base;
  mirrorTracks(
    deform,
    (id) => /^(upper|fore)\.[lr]$/.test(id),
    (track, id) => {
      const to = opposite(id),
        weights = skin[id][id].weights;
      let offset = 0;
      const map = skin[to][to].weights.flatMap((row, j) => {
        const start = offset;
        offset += 2 * weights[j].length;
        return row.map(([bone]) => {
          const n = weights[j].findIndex(([from]) => opposite(from) === bone);
          return n < 0 ? -1 : start + 2 * n;
        });
      });
      return {
        [to]: track[id].map((k) => {
          const value = new Array(map.length * 2).fill(0);
          for (let j = 0; j < map.length; j++) {
            const index = map[j];
            if (index < 0) continue;
            value[2 * j] = k.value[index];
            value[2 * j + 1] = -k.value[index + 1];
          }
          return { ...k, value };
        }),
      };
    },
  );
  // Adjust the fitted silhouette once for all takes. Move the shoulder girdle
  // and face together so that the chin contact, eye line and fingers stay paired.
  for (const take of animations) {
    const constant = (...value) => [
      { time: 0, value },
      { time: take.duration, value },
    ];
    take.bones.chest.translate = constant(26, 0);
    // The neutral eye line in the atlas is nearly level. Recenter the
    // face around the lower neck while retaining the animated nod and tilt.
    const size = fitting ? 0.879 : 0.91;
    take.bones.head.scale = constant(size, size);
    take.bones.head.translate = constant(fitting ? -0.5 : 2, 4);
    if (fitting && take === ask) {
      // The Codex palm opens to the side. Its blink accompanies a small
      // nod, not the full sideways lean towards the homewear hand.
      for (const joint of [take.bones.neck, take.bones.head]) {
        const rest = joint.rotate[0].value[0];
        for (const k of joint.rotate) k.value[0] = rest + (k.value[0] - rest) * 0.44;
      }
    }
    for (const k of take.bones.head.rotate) k.value[0] -= 5;
    // Preserve the lip timing of the base take but match the smaller,
    // quieter expression in the thinking and typing references.
    if (take.name === "working" || take.name === "thinking") {
      const work = take.name === "working";
      const amount = work ? 3.41 : 0.66;
      const weight = (k) => Math.min(1, Math.max(0, k.value[1] / amount));
      const corners = take.bones.corners.translate;
      take.bones.smile.scalex = corners.map((k) => ({
        ...k,
        value: [1 - (work ? 0.6 : 0.32) * weight(k)],
        curve: k.curve?.slice(4, 8),
      }));
      for (const k of corners) k.value[1] = -(work ? 7.5 : 4.5) * weight(k);
    }
    for (const [s, sign] of [
      [".l", 1],
      [".r", -1],
    ]) {
      take.bones["clavicle" + s].translate = constant(0, 5 * sign);
      const active = Boolean(take.bones["arm" + s].scalex);
      const lower = take.bones["forearm" + s].rotate;
      const rest = (t) => {
        if (!active) return 1;
        const ease = (x) => Math.max(0, Math.min(1, x));
        const i = lower.findIndex((k) => k.time >= t);
        if (i <= 0) return 1;
        const a = lower[i - 1],
          b = lower[i];
        const angle = a.value[0] + ((b.value[0] - a.value[0]) * (t - a.time)) / (b.time - a.time);
        const u = ease(Math.abs(angle) / 80);
        return 1 - u * u * (3 - 2 * u);
      };
      // Lift the keyboard to the waist. Shortening is projected on the arm
      // axis and undone at the elbow so it cannot squash the forearm or hand.
      // In the two raised-palm shots the elbow projects nearer the
      // shoulder. Waiting shows the palm diagonally outside the hair.
      const waiting = take === ask && sign > 0;
      const waving = take === wave && sign < 0;
      const chestHand = fitting && take.name === "error" && sign < 0;
      const foreshorten = waiting ? 0.2 : waving ? 0.21 : take.name === "working" ? 0.195 : 0;
      const factor = (t) => 1 - foreshorten * (1 - rest(t)) - 0.12 * rest(t);
      for (const part of ["arm", "upperDepth"]) {
        take.bones[part + s] ??= {};
        const joint = take.bones[part + s];
        const keys = joint.scalex ?? constant(1);
        joint.scalex = keys.map((k) => ({
          ...k,
          value: [part === "arm" ? k.value[0] * factor(k.time) : k.value[0] / factor(k.time)],
        }));
      }
      // The relaxed arm shows the palm outside the drape. Leave the
      // original solver untouched at chin, chest and fingertip contacts.
      // Keep the elbow rim, inner crease and carpal joint on the same
      // arc as their parent. These offsets are local to the Codex copy.
      let arm = 0,
        forearm = 0,
        wrist = 0;
      if (waiting) {
        [arm, forearm, wrist] = fitting ? [-2, -17, -9] : [-8, -8, -12];
      } else if (fitting && take.name === "working") {
        // Leave a little daylight between the thumbs as the hands
        // come down. Counter-rotate at the elbow to keep the typing plane.
        arm = 3.8 * sign;
        forearm = -10.3 * sign - arm;
        wrist = -1.4 * sign;
      } else if (waving) {
        [arm, forearm, wrist] = fitting ? [2, -2, 3] : [0, 0, 6];
      } else if (chestHand) {
        // Rest the palm on the centre of the bodice, with the elbow
        // clear of the waist. Counter-turn at the cuff, not the fingers.
        [arm, forearm, wrist] = [-11.5, 13.5, -10];
      } else if (!fitting && take.name === "thinking" && sign < 0) {
        wrist = 14;
      }
      const pose = {
        arm,
        forearm,
        elbowRim: forearm,
        bend: forearm / 2,
        inside: forearm / 2,
        carpus: wrist / 2,
        wrist,
      };
      for (const [bone, delta] of [
        ["wrist", 9],
        ["carpus", 4.5],
        ["arm", -2.8],
        ["elbowRim", 14],
        ["bend", 7],
        ["inside", 7],
        ["forearm", 14],
      ]) {
        const joint = take.bones[bone + s];
        const adjust = pose[bone];
        joint.rotate = joint.rotate.map((k) => ({
          ...k,
          value: [k.value[0] + sign * delta * rest(k.time) + adjust * (1 - rest(k.time))],
        }));
      }
      if (fitting && (waiting || waving || take.name === "working")) {
        // At the desk the knuckles face the viewer. On the raised hand
        // gather the fingertips towards the middle one as the palm turns.
        // Only the base joints change; keep the individual keystrokes.
        const fingers = waiting
          ? { thumb1: -5, index1: -11, middle1: -4, ring1: 4, little1: 19 }
          : waving
            ? { thumb1: 4, index1: 6, middle1: 2, ring1: -3, little1: -10 }
            : { index1: -4 * sign, middle1: -8 * sign, ring1: -11 * sign, little1: -16 * sign };
        for (const [finger, bend] of Object.entries(fingers)) {
          const joint = take.bones[finger + s];
          joint.rotate = joint.rotate.map((k) => ({
            ...k,
            value: [k.value[0] + (1 - rest(k.time)) * bend],
          }));
        }
        const hand = take.bones["palm" + s];
        hand.scale = hand.scale.map((k) => ({
          ...k,
          value: [k.value[0], k.value[1] * (1 - (waiting ? 0.15 : 0.065) * (1 - rest(k.time)))],
        }));
      }
      // Shoulder seams differ slightly between the two painted sides. End the
      // gesture on the target side's own neutral crease.
      if (take === wave)
        for (const name of ["fold", "deltoid"]) {
          const track = take.bones[name + s].translate;
          const neutral = clip("idle").bones[name + s].translate[0].value;
          track[0].value = track.at(-1).value = neutral;
        }
    }
  }
  // Keep the shared homewear grip in the fitting. Only the archived
  // eight-take comparison used independently bent fingers at the chin.
  if (!fitting) {
    const thinking = clip("thinking").bones;
    for (const [finger, angle] of [
      ["thumb1", -24],
      ["thumb2", -15],
      ["index1", 7],
      ["index2", -13],
      ["index3", -16],
    ]) {
      for (const key of thinking[finger + ".r"].rotate) {
        const u = Math.max(0, Math.min(1, (key.time - 0.94) / 0.18, (6.49 - key.time) / 0.15));
        key.value[0] += angle * u * u * (3 - 2 * u);
      }
    }
  }
  // There are four small outward sweeps in the Codex atlas. Apply the
  // repeated motion to the right arm only. The head, free hand and face
  // keep playing once, as does the lift and final release.
  const finish = 1.586;
  const sweep = (keys) => {
    const start = keys.findIndex((k) => k.time === peak);
    const end = keys.findIndex((k) => k.time === finish);
    if (start < 0 || end <= start) return keys;
    const period = (finish - peak) / 4;
    const repeat = Array.from({ length: 4 }, (_, i) =>
      keys.slice(start, end).map((k) => ({
        ...k,
        time: peak + i * period + (k.time - peak) / 4,
      })),
    );
    return [...keys.slice(0, start), ...repeat.flat(), ...keys.slice(end)];
  };
  for (const [id, tracks] of Object.entries(wave.bones))
    if (arm.test(id) && id.endsWith(".r")) wave.bones[id] = channels(tracks, sweep);
  for (const id of ["upper.r", "fore.r"]) deform[id] = channels(deform[id], sweep);
  for (const key of wave.bones.head.rotate) {
    const u = Math.max(0, Math.min(1, (key.time - 0.15) / 0.52, (2.31 - key.time) / 0.56));
    key.value[0] += 5 * u * u * (3 - 2 * u);
  }
  // Relocate complete lid arcs, including the lash and highlight channels.
  // The pupils keep tracking the gaze while the lids cross them. Keep the
  // thinking hold open-eyed between the lift and the blink on release.
  function blinks(id, from, to, windows) {
    const take = clip(id);
    for (const block of [take.bones, take.slots])
      for (const [key, track] of Object.entries(block)) {
        if (!lidChannel.test(key)) continue;
        for (const [prop, keys] of Object.entries(track)) {
          const gesture = keys.filter((k) => k.time >= from && k.time <= to);
          if (gesture.length < 3) continue;
          const rest = keys.filter(
            (k) =>
              (k.time <= from || k.time >= to) &&
              !windows.some(([lo, hi]) => k.time >= lo && k.time <= hi),
          );
          for (const [lo, hi] of windows)
            for (const k of gesture)
              rest.push({ ...k, time: lo + ((hi - lo) * (k.time - from)) / (to - from) });
          track[prop] = rest.sort((a, b) => a.time - b.time);
        }
      }
  }
  if (!fitting) {
    blinks("idle", 3.207, 4.147, [[2.65, 3.02]]);
    blinks("idle", 7.178, 8.102, [[5.28, 5.72]]);
  }
  if (fitting) fittingEyes(clip, fitting);
  else {
    blinks("working", 0.53, 0.738, [[0.757, 0.948]]);
    blinks("thinking", 4.591, 5.65, [
      [1.18, 1.233],
      [6.258, 6.36],
    ]);
    blinks("waiting-permission", 1.858, 2.647, [
      [0.264, 0.478],
      [1.25, 1.76],
      [3.46, 3.98],
      [4.61, 4.778],
    ]);
  }
  // The Codex smile lasts after the nod. Keep the mouth open while the
  // head recovers, instead of slowing the entire upper body down.
  const done = clip("done");
  for (const k of done.bones.smile.scalex) k.value[0] = 1 + 5 * (k.value[0] - 1);
  const full = fitting?.some((s) => s.id === "done");
  if (full) fittingPoses(clip, fitting, data.skeleton.bones);
  for (const k of done.bones.jaw.translate) k.value[1] *= full ? 1.36 : 1.18;
  for (const block of [done.bones, done.slots])
    for (const [id, track] of Object.entries(block)) {
      if (!/^(smile|corners|jaw|lip-rim|lip-edge|lip-line|inner-lip)$/.test(id)) continue;
      for (const keys of Object.values(track))
        for (const k of keys) {
          const u = k.time,
            stop = 1.85,
            finish = full ? 2.365 : 2.39;
          if (u > 0.8)
            k.time =
              u <= stop
                ? 0.8 + ((u - 0.8) * (finish - 0.8)) / (stop - 0.8)
                : finish + ((u - stop) * (done.duration - finish)) / (done.duration - stop);
        }
    }
  return data;
}
