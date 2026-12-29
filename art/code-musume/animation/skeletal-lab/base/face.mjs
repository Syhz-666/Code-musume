import { sockets, toFeature, toHead, toSocket } from "./head-space.mjs";

// Native face rig. The iris and reflections move behind a live stencil.
// Camera-space Y points down in this file. All dimensions are bind units.
const PI = Math.PI,
  sin = Math.sin,
  cos = Math.cos,
  mix = (a, b, t) => a + (b - a) * t;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const row = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
// Cubic profile through measured corners and crests. Keep the outline
// monotonic in x, including the last few degrees before a full blink.
function interp(values, t) {
  const n = values.length - 1,
    p = clamp(t) * n,
    i = Math.min(n - 1, Math.floor(p)),
    u = p - i;
  const a = values[i],
    b = values[i + 1],
    da = (b - (values[i - 1] ?? 2 * a - b)) / 2,
    db = ((values[i + 2] ?? 2 * b - a) - a) / 2;
  return mix(a, b, u * u * (3 - 2 * u)) + (da * (1 - u) - db * u) * u * (1 - u);
}
export function faceBones({ bone: addBone, sides }) {
  // Register both ends, so the axes of the lid controls follow their artwork.
  // Iris coordinates already include the measured offset in the painting.
  const inSpace = (at) => (id, parent, x, y, tx, ty) =>
    addBone(id, parent, ...at(x, y), ...at(tx, ty));
  const bone = inSpace(toFeature);
  addBone("expression", "head", 166, 213, 181, 213);
  // Soft tissue displacements live below the sockets. A nod changes the
  // projection of the lower face without scaling the cranium or the eyes.
  addBone("bridge", "expression", 166, 236, 180, 236);
  addBone("jawline", "expression", 166, 279, 180, 279);
  for (const [k, s] of sides) {
    const {
      x,
      y,
      iris: [ix, iy],
    } = sockets[k];
    const eyeBone = inSpace((x, y) => toSocket(k, x, y));
    eyeBone("socket" + k, "expression", x, y, x + 13, y);
    eyeBone("lid" + k, "socket" + k, x, y - 16, x + 13, y - 16);
    eyeBone("lower" + k, "socket" + k, x, y + 16, x + 9, y + 16);
    // A blink has its own silhouette. Three quadratic controls drive the
    // outer corner, crest and inner corner on both aperture edges.
    for (const [tag, along] of [
      ["out", 22],
      ["crest", 0],
      ["in", -22],
    ])
      eyeBone("arc-" + tag + k, "socket" + k, x + s * along, y, x + s * along, y);
    eyeBone("lash-depth" + k, "socket" + k, x, y, x + 10, y);
    eyeBone("wing" + k, "socket" + k, x + s * 26, y, x + s * 31, y);
    bone("iris" + k, "socket" + k, ix, iy, ix + 8, iy);
    bone("pigment" + k, "iris" + k, ix, iy, ix + 6, iy);
    bone("glint" + k, "iris" + k, ix, iy, ix + 5, iy);
    bone("brow" + k, "expression", x, y - 55, x + 15, y - 55);
    addBone("malar" + k, "expression", 166 + s * 53, 245, 179 + s * 53, 245);
  }
  bone("smile", "expression", 169, 260, 185, 260);
  bone("corners", "smile", 169, 260, 181, 260);
  bone("jaw", "smile", 169, 260, 178, 260);
}
// Both layers sample the same deformation field. Keep a soft boundary
// below the eye aperture, and zero weight on the ear and side locks.
function lowerFace(x, y) {
  const [u, v] = toFeature(x, y);
  const d = Math.abs(u - 166);
  const jawline = ss(263 - 16 * ss(16, 46, d), 286 - 13 * ss(19, 54, d), v) * ss(79, 54, d);
  const bridge = ss(216, 235, v) * ss(264, 243, v) * ss(39, 12, d);
  const cheek = ss(230, 244, v) * ss(283, 261, v) * ss(21, 44, d) * ss(82, 62, d);
  const malar = cheek * (1 - jawline - bridge);
  return {
    head: 1 - jawline - bridge - malar,
    jawline,
    bridge,
    [u < 166 ? "malar.r" : "malar.l"]: malar,
  };
}
// The eyebrow crosses the fringe. Animate the original paint as a whole,
// allowing the tip to rise separately without a disconnected replacement.
export function frontWeights(x, y) {
  if (y > 193) return lowerFace(x, y);
  const k = x < 166 ? ".r" : ".l",
    d = x < 166 ? 131 - x : x - 184;
  const line = (x < 166 ? 159 : 149) + 0.008 * d * d;
  const w = ss(-7, 2, d) * ss(65, 44, d) * ss(15, 4, Math.abs(y - line));
  const crown = (1 - w) * (1 - ss(48, 148, y));
  return { head: 1 - w - crown, crown, ["brow" + k]: w };
}
export function bindFace({ mesh: createMesh, sides, skin, doc, local, newSlot }) {
  // Keep UVs in the original artwork. Only registration in the skeleton
  // changes. Use the same transform for the cornea and its moving stencil.
  const inSpace =
    (at) =>
    (id, parent, outline, weights, grid, opts = {}) =>
      createMesh(id, parent, outline, weights, grid, {
        ...opts,
        position: (x, y) => at(...(opts.position ? opts.position(x, y) : [x, y])),
      });
  const mesh = inSpace(toFeature);
  const painted = inSpace(toHead);
  painted(
    "face-base",
    "head",
    [
      [60, 154],
      [270, 154],
      [270, 289],
      [60, 289],
    ],
    lowerFace,
    5,
    { path: "visage", uv: (x, y) => [(x - 60) / 210, (y - 154) / 135] },
  );
  const ellipse = (id, parent, cx, cy, rx, ry, theta, u, v, ur, vr, opts = {}) => {
    const C = cos(theta),
      S = sin(theta),
      to = (x, y) => [cx + C * rx * x - S * ry * y, cy + S * rx * x + C * ry * y];
    const edge = row(48, (t) => to(cos(2 * PI * t), sin(2 * PI * t))).slice(0, -1);
    mesh(id, parent, edge, () => ({ [parent]: 1 }), 0, {
      path: "features",
      uv: (x, y) => [
        (u + (ur * ((x - cx) * C + (y - cy) * S)) / rx) / 1024,
        (v + (vr * ((y - cy) * C - (x - cx) * S)) / ry) / 1536,
      ],
      ...opts,
    });
  };
  for (const [k, s] of sides) {
    // t advances from the outer corner to the inner corner on either side.
    const eyeMesh = inSpace((x, y) => toSocket(k, x, y));
    const R = s < 0,
      base = "socket" + k,
      lid = "lid" + k,
      low = "lower" + k,
      iris = "iris" + k,
      shine = "glint" + k;
    const x = (t) => (R ? 82.31 + 55.87 * t : 242.13 - 55.19 * t);
    const upper = (t) =>
      (R ? 0.4 : 1.42) +
      interp(
        R
          ? [222.1, 212.9, 206.65, 203.1, 201.7, 201.14, 202.7, 205.4, 211.6]
          : [196.22, 189.6, 186.3, 185.64, 185.6, 187.0, 189.85, 194.2, 199.6],
        t,
      );
    // Smooth scleral outline with a near-vertical inner corner. Avoid
    // interpolating the last high-slope interval into the iris silhouette.
    const lower = (t) =>
      (R ? 0.4 - 0.35 * sin(PI * t) : 1.42 + 1.34 * sin(PI * t)) +
      (R
        ? 241.62 -
          47 * (0.56 - t) ** 2 -
          13.69 * Math.max(0, (t - 0.903) / 0.097) ** 2 -
          4.36 * (1 - t) ** 11 -
          1.68 * ss(0, 0.107, t) * ss(0.286, 0.11, t) -
          6.9 * t ** 16
        : 225.9 -
          46 * (0.578 - t) ** 2 -
          11.3 * Math.max(0, (t - 0.889) / 0.111) ** 2 -
          13.04 * (1 - t) ** 13 -
          5.88 * t ** 14);
    const close = (t) =>
      interp(
        R
          ? [231.1, 234.9, 236.4, 236.7, 235.8, 234.4, 232.3, 229.5, 225.5]
          : [214.5, 218.2, 220.3, 221.7, 221.6, 220.9, 219.1, 216.4, 212.9],
        t,
      );
    // Both edges meet on the same curved arc. The iris is never rescaled.
    const arc = (t, name, w) => {
      const u = clamp(t),
        p = 1 - u,
        f = 0.344;
      return {
        [name]: w,
        [base]: 1 - w - f,
        ["arc-out" + k]: f * p * p,
        ["arc-crest" + k]: 2 * f * p * u,
        ["arc-in" + k]: f * u * u,
      };
    };
    const up = (t, off = 0) => arc(t, lid, clamp((close(t) - upper(t) + off) / 68));
    const down = (t) => {
      const d = close(t) + 0.1 - lower(t),
        w = clamp(Math.abs(d) / (d > 0 ? 68 : 21));
      return arc(t, d > 0 ? lid : low, w);
    };
    const part = (t, y, w) =>
      Object.entries(w)
        .filter(([, v]) => v > 0)
        .map(([b, v]) => [b, ...local(b, ...toSocket(k, x(t), y)), v]);
    const blushX = R ? 114 : 217,
      blushY = R ? 249.6 : 232;
    mesh(
      "cheek" + k,
      base,
      [
        [blushX - 23, blushY - 15],
        [blushX + 23, blushY - 15],
        [blushX + 23, blushY + 15],
        [blushX - 23, blushY + 15],
      ],
      () => ({ ["malar" + k]: 1 }),
      0,
      {
        path: "blush",
        color: [1, 1, 1, 0.018],
        uv: (u, v) => [(u - blushX) / 46 + 0.5, (v - blushY) / 30 + 0.5],
      },
    );
    const id = "aperture" + k;
    skin.attachments[id] = {
      [id]: {
        name: id,
        type: "clipping",
        end: "canopy" + k,
        convex: false,
        inverse: false,
        color: [0.32, 0.68, 1, 1],
        vertices: [],
        weights: [
          ...row(48, (t) => part(t, upper(t), up(t))),
          ...row(48, (t) => part(t, lower(t), down(t))).reverse(),
        ],
      },
    };
    doc.slots.push(newSlot({ name: id, id, bone: base, attachment: id }));
    const ox = x(0.5),
      {
        y: oy,
        iris: [ix, iy],
      } = sockets[k];
    eyeMesh(
      "sclera" + k,
      base,
      [
        [ox - 36, oy - 30],
        [ox + 36, oy - 30],
        [ox + 36, oy + 30],
        [ox - 36, oy + 30],
      ],
      () => ({ [base]: 1 }),
      0,
      {
        path: "features",
        color: [1, 0.987, 0.978, 1],
        uv: (X, Y) => [(289 + 2.5 * (X - ox)) / 1024, (500 + 2.08 * (Y - oy)) / 1536],
      },
    );
    eyeMesh(
      "sclera-shade" + k,
      base,
      [
        [0, 0],
        [36, 0],
        [36, 2],
        [0, 2],
      ],
      (i, j) => up(i / 36),
      1,
      {
        path: "lid-shadow",
        position: (i, j) => [
          x(i / 36),
          upper(i / 36) + (j / 2) * (3 + 12.7 * (1 - i / 36) ** 0.81),
        ],
        uv: (i, j) => [0.01 + (0.98 * i) / 36, 0.01 + (0.98 * j) / 2],
      },
    );
    // A symmetric disk keeps the pupil pivot fixed. The dark-to-light
    // transition foreshortens inside it as the eyes turn, with no scaling
    // of the silhouette, corneal reflections or visible whites.
    const rx = R ? 17.67 : 18.63,
      ry = 22.43,
      angle = R ? -0.175 : 0.032;
    const C = cos(angle),
      S = sin(angle);
    const disk = (i, j) => {
      const u = i / 8 - 1,
        v = j / 8 - 1;
      return [u * Math.sqrt(1 - (v * v) / 2), v * Math.sqrt(1 - (u * u) / 2)];
    };
    mesh(
      "pupil" + k,
      iris,
      [
        [0, 0],
        [16, 0],
        [16, 16],
        [0, 16],
      ],
      (i, j) => {
        const w = ss(0.94, 0.5, Math.hypot(...disk(i, j)));
        return { [iris]: 1 - w, ["pigment" + k]: w };
      },
      1,
      {
        path: "iris-field",
        uv: (i, j) => {
          const [u, v] = disk(i, j);
          return [(512 + 508 * u) / 1024, (768 + 762 * v) / 1536];
        },
        position: (i, j) => {
          const [u, v] = disk(i, j);
          return [ix + C * rx * u - S * ry * v, iy + S * rx * u + C * ry * v];
        },
      },
    );
    ellipse("reflection" + k, iris, ix, iy, rx, ry, angle, 512, 768, 508, 762, {
      path: "iris-glaze",
    });
    const gleam = (name, X, Y, r, h) =>
      ellipse(name + k, shine, X, Y, r, h, -0.55, 249, 973, 36, 35);
    gleam(
      "catchlight",
      ix + (R ? 5.74 : -10.54),
      iy - (R ? 10.45 : 9.44),
      R ? 3.25 : 3.08,
      R ? 3.31 : 2.86,
    );
    gleam("rimlight", ix + s * 12.44, iy + 13.98, 0.98, 0.95);
    gleam("spark", ix - s * 14.51, iy + 11.21, 0.88, 0.79);
    // Velvet upper lash follows the lid. Tip and inner corner remain tapered.
    const ribbon = (name, n, m, points, weights, uv, color = [1, 1, 1, 1], path = "features") =>
      eyeMesh(
        name + k,
        base,
        [
          [0, 0],
          [n, 0],
          [n, m],
          [0, m],
        ],
        (i, j) => weights(i / n, j / m),
        1,
        {
          path,
          color,
          uv: (i, j) => {
            const [a, b] = uv(i / n, j / m);
            return path === "features" ? [a / 1024, b / 1536] : [a, b];
          },
          position: (i, j) => points(i / n, j / m),
        },
      );
    ribbon(
      "canopy",
      30,
      1,
      (t, v) => [x(t), upper(t) + v * (0.15 + 6.85 * (1 - t))],
      (t) => up(t),
      () => [245, 250],
      [0.91, 0.88, 0.83, 0.24],
    );
    // A short warm side stroke rolls down the outer corner and tapers
    // into the cheek. The crest is occluded by the lash above it.
    const cornerY = (t) => (R ? 218.91 + 16.3 * t : 194.42 + 18.27 * t);
    const cornerX = (t) => (R ? 85.77 + 0.38 * t + 9.85 * t ** 2.05 : 241.49 - 5.96 * t * t);
    const cornea = (t, v) => [
      cornerX(t) + s * (v - 0.5) * (0.06 + (R ? 9.14 : 8.07) * (1 - t) ** (R ? 0.78 : 0.95)),
      cornerY(t) - (R ? 6.7 : 2.44) * (1 - v) * (1 - t) ** 3,
    ];
    ribbon(
      "canthus",
      19,
      3,
      cornea,
      (t, v) => arc(0.037 * t, lid, (R ? 9.6 : 17.65) / 68),
      (t, v) => [0.005 + 0.85 * t, 0.03 + 0.93 * v],
      undefined,
      "corner-ink",
    );
    // Continuous band across the canthus. The last fifth of the parameter
    // tapers past the painted corner, it cannot detach or create a square tip.
    const span = (t) => (t - 0.18) / 0.82;
    const sweep = (t, v, shut) => {
      const u = span(t),
        d = clamp(1 + u / 0.2195122),
        end = u < 0;
      const W = shut
        ? [4.86, 8.07, 8.43, 8.39, 8.31, 7.67, 6.83, 6.03, 1.13]
        : [8.78, 10.32, 9.88, 9.95, 9.71, 9.45, 8.22, 5.38, 1.34];
      const boundary = shut ? 1.008 : (R ? 1.018 : 1.023) + 0.041 * (1 - u);
      const thick = boundary * interp(W, u) * (end ? 0.004 + 0.996 * d ** 1.62 : 1);
      const start = shut ? close(u) : upper(u);
      const lift = end
        ? shut
          ? (R ? 1.33 : -1.27) * (1 - d)
          : mix(R ? 1.91 : -1.4, 3.53, d) * (1 - d) ** 1.11
        : 0;
      const inner = !shut && R ? ss(0.47, 0.72, u) * ss(0.99, 0.84, u) : 0;
      return start + lift + thick * (v - (shut ? 0.512 : 0.56)) - 1.58 * inner * v;
    };
    // Round the join between the tail and the steep outer lash. A sharp
    // change of tangent there used to create an outward-pointing wedge.
    const stroke = (t, v, shut) => {
      const r = 0.044;
      const y = sweep(t, v, shut);
      if (t <= 0.18 - 2 * r || t >= 0.18 + 2 * r) return y;
      const gain = ss(2 * r, r, Math.abs(t - 0.18));
      return y + 0.26 * gain * (sweep(t - r, v, shut) + sweep(t + r, v, shut) - 2 * y);
    };
    const strokeAt = (t, v) => {
      const u = span(t),
        dx = s * (1.18 * (1 - clamp(u * 3.62)) + ((R ? 3.31 : -0.51) * Math.min(0, u)) / 0.2195122);
      return [x(u) + dx, stroke(t, v, false)];
    };
    const strokeWt = (t, v) => {
      const u = span(t),
        w = clamp((stroke(t, v, true) - stroke(t, v, false)) / 68);
      const mix = arc(u, lid, w);
      // Shorten the tapered end as the eyelid rolls over the eye. The
      // first few millimetres of lash travel with the temporal canthus.
      const bias = 0.158 * clamp(1 - u / 0.76) ** 2;
      const depth = (0.052 * v * (stroke(t, 1, true) - stroke(t, 0, true))) / 8.3;
      mix[base] -= bias + depth;
      mix["wing" + k] = bias;
      mix["lash-depth" + k] = depth;
      if (mix[base] < 0) throw Error("Unnormalised lid envelope");
      return mix;
    };
    ribbon(
      "lash",
      56,
      5,
      strokeAt,
      strokeWt,
      (t, v) => [0.004 + 0.992 * t, 0.019 + 0.96 * v],
      undefined,
      "lash-ink",
    );
    // Very small outer secondary lash, rooted within the upper sweep.
    const feather = (t, v, shut) => {
      const u = 0.149 - 0.074 * t,
        w = 1 - t;
      const y = shut ? close(u) : upper(u);
      return y + (shut ? -1.8 - 5.48 * t : -3.65 - 8.44 * t) + (v - 0.5) * (0.06 + 4.05 * w);
    };
    ribbon(
      "fan",
      14,
      2,
      (t, v) => [x(0.149 - 0.074 * t) + s * 1.1 * t, feather(t, v, false)],
      (t, v) =>
        arc(0.149 - 0.074 * t, lid, clamp((feather(t, v, true) - feather(t, v, false)) / 68)),
      (t, v) => [0.31, v * 0.44 + 0.37],
      [1, 1, 1, 0.96],
      "lash-ink",
    );
    // A second small stroke on the lower side appears when the relaxed
    // lid rolls over the globe. It is part of the moving lash, not a decal.
    const lashRoot = (t) => (R ? 0.34 - 0.047 * t * t : 0.181 + 0.018 * t * t);
    const flick = (t, v, shut) => {
      const u = lashRoot(t);
      return (
        (shut ? close(u) : upper(u)) +
        0.61 +
        (R ? 6.52 : 5.57) * t +
        (v - 0.5) * (0.11 + 3.71 * (1 - t))
      );
    };
    ribbon(
      "flick",
      12,
      2,
      (t, v) => [x(lashRoot(t)) + s * (R ? 1.96 : 4.92) * t, flick(t, v, false)],
      (t, v) => arc(lashRoot(t), lid, clamp((flick(t, v, true) - flick(t, v, false)) / 68)),
      (t, v) => [0.31, v * 0.41 + 0.37],
      [1, 1, 1, 1],
      "lash-ink",
    );
    // Painted upper lid fold stays just above the lash line as the eye closes.
    const fold = (t) => 0.345 + t * 0.636;
    ribbon(
      "crease-glow",
      23,
      1,
      (t, v) => {
        const u = fold(t);
        return [x(u), upper(u) - 8.63 + (0.1 + 5.15 * sin(PI * t) ** 0.5) * (v - 0.5)];
      },
      (t) => up(fold(t), 1.31),
      () => [249, 973],
      [1, 1, 1, 0.81],
    );
    ribbon(
      "crease",
      23,
      1,
      (t, v) => {
        const u = fold(t);
        return [x(u), upper(u) - 9.58 + (0.14 + 2.5 * sin(PI * t) ** 0.64) * (v - 0.55)];
      },
      (t) => up(fold(t), 1.31),
      () => [709, 1153],
      [0.94, 0.79, 0.78, 0.7],
    );
  }
  // Wisps cross the moving lashes. Warp the clean locks above the eyes
  // along their own tangents. They no longer carry dark open-eye pixels.
  for (const [j, x0, y0, x1, y1, ex, ey, width] of [
    [1, 104.5, 184, 99.0, 194.3, 94.6, 204.8, 2.3],
    [2, 131.8, 177.5, 131.2, 186, 128.6, 208.2, 1.6],
    [3, 212.6, 163.5, 219.6, 174.2, 228.4, 186.8, 2.42],
  ]) {
    mesh(
      "wisp" + j,
      "head",
      [
        [0, 0],
        [6, 0],
        [6, 18],
        [0, 18],
      ],
      () => ({ head: 1 }),
      1,
      {
        path: "front",
        position: (u, t) => {
          const f = t / 18;
          return [mix(x0, ex, f) + (u / 3 - 1) * width * (1.8 - 1.78 * f), mix(y0, ey, f)];
        },
        uv: (u, t) => [
          (mix(x0, x1, t / 18) + (u / 3 - 1) * width * 1.3) / 330,
          mix(y0, y1, t / 18) / 752,
        ],
      },
    );
  }
  // Preserve the overhanging central fringe from the original head texture.
  // UVs are inside the lock, away from the original baked eyelash.
  mesh(
    "forelock",
    "head",
    [
      [0, 0],
      [16, 0],
      [16, 18],
      [0, 18],
    ],
    () => ({ head: 1 }),
    1,
    {
      path: "front",
      uv: (i, j) => {
        const f = j / 18,
          d = i / 16;
        return [(mix(138.9, 163, d) + 0.68 * f) / 330, (mix(179.3, 216.36, f) - 2.2 * d * f) / 752];
      },
      position: (i, j) => {
        const f = j / 18,
          d = i / 16;
        return [
          mix(138.9, 163, d) - (1 - d) ** 2 * f ** 5 * 3.2,
          mix(179.3, 217.9, f) - 3.7 * d * f,
        ];
      },
    },
  );
  // Lip corner lift is independent of jaw drop. The closed smile is a
  // shaped stroke rather than a minified open mouth.
  const strip = (id, points, weights, uv, color) => {
    mesh(
      id,
      "smile",
      [
        [0, 0],
        [28, 0],
        [28, 5],
        [0, 5],
      ],
      (i, j) => weights(i / 14 - 1, j / 5),
      1,
      {
        path: "features",
        color,
        position: (i, j) => points(i / 14 - 1, j / 5),
        uv: (i, j) => {
          const [u, v] = uv(i / 14 - 1, j / 5);
          return [u / 1024, v / 1536];
        },
      },
    );
  };
  const rim = (t) => Math.abs(t) ** 2.4,
    corner = (t) => 4.55 * rim(t);
  const x = (t) => 169.92 + t * 14.08,
    y = (t) => 262.2 - 1.82 * t - corner(t);
  const lipWeight = (t, v) => {
    const a = corner(t) / 11,
      b = (v * (0.3 + 11.9 * Math.sqrt(1 - t * t))) / 17;
    return { smile: 1 - a - b, corners: a, jaw: b };
  };
  strip(
    "inner-lip",
    (t, v) => [x(t), y(t) + 0.14 * v],
    lipWeight,
    (t, v) => [721 + 97.5 * t, 1138 + 13.6 * t * t + (111 - 10 * t * t) * (1 - t * t) ** 0.62 * v],
    [1, 0.932, 0.96, 1],
  );
  // Ink around the bottom of the open grin follows the projected jaw.
  mesh(
    "lip-rim",
    "smile",
    [
      [0, 0],
      [32, 0],
      [32, 2],
      [0, 2],
    ],
    (i, j) => lipWeight(i / 16 - 1, 1),
    1,
    {
      path: "lip-shade",
      uv: (i, j) => [0.01 + (0.98 * i) / 32, 0.02 + (0.96 * j) / 2],
      position: (i, j) => {
        const t = i / 16 - 1;
        return [x(t) + 0.11 * t * j, y(t) + 0.22 + (0.76 + 0.34 * t * t) * (j - 1) * 0.61];
      },
    },
  );
  // The source smile is a fine line with two ink accents near its ends.
  const lip = (t, v, h) => {
    const d = Math.abs(t);
    const thickness = 1.04 + 0.92 * ss(0.38, 0.87, d) - 0.94 * ss(0.875, 1, d);
    return [x(t), y(t) + thickness * (v - 0.51) + h];
  };
  strip(
    "lip-edge",
    (t, v) => lip(t, v, 0.66),
    (t) => lipWeight(t, 0),
    () => [250, 964],
    [1, 1, 1, 0.87],
  );
  strip(
    "lip-line",
    (t, v) => lip(t, v, 0),
    (t) => lipWeight(t, 0),
    (t, v) => [655 + 3 * v, 1162 + 2 * v],
    [0.741, 0.656, 0.696, 0.944],
  );
}
