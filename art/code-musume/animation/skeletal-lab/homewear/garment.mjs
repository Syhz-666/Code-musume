// Garment-only Bone 2D meshes. Nothing writes to the pose, animation tracks or hand slots.
// Source coordinates in the 1254 square drawing. X is inward on either sleeve.
// Registration pins: top, shoulder, upper arm, elbow, forearm, stripe, cuff lip.
const views = [
  [
    [178, 708, 76],
    [180, 774, 75],
    [174, 891, 74],
    [171, 956, 73],
    [171, 1081, 77],
    [171, 1138, 80],
    [171, 1208, 80],
  ],
  [
    [482, 708, 72],
    [474, 774, 74],
    [464, 889, 73],
    [452, 958, 73],
    [471, 1080, 76],
    [486, 1138, 78],
    [505, 1210, 79],
  ],
  [
    [778, 708, 73],
    [769, 774, 73],
    [755, 889, 73],
    [752, 949, 74],
    [775, 1080, 78],
    [783, 1138, 79],
    [790, 1210, 80],
  ],
  [
    [1077, 708, 72],
    [1073, 774, 75],
    [1069, 879, 74],
    [1060, 932, 77],
    [1076, 1005, 85],
    [1080, 1059, 90],
    [1088, 1193, 91],
  ],
];
const mix = (a, b, t) => a + (b - a) * t;
function smooth(a, b, v) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function interpolate(table, t) {
  const i = Math.min(table.length - 2, Math.floor(t));
  return table[i].map((v, k) => mix(v, table[i + 1][k], t - i));
}
const pink = "pink-pajamas";
const sides = [
  [".r", -1],
  [".l", 1],
];
const shirtRows = [
  104, 115, 120, 127, 135, 145, 158, 170, 183, 197, 210, 225, 240, 252, 258, 266, 280, 310, 350,
  390, 430, 480, 520, 550, 575, 600,
];
// The two halves meet only below the actual lapel opening.
const gap = [51, 51, 52, 54, 55, 55, 54, 51, 47, 40, 32, 21, 11, 2, 0];
function panels(add) {
  add("pj.trousers", 32, 36, (u, t) => [698 + 370 * u, 32 + 600 * t]);
  for (const [side, sign] of sides) {
    add("pj.blouse" + side, 18, shirtRows.length - 1, (u, _t, j) => [
      366 + sign * mix(gap[j] || 0, 224, u),
      shirtRows[j],
    ]);
    for (const [i, view] of views.entries()) {
      add("pj.sleeve" + side + i, 20, 96, (u, t) => {
        // All four paintings share the same stripe and lip stations. The
        // opening grows behind the hand instead of fading a flat cuff over it.
        const v = t * 6,
          across = 2 * u - 1;
        const [cx, y, w] = interpolate(view, i === 3 ? v : Math.min(6, v + Math.max(0, v - 5)));
        const slant = [0, 14, 10, 12][i] * smooth(3.5, 5, v);
        const x = cx - across * w;
        if (i !== 3 || v <= 5) return [x, y + across * slant];
        const q = Math.abs((x - 1098) / 84);
        const edge = 1114 + across * 10 + 32 * q * q;
        const stripe = 1059 + across * slant + 24 * across * across;
        return [
          x,
          v <= 5.5 ? mix(stripe, edge, 2 * (v - 5)) : mix(edge, 1193 + across * 10, 2 * (v - 5.5)),
        ];
      });
    }
  }
}

export function installGarment(rig, png) {
  const { skeleton: s } = rig,
    skin = s.skins[0].attachments;
  rig.images[pink] = png;
  // Retain only the original skin under the collar. The old shoulder straps,
  // shorts, shins and bare arm views must never peek through loose fabric.
  const top = skin.top.top,
    triangles = [];
  for (let i = 0; i < top.triangles.length; i += 3) {
    const tri = top.triangles.slice(i, i + 3);
    if (
      tri.every(
        (j) =>
          Math.abs(top.uvs[j * 2] * top.width - 441) < 103 &&
          top.uvs[j * 2 + 1] * top.height <= 528,
      )
    )
      triangles.push(...tri);
  }
  top.triangles = triangles;
  for (const slot of s.slots) {
    if (/^(shorts$|thigh\.|shin\.|upper\.|fore\.)/.test(slot.id)) slot.attachment = null;
  }
  const under = [],
    body = [],
    arms = [],
    cuffs = [];
  panels((id, w, h, uv) => {
    const vertices = [],
      triangles = [],
      uvs = [];
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const [x, y] = uv(i / w, j / h, j);
        uvs.push(x / 1254, y / 1254);
        vertices.push(0, 0);
        const q = j * (w + 1) + i;
        if (i < w && j < h) triangles.push(q, q + 1, q + w + 2, q, q + w + 2, q + w + 1);
      }
    function place(name, list, start = 0, stop = h) {
      skin[name] = {
        [name]: {
          type: "mesh",
          name,
          path: pink,
          width: 1254,
          height: 1254,
          vertices,
          triangles: triangles.slice(start * w * 6, stop * w * 6),
          uvs,
          hull: 0,
          edges: [],
          color: [1, 1, 1, 1],
        },
      };
      list.push({
        id: name,
        name,
        bone: "root",
        attachment: name,
        color: [1, 1, 1, 1],
        dark: null,
        blend: "normal",
        hidden: false,
      });
    }
    if (!id.startsWith("pj.sleeve")) return place(id, body);
    // The fourth sleeve has a visible cuff lining behind the hand. Split
    // along the upper lip: only the outer cotton occludes the wrist.
    const lip = 88;
    place(id + ".cap", under, 0, 45);
    place(id, arms, 45, 73);
    place(id + ".rim", cuffs, 73, lip);
    if (id.endsWith("3")) place(id + ".inside", arms, lip, h);
  });
  s.slots.splice(
    s.slots.findIndex((v) => v.id === "head-face"),
    0,
    ...under,
    ...body,
  );
  s.slots.splice(
    s.slots.findIndex((v) => v.id === "hand.r"),
    0,
    ...arms,
  );
  s.slots.push(...cuffs);
}

// All length units below are the reference skeleton's model pixels, Y down.
// Evaluate from the final pose, including the player's mid-gesture blends.
export function dress(actor) {
  const slots = new Map(actor.skeleton.slots.map((slot) => [slot.data.id, slot]));
  const root = actor.skeleton.bones[0];
  const bone = (id) => {
    const b = actor.bone(id);
    return [b.x - root.worldX, 729 - (b.y - root.worldY)];
  };
  const grids = new Map();
  panels((id, w, h) =>
    grids.set(id, { w, h, slot: slots.get(id), points: new Float32Array(2 * (w + 1) * (h + 1)) }),
  );
  function grid(id, point) {
    const { slot, w, h, points } = grids.get(id);
    let idx = 0;
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const [x, y] = point(i / w, j / h, j, i);
        points[idx++] = x;
        points[idx++] = 729 - y;
      }
    slot.deform = points;
    return points;
  }
  function layers() {
    const hips = bone("hips"),
      waist = bone("waist"),
      neck = bone("neck");
    const spine = [hips, waist, bone("chest"), neck];
    const legs = sides.map(([k]) => [bone("thigh" + k), bone("shin" + k), bone("ankle" + k)]);
    grid("pj.trousers", (u, t) => {
      const d = (698 + 370 * u - 888) * 0.469;
      const idx = d < 0 ? 0 : 1,
        s = idx === 0 ? -1 : 1;
      const [thigh, knee, ankle] = legs[idx];
      const y = mix(416, 705, t);
      const bend = smooth(478, 586, y),
        foot = smooth(586, 697, y);
      const shift = mix(mix(thigh[0] - 40 * s, knee[0] - 28 * s, bend), ankle[0] - 40 * s, foot);
      const lift = mix(mix(hips[1] - 474, knee[1] - 587, bend), ankle[1] - 699, foot);
      return [d + mix(hips[0], shift, smooth(450, 534, y) * smooth(0, 16, Math.abs(d))), y + lift];
    });
    for (const [k, s] of sides) {
      const arm = bone("arm" + k);
      grid("pj.blouse" + k, (u, _t, j) => {
        const dx = mix(gap[j] || 0, 224, u) * 0.413;
        const y = 294 + (shirtRows[j] - 104) * 0.431;
        const level = Math.min(3, Math.max(0, y < 380 ? 2 + (380 - y) / 68 : (474 - y) / 47));
        const [x0, y0] = interpolate(spine, level);
        const lift = y0 - interpolate([[474], [427], [380], [312]], level)[0];
        const shoulder = smooth(14, 58, dx) * (1 - smooth(320, 393, y));
        const flare =
          1 + 0.15 * smooth(120, 173, shirtRows[j]) * (1 - smooth(350, 525, shirtRows[j]));
        return [
          s * dx * flare + mix(x0, arm[0] - 59 * s, shoulder * 0.78),
          y + mix(lift, arm[1] - 325, shoulder),
        ];
      });
      const wrist = bone("wrist" + k),
        elbow = bone("forearm" + k);
      const sleeve = sleevePose(arm, elbow, wrist, bone("palm" + k), s);
      const id = "pj.sleeve" + k;
      const points = grid(id + 0, sleeve.point);
      for (let i = 0; i < 4; i++) {
        for (const part of ["", ".cap", ".rim", ".inside"]) {
          const slot = slots.get(id + i + part);
          if (!slot) continue;
          slot.deform = points;
          slot.color[3] = sleeve.opacity[i];
        }
      }
    }
  }
  const update = actor.update.bind(actor);
  actor.update = (dt) => {
    update(dt);
    layers();
  };
  layers();
  return actor;
}

function sleevePose(S, E, W, P, s) {
  // Work in a mirrored frame so a positive turn always curls toward the chest.
  const axis = (p, q) => Math.atan2(-s * (q[0] - p[0]), q[1] - p[1]);
  const length = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const a = axis(S, E),
    b = axis(E, W);
  const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const flex = (turn * 180) / Math.PI;
  const fore = length(E, W),
    upper = length(S, E);
  const reach = smooth(68, 49, fore);
  const hand = axis(W, P) - b;
  const roll = 0.23 * Math.atan2(Math.sin(hand), Math.cos(hand));
  const opacity = [1, smooth(10, 58, flex), smooth(54, 112, flex), reach];
  // Once the incoming painting covers the surface, its predecessor must
  // contribute neither the old ink edge nor a second stripe outside the cuff.
  for (let i = 0; i < 3; i++) opacity[i] *= 1 - smooth(0.86, 1, Math.max(...opacity.slice(i + 1)));
  const along = (p, angle, v, d) => [
    p[0] - s * (Math.sin(angle) * v + Math.cos(angle) * d),
    p[1] + Math.cos(angle) * v - Math.sin(angle) * d,
  ];
  const inner = Math.min(
    0.46 * Math.min(fore, upper),
    20 * Math.tan(Math.min(1.42, Math.abs(turn) / 2)),
  );
  const depth = upper + fore;
  const curve = [
    [-16, 23],
    [2, 24],
    [upper * 0.64, 23],
    [upper, 23],
    [upper + fore * 0.38, 24],
    [depth - 14 + 2 * reach, 26],
    [depth + 9 + 11 * reach, 27],
  ];
  // Shorten only the inner side of the elbow. Roll the outside through the
  // bend, keeping its thickness even when the wrist comes up under the chin.
  function point(u, t) {
    const v = t * 6;
    const [l, w] = interpolate(curve, v);
    const d = (2 * u - 1) * w,
      inward = Math.max(0, (d * Math.sign(turn)) / w);
    const adjust = inward * inner;
    if (v <= 2) {
      // Put the shoulder seam at the clavicle end, taper the cap into the
      // underarm, and keep the upper arm's centre on the original axis.
      const cap = 1 - smooth(0.5, 1.93, v);
      return along(S, a, l - adjust * 0.26 + cap * (5 - 3 * (2 * u - 1)), d - 4 * cap);
    }
    if (v >= 4) {
      const edge = depth + mix(8, -1, reach) + reach * 7 * (2 * u - 1) ** 2;
      const longitudinal =
        v < 5
          ? l
          : v <= 5.5
            ? mix(curve[5][0], edge, 2 * (v - 5))
            : mix(edge, depth + 20, 2 * (v - 5.5));
      const offset = longitudinal - depth + adjust * 0.23 * (1 - smooth(4, 5, v));
      return along(W, b + roll * smooth(4, 5.4, v), offset, d);
    }
    const q = smooth(2.44, 3.56, v);
    const arc = (v < 3 ? -0.36 * upper : 0.38 * fore) * (v - 3) ** 2;
    const normalized = mix(l - upper, arc, smooth(12, 95, Math.abs(flex)));
    const angle = a + turn * q;
    const outer = along(E, angle, normalized, d);
    const start = along(E, a, normalized - inner * (0.26 + 0.74 * smooth(2, 2.82, v)), d);
    const end = along(E, b, normalized + inner * (1 - 0.77 * smooth(3.18, 4, v)), d);
    return outer.map((x, i) => mix(x, mix(start[i], end[i], q), inward));
  }
  return { point, opacity };
}
