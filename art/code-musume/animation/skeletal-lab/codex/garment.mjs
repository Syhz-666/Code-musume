// The v1.20 actor remains the sole source of motion. Coordinates are model
// pixels, with y down from the hair and y=729 at the standing sole.
export const sides = [
  [".r", -1],
  [".l", 1],
];
export const mix = (a, b, u) => a + (b - a) * u;
export function smooth(a, b, t) {
  const q = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return q * q * (3 - 2 * q);
}
export const lerp = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u)];
// The four views have a common material landmark on the lower knot.
// In model coordinates, positive x here means away from the centreline.
const sleeves = [
  ["fall", [53, 109, 321, 943], 265, 153, 130, 791],
  ["gather", [466, 68, 686, 958], 627, 109, 530, 797],
  ["typing", [819, 117, 1062, 948], 1007, 163, 894, 799],
  ["wave", [1192, 68, 1479, 960], 1415, 176, 1274, 811],
];
const sleeveParts = [...sleeves.map(([name], i) => [i, name]), [2, "flap"]];
// Reuse only the narrow rolled edge of the previous cuff. Its inked
// curve goes in front of the wrist; the lining continues behind it.
function openingUV(u, v, lip) {
  const x = mix(1011, 1160, u);
  const d = Math.min(1, Math.abs(x - 1086) / 58);
  const elbow = 100 + 80 * Math.sqrt(1 - d * d);
  return [x, mix(10, lip ? 50 + (x - 1085) * 0.14 : elbow, v)];
}
const sizes = {
  gown: [1536, 1024],
  armlets: [2172, 724],
  sleeves: [1536, 1024],
  veils: [1774, 887],
  limbs: [1024, 1536],
};
// Follow the curved edge of the bell underneath the crossed forearm.
const bellEdge = [
  [892, 272],
  [900, 279],
  [904, 285],
  [914, 292],
  [930, 296],
  [942, 296],
  [956, 293],
  [973, 285],
  [989, 273],
  [1005, 258],
  [1011, 246],
  [1019, 255],
  [1033, 237],
  [1044, 218],
  [1057, 213],
];
const flapEdge = [
  [889, 277],
  [901, 276],
  [905, 267],
  [913, 260],
  [927, 252],
  [944, 244],
  [965, 234],
  [981, 223],
  [996, 211],
  [1008, 198],
  [1018, 185],
  [1025, 184],
  [1048, 188],
];
export const cuts = [
  ["underlay", "gown", [1210, 120, 1455, 358], 1, 1],
  ["train", "gown", [94, 825, 977, 1009], 1, 1],
  ["lining", "gown", [967, 60, 1457, 459], 1, 1],
  ["jewel", "gown", [1124, 760, 1302, 970], 1, 1],
  [
    "garter",
    "gown",
    [1124, 760, 1302, 892],
    24,
    10,
    (u, t) => [
      mix(1124, 1302, u),
      mix(760, 813 + 40 * (1 - smooth(0.115, 0.275, Math.abs(u - 0.5))), t),
    ],
  ],
  // Both surfaces share the actual painted opening. A heel cannot
  // contain the front flower, even in an exploded view of the layers.
  ...sides.flatMap(([side, sign]) => {
    const rect = sign < 0 ? [1093, 500, 1206, 710] : [1206, 500, 1321, 710];
    const center = sign < 0 ? 1152 : 1260;
    return ["heel", "shoe"].map((part) => [
      part + side,
      "gown",
      rect,
      64,
      3,
      (u, t) => {
        const x = mix(rect[0], rect[2], u);
        const d = Math.abs(x - center);
        const edge = 597 + 9 * smooth(0, 20, d) - 8 * smooth(22, 29, d) - 56 * smooth(29, 35, d);
        return [x, part === "heel" ? mix(rect[1], edge + 1, t) : mix(edge, rect[3], t)];
      },
    ]);
  }),
  ...sides.map(([side]) => ["shoulder" + side, "limbs", [635, 435, 840, 646], 14, 30]),
  [
    "gown",
    "gown",
    [94, 30, 977, 1009],
    12,
    94,
    (u, t) => [mix(94, 956 + 21 * smooth(0.76, 0.85, t), u), mix(30, 1009, t)],
  ],
];
for (const [side] of sides) {
  const opening = [1011, 10, 1160, 180];
  cuts.push(
    ["sleeve" + side, "veils", opening, 20, 24, (u, v) => openingUV(u, v, false)],
    [
      "armlet" + side,
      "sleeves",
      [892, 117, 1057, 296],
      bellEdge.length - 1,
      16,
      (u, t) => {
        const [x, y] = bellEdge[Math.round(u * (bellEdge.length - 1))];
        return [x, mix(117, y, t)];
      },
    ],
    ...sleeves.map(([name, rect]) => [name + side, "sleeves", rect, 16, 56]),
    [
      "flap" + side,
      "sleeves",
      [889, 117, 1048, 277],
      flapEdge.length - 1,
      18,
      (u, t) => {
        const [x, y] = flapEdge[Math.round(u * (flapEdge.length - 1))];
        return [x, mix(117, y, t)];
      },
    ],
    ["rim" + side, "veils", opening, 20, 8, (u, v) => openingUV(u, v, true)],
    ["drop" + side, "armlets", [1887, 141, 1996, 567], 1, 1],
    // The top oval depicts the empty cuff. Keep the front rim and the
    // raised diamond, so the visible bracelet wraps around the wrist.
    [
      "cuff" + side,
      "armlets",
      [1444, 290, 1705, 426],
      32,
      3,
      (u, t) => {
        const d = Math.abs(2 * u - 1);
        const rim = 316 - 21 * d * d - 8 * (1 - smooth(0, 0.07, d));
        return [mix(1444, 1705, u), mix(rim, 426, t)];
      },
    ],
  );
}
// Expose only the wrist through the opening. Keep the original indices
// referenced by the shared deformation tracks.
function fitExposedArms(skin, edge = 747) {
  for (const [id, group] of Object.entries(skin)) {
    if (!/^fore\.[rl]/.test(id)) continue;
    const mesh = group[id],
      faces = mesh.triangles;
    mesh.triangles = [];
    for (let i = 0; i < faces.length; i += 3) {
      const face = faces.slice(i, i + 3);
      if (face.every((j) => mesh.uvs[j * 2 + 1] * mesh.height >= edge))
        mesh.triangles.push(...face);
    }
  }
}
// One continuous drawing crosses the thigh, shin and instep. Only its
// top and bottom registration differ across the three rig meshes.
const legSections = [
  [910, 474],
  [1164, 558],
  [1484, 669],
  [1548, 708],
];
export const footInset = 20;
function fitSlitLegs(skeleton, skin, fitting) {
  // Convert model-space landmarks back to each influence's rest space.
  // Keep the original weights, IK targets, animations and shared leg joins.
  const rest = new Map([[null, [0, 0, 0]]]);
  for (const b of skeleton.bones) {
    const [x, y, angle] = rest.get(b.parent);
    const c = Math.cos(angle),
      r = Math.sin(angle);
    rest.set(b.id, [
      x + c * b.x - r * b.y,
      y + r * b.x + c * b.y,
      angle + (b.rotation * Math.PI) / 180,
    ]);
  }
  for (const [side, s] of sides) {
    for (const part of ["thigh", "shin", "instep"]) {
      const id = part + side,
        mesh = skin[id][id];
      for (let i = 0; i < mesh.weights.length; i++) {
        const u = mesh.uvs[i * 2] * mesh.width,
          v = mesh.uvs[i * 2 + 1] * mesh.height;
        let j = 1;
        while (j < legSections.length - 1 && v > legSections[j][0]) j++;
        const a = legSections[j - 1],
          b = legSections[j],
          t = (v - a[0]) / (b[0] - a[0]);
        const row = mix(a[1], b[1], t);
        const px = 335 + ((u - (s < 0 ? 190 : 439.5)) / 249.5 - 0.5) * 256;
        // Register the widest part of the instep at the vamp, not down
        // inside the toe box. Both meshes sample the same row at the ankle.
        const instep = smooth(638, 676, row);
        // Include the rounded end of the drawing on the last mesh row.
        // The common instep originally stopped before the last toe pixels.
        const py =
          mix(1375 + (row - 708) / 0.219, 1380 + (row - 688) / 0.282, instep) +
          26 * smooth(691, 708, row);
        const thigh = fitting ? smooth(562, 474, row) : 0;
        const x =
            s * (40 - footInset + 5 * smooth(670, 535, row) + 5 * thigh) +
            (px - 335) * mix(0.219 + 0.022 * thigh, fitting ? 0.256 : 0.267, smooth(655, 684, row)),
          y = 729 - row + 45 * thigh;
        mesh.uvs[2 * i] = px / sizes.limbs[0];
        mesh.uvs[2 * i + 1] = py / sizes.limbs[1];
        for (const influence of mesh.weights[i]) {
          const [ox, oy, r] = rest.get(influence[0]);
          influence[1] = Math.cos(r) * (x - ox) + Math.sin(r) * (y - oy);
          influence[2] = Math.cos(r) * (y - oy) - Math.sin(r) * (x - ox);
        }
      }
      [mesh.width, mesh.height] = sizes.limbs;
      mesh.path = "codex-limbs";
    }
  }
}
export function installGarment(data, images, pattern = null) {
  const { skeleton } = data,
    skin = skeleton.skins[0].attachments;
  data.images["codex-gown"] = images.gown;
  data.images["codex-armlets"] = images.armlets;
  data.images["codex-sleeves"] = images.sleeves;
  data.images["codex-veils"] = images.veils;
  data.images["codex-limbs"] = images.limbs;
  fitExposedArms(skin, pattern?.forearmEdge);
  fitSlitLegs(skeleton, skin, pattern);
  for (const slot of skeleton.slots) {
    if (/^(top$|shorts$|toe\.)/.test(slot.id)) slot.attachment = null;
  }
  const before = new Map();
  const custom = [];
  for (const [name, page, rect, w, h, uv] of pattern?.cuts ?? cuts) {
    const id = "cx." + name;
    const [width, height] = sizes[page];
    const vertices = [],
      uvs = [],
      triangles = [];
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const u = i / w,
          t = j / h;
        const [x, y] = uv ? uv(u, t) : [mix(rect[0], rect[2], u), mix(rect[1], rect[3], t)];
        vertices.push(0, 0);
        uvs.push(x / width, y / height);
        const v = j * (w + 1) + i;
        if (i < w && j < h) triangles.push(v, v + 1, v + w + 2, v, v + w + 2, v + w + 1);
      }
    skin[id] = {
      [id]: {
        type: "mesh",
        name: id,
        path: "codex-" + page,
        width,
        height,
        vertices,
        uvs,
        triangles,
        hull: 0,
        edges: [],
        color: [1, 1, 1, 1],
      },
    };
    const first = /^(lining|train|heel\.[rl])$/.test(name)
      ? "thigh.r"
      : /^(cuff|drop)/.test(name)
        ? "end"
        : name === "shoe.r" || /^(armlet|fall|gather|typing|wave|sleeve|rim|flap)/.test(name)
          ? "head-face"
          : "upper.r";
    if (!before.has(first)) before.set(first, []);
    const collection = pattern ? custom : before.get(first);
    collection.push({
      id,
      name: id,
      bone: "root",
      attachment: id,
      color: [1, 1, 1, 1],
      dark: null,
      blend: "normal",
      hidden: false,
    });
  }
  if (pattern) {
    skeleton.slots = pattern.order(skeleton.slots, custom);
    return;
  }
  const locks = skeleton.slots.filter((v) => v.id.startsWith("temple."));
  const order = skeleton.slots
    .filter((v) => !locks.includes(v))
    .flatMap((s) => [...(before.get(s.id) ?? []), s]);
  // The front instep emerges through the slit; the other toes remain
  // beneath the hem. Keep the whole foot below any passing long sleeve.
  const foot = ["instep.r", "cx.jewel", "cx.shoe.r"].map((id) => order.find((s) => s.id === id));
  const layers = order.filter((s) => !foot.includes(s));
  layers.splice(layers.findIndex((s) => s.id === "cx.gown") + 1, 0, ...foot);
  // Only the last part of the forearm emerges in front of the hanging
  // sleeve. Sandwich its cut between the fabric and the narrow rim.
  const wrists = layers.filter((v) => /^fore\.[rl]/.test(v.id));
  // When the arms point forward, the short sleeve comes towards us
  // through the oval opening, in front of the long fabric at the elbow.
  const dressed = layers
    .filter((v) => !wrists.includes(v) && !/^upper\.[rl]|^cx\.typing\./.test(v.id))
    .flatMap((v) => {
      const side = v.id.slice(-2);
      if (v.id.startsWith("cx.sleeve."))
        return [layers.find((p) => p.id === "cx.typing" + side), v];
      if (v.id.startsWith("cx.rim."))
        return [...wrists.filter((w) => w.id.startsWith("fore" + side)), v];
      return [v];
    });
  skeleton.slots = dressed.concat(before.get("end"), locks);
}

// Sample the two suspension points on the original motion, in the reference
// clock. Only two spring offsets per arm are cached. Scrubbing and slow
// playback must produce the same settling motion as forward playback.
function clothMotion(actor, catalog) {
  const clips = new Map();
  const previous = actor.animation,
    time = actor.time;
  for (const spec of catalog) {
    const count = Math.ceil(spec.total * 30),
      dt = spec.total / count;
    actor.play(spec.id, { loop: false, mix: 0 });
    const knots = [];
    let last = 0;
    for (let frame = 0; frame <= count; frame++) {
      const t = frame * dt,
        motion = spec.rigTime(t);
      actor.update(motion - last);
      last = motion;
      knots.push(
        sides.map(([side, s]) => {
          const e = actor.bone("forearm" + side),
            w = actor.bone("wrist" + side);
          return s * mix(e.x, w.x, 0.38);
        }),
      );
    }
    const tracks = sides.map((_, j) => {
      let mid = knots[0][j],
        tip = mid,
        v = 0,
        u = 0;
      return knots.map((k) => {
        const x = k[j];
        // The top responds to the elbow first, the hem has more inertia.
        v += (280 * (x - mid) - 25 * v) * dt;
        mid += v * dt;
        u += (105 * (mid - tip) - 13 * u) * dt;
        tip += u * dt;
        return [11 * Math.tanh((mid - x) / 16), 25 * Math.tanh((tip - x) / 30)];
      });
    });
    clips.set(spec.id, { spec, tracks, count, dt });
  }
  actor.play(previous ?? "idle", { loop: false, mix: 0 });
  if (previous) actor.update(time);
  else {
    // makePlayer measures the neutral throat for the interrupt duration
    // from the setup pose, before any costume-specific lift is applied.
    actor.skeleton.setToSetupPose();
    actor.skeleton.updateWorldTransform();
  }
  function sample() {
    const { spec, tracks, count, dt } = clips.get(actor.animation);
    const t = spec.seconds(actor.time),
      phase = t - spec.enter,
      frame = t / dt;
    let weight = smooth(0, 0.21, t) * smooth(spec.total, spec.total - 0.23, t);
    if (spec.enter && !spec.once)
      weight *= smooth(0, 0.22, Math.abs(phase)) * smooth(0, 0.22, Math.abs(phase - spec.hold));
    const i = Math.min(count - 1, Math.floor(frame));
    return tracks.map((track) => lerp(track[i], track[i + 1], frame - i).map((x) => x * weight));
  }
  return mixDrape(actor, sample);
}
export function mixDrape(actor, sample) {
  // The shared player cues both sides of a handoff before consuming dt.
  // Use its mix weight for the two hem samples, including an interrupted
  // lift whose outgoing and incoming times belong to the same animation.
  let origin = null;
  const play = actor.play.bind(actor);
  actor.play = (id, options) => {
    origin = options?.mix > 0 ? { from: sample(), elapsed: 0, duration: options.mix } : null;
    play(id, options);
  };
  return (dt) => {
    const target = sample();
    if (!origin) return target;
    origin.elapsed += dt;
    if (origin.elapsed >= origin.duration) {
      origin = null;
      return target;
    }
    const f = origin.elapsed / origin.duration;
    return target.map((row, i) => row.map((to, j) => mix(origin.from[i][j], to, f)));
  };
}
// Coordinate the wrist opening and the gravity-driven hanging fabric
// separately. The elbow can rotate past horizontal without flipping the hem.
function sleeve(panels, side, s, upper, E, W, fore, [middle, tip]) {
  const length = Math.hypot(E[0] - W[0], E[1] - W[1]);
  const outward = s * (W[0] - E[0]);
  const fall = Math.cos(fore);
  const open = mix(14, 20.5, smooth(38, 73, length));
  const reach = lerp(W, E, open / length);
  const ax = s * upper[0],
    ex = s * E[0],
    wx = s * reach[0];
  const inward = smooth(0, -42, outward) * smooth(1, 0.76, fall);
  const up = smooth(0.68, -0.2, fall);
  const wave = up * smooth(0, 34, outward);
  const typing = smooth(69, 57, length) * inward;
  const gather = inward * (1 - typing);
  const lifted = wave + gather + typing;
  const weights = [1 - lifted, gather, typing, wave];
  const dominant = Math.max(...weights);
  const c = Math.cos(fore),
    r = Math.sin(fore);
  // A skin-side band backs the folded sleeve when the lifted forearm
  // turns the decorative face inwards.
  const band = panels.get("armlet" + side);
  for (let i = 0; i < band.pixel.length; i += 2) {
    const u = band.pixel[i],
      v = band.pixel[i + 1];
    const factor = smooth(178, 274, v);
    const width = (1007 - u) * 0.4;
    const local = width + (ex - ax - 22) * factor;
    band.points[i] = upper[0] + s * local;
    band.points[i + 1] = 729 - (upper[1] + (v - 163) * 0.4);
  }
  band.slot.deform = band.points;
  band.slot.color[3] = smooth(0.05, 0.5, gather);
  for (const part of ["sleeve", "rim"]) {
    const piece = panels.get(part + side);
    for (let i = 0; i < piece.pixel.length; i += 2) {
      const v = (piece.pixel[i + 1] - 26) / 154;
      const x = s * (piece.pixel[i] - 1086) * mix(0.39, 0.135 + 0.16 * typing, smooth(0.16, 1, v));
      const y = -(length - open + 3) * v + 5 * smooth(0.48, 1, v) * (x / 16) ** 2;
      piece.points[i] = reach[0] + x * c + y * r;
      piece.points[i + 1] = 729 - (reach[1] - x * r + y * c);
    }
    piece.slot.deform = piece.points;
  }
  // Keep the embroidery round through a change of view. All views share
  // the same knot target, even as the wrist moves across the body.
  const chin = smooth(0.15, -0.76, fall);
  const kneeX = ax + 53;
  const knotX =
    mix(kneeX, ex + 6 - 6 * chin, gather) +
    typing * (ex + 9 - kneeX) +
    wave * (0.51 * wx + 0.49 * ex + 48 - kneeX) +
    tip;
  const knotY =
    mix(upper[1] + 261, E[1] + 190 - 31 * chin, gather) +
    typing * (E[1] + 188 - upper[1] - 261) +
    wave * (E[1] + 192 - upper[1] - 261);
  // The flap above the oval and the fabric below it share the same
  // coordinates. The foreshortened elbow is sandwiched between the two.
  for (const [index, name] of sleeveParts) {
    const [, , bx, by, kx, ky] = sleeves[index];
    const { slot, pixel, points } = panels.get(name + side);
    const gathered = index === 1;
    const scale = gathered ? 0.358 : index === 2 ? 0.378 : 0.397;
    const top = gathered ? Math.min(E[1] - 23, reach[1] + 9) : upper[1];
    const pos = gathered ? mix(wx, ex, 0.12 + 0.21 * (1 - chin)) : ax;
    const endY = knotY - (ky - 540) * scale;
    const start = by + 40;
    const stretch = (endY - top - 40 * scale) / (540 - start);
    for (let i = 0; i < pixel.length; i += 2) {
      const x = pixel[i],
        y = pixel[i + 1];
      const lower = smooth(277, 558, y);
      const seam = smooth(by + 32, by + 159, y);
      let surface = pos + (bx - x) * scale;
      let depth = top + (y - by) * scale;
      if (index === 3 && x < 1375) {
        const spread = Math.max(20, wx - ax - 16);
        surface = ax + 16 + ((1375 - x) * spread) / 168;
      } else if (index === 0) {
        surface += seam * Math.max(-21, Math.min(23, wx - ax - 36));
      } else if (gathered) {
        surface += seam * (ex - pos - 26);
      } else if (index === 2) {
        const center = mix(wx, ex, 0.45) - ax - 17;
        surface += mix(center * smooth(188, 258, y), ex - ax - 20, smooth(257, 453, y));
      }
      if (y > start)
        depth = y < 540 ? top + 40 * scale + (y - start) * stretch : knotY + (y - ky) * scale;
      if (index === 2) {
        depth +=
          smooth(193, 258, y) *
          smooth(462, 284, y) *
          Math.max(-5, Math.min(20, reach[1] - top - 32));
      }
      if (index === 3) {
        depth +=
          smooth(1375, 1207, x) *
          smooth(74, -38, depth - top) *
          Math.max(-14, Math.min(54, reach[1] - top + 44));
      }
      const pull = index === 3 ? smooth(190, 495, y) * wave * 23 : 0;
      points[i] = s * mix(surface + middle * seam + pull, knotX + (kx - x) * scale, lower);
      points[i + 1] = 729 - depth;
    }
    slot.deform = points;
    slot.color[3] = smooth(0.38, 1, weights[index] / dominant);
  }
}
export function fabricPanels(actor, pattern) {
  const root = actor.skeleton.bones[0];
  const bone = (id) => {
    const b = actor.bone(id);
    return [b.x - root.worldX, 729 - b.y + root.worldY];
  };
  const panels = new Map();
  for (const [name] of pattern) {
    const slot = actor.skeleton.slots.find((v) => v.data.id === "cx." + name);
    const mesh = actor.skeleton.slotAttachment(slot);
    const pixel = Float32Array.from(mesh.uvs, (v, i) => v * (i % 2 ? mesh.height : mesh.width));
    panels.set(name, { slot, mesh, pixel, points: new Float32Array(pixel.length) });
  }
  // A rigid sprite uses its real material coordinates. Even cut lines at
  // the instep and the thigh trim follow the texture without distortion.
  function place(name, anchor, px, py, scale, angle = 0, mirror = 1, opacity = 1, shift = null) {
    const { slot, pixel, points } = panels.get(name);
    const c = Math.cos(angle) * scale,
      r = Math.sin(angle) * scale;
    for (let i = 0; i < pixel.length; i += 2) {
      const x = (pixel[i] - px) * mirror,
        y = pixel[i + 1] - py;
      const delta = shift?.(pixel[i + 1]);
      const dx = delta?.[0] ?? 0,
        dy = delta?.[1] ?? 0;
      points[i] = anchor[0] + x * c + y * r + dx;
      points[i + 1] = 729 - (anchor[1] - x * r + y * c + dy);
    }
    slot.color[3] = opacity;
    slot.deform = points;
  }
  return { bone, panels, place };
}
export function dress(actor, catalog) {
  const sway = clothMotion(actor, catalog);
  const { bone, panels, place } = fabricPanels(actor, cuts);
  function fit(dt = 0) {
    const offsets = sway(dt);
    const hip = bone("hips"),
      chest = bone("chest"),
      neck = bone("neck");
    const foot = bone("ankle.r"),
      knee = bone("shin.r");
    place("underlay", [-31, 490], 1360, 270, 0.25, -1.27);
    place("train", [7, 725], 514, 1002, 0.412, 0, -1);
    // The rear skirt must extend behind both sides of the slit, including
    // the moving upper edge of the garter, even on a contrasting desktop.
    place("lining", [-14, 726], 1212, 449, 0.65);
    place("jewel", [foot[0] + footInset - 0.4, foot[1] - 48], 1213, 794, 0.151);
    place("garter", [knee[0] + 1, knee[1] - 61], 1213, 792, 0.286, -0.183);
    for (const [side, s] of sides) {
      const sole = bone("sole" + side),
        instep = bone("instep" + side);
      const roll = Math.atan2(sole[0] - instep[0], sole[1] - instep[1]);
      const inset = s * footInset;
      const anchor = [sole[0] - inset * Math.cos(roll), sole[1] + inset * Math.sin(roll)];
      for (const part of ["heel", "shoe"])
        place(part + side, anchor, s < 0 ? 1151 : 1261, 701, 0.354, roll);
    }
    // One uniform dress scale. Breath is taken up on the plain areas of
    // fabric. Both waist knots and the entire hem keep their drawn shapes.
    const collar = [neck[0], neck[1] - 312],
      front = [chest[0], chest[1] - 380],
      belt = [hip[0], hip[1] - 500];
    place("gown", [0, 714], 514, 1002, 0.448, 0, 1, 1, (row) => {
      if (row < 265) return lerp(collar, front, smooth(109, 151, row));
      if (row < 560) return lerp(front, belt, smooth(265, 301, row));
      return lerp(belt, [7, -14], smooth(560, 809, row));
    });
    for (const [side, s] of sides) {
      const S = bone("arm" + side),
        E = bone("forearm" + side),
        W = bone("wrist" + side),
        P = bone("palm" + side);
      const along = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
      const wrap = (r) => Math.atan2(Math.sin(r), Math.cos(r));
      const angle = along(S, E),
        fore = along(E, W);
      const band = lerp(S, E, 0.36);
      const { slot, pixel, points } = panels.get("shoulder" + side);
      for (let i = 0; i < pixel.length; i += 2) {
        const u = pixel[i],
          v = pixel[i + 1],
          t = smooth(451, 670, v);
        const x = (u - 739) * mix(0.292, 0.219, smooth(545, 645, v)) * s,
          y = (v - 628) * 0.292;
        const shoulderX = neck[0] + s * (19 + (u - 682) * 0.31);
        const shoulderY = neck[1] - 11 + (v - 450) * 0.28;
        const armX = band[0] + x * Math.cos(angle) + y * Math.sin(angle);
        const armY = band[1] - x * Math.sin(angle) + y * Math.cos(angle);
        points[i] = mix(shoulderX, armX, t);
        points[i + 1] = 729 - mix(shoulderY, armY, t);
      }
      slot.deform = points;
      const motion = offsets[s < 0 ? 0 : 1];
      const cuff = lerp(W, E, 6 / Math.hypot(E[0] - W[0], E[1] - W[1]));
      const roll = fore + 0.35 * wrap(along(W, P) - fore);
      place("cuff" + side, cuff, 1574, 344, 0.139, roll, -s);
      place(
        "drop" + side,
        [cuff[0] + s * 11 * Math.cos(roll), cuff[1] - s * 11 * Math.sin(roll)],
        1939,
        180,
        0.072,
        s * (0.085 + motion[0] * 0.033),
        -s,
      );
      sleeve(panels, side, s, lerp(S, E, 0.415), E, W, fore, motion);
    }
  }
  const update = actor.update.bind(actor);
  actor.update = (dt) => {
    update(dt);
    fit(dt);
  };
  fit();
  return actor;
}
