// Bone 2D wardrobe for the orange-flower outfit. Coordinates in the pattern
// are pixels in the approved front view and the two cutout sheets. Only
// the final, mixed pose drives the cloth, including during an interruption.
const sides = [
  [".r", -1],
  [".l", 1],
];
const sheets = { dress: [1774, 999], capes: [1536, 1024], linen: [1536, 1024] };
const mix = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

export function claudeCamera(height) {
  return { x: 0, y: 365, zoom: height / 790 };
}

// The original front panel, waist chain, flounces and complete boots.
// Trace inside the occluding sleeves and fingers. The two small hidden
// wedges continue the ivory fold on the bias behind the front panel.
const edge = [
  [489, 326, 425],
  [495, 327, 425],
  [510, 328, 424],
  [521, 324, 428],
  [530, 323, 430],
  [536, 318, 433],
  [544, 311, 443],
  [555, 301, 454],
  [565, 293, 463],
  [573, 286, 470],
  [580, 281, 472],
  [587, 277, 475],
  [596, 277, 475],
  [605, 277, 475],
  [608, 270, 481],
  [611, 261, 490],
  [615, 256, 495],
  [627, 249, 502],
  [637, 242, 509],
  [643, 236, 515],
  [648, 225, 526],
  [652, 191, 560],
  [669, 191, 560],
  [688, 191, 560],
  [707, 191, 560],
  [724, 191, 560],
  [737, 191, 560],
  [752, 191, 560],
  [767, 191, 560],
  [783, 191, 560],
  [799, 191, 560],
  [812, 191, 560],
  [822, 191, 560],
  [828, 191, 560],
  [835, 191, 560],
  [847, 191, 560],
  [862, 191, 560],
  [882, 191, 560],
  [900, 191, 560],
  [918, 191, 560],
  [940, 191, 560],
];
const puffViews = [
  [226, 285, 290, 303],
  [594, 284, 268, 307],
  [952, 290, 285, 253],
  [1319, 291, 276, 262],
];
// Roll the lacing around the cuff on one continuous cloth surface.
// The side views place the outer eyelets about 35 px from centre. Only
// the last view includes the lining needed as the palm comes towards us.
// Register the lip's wavy ink boundary as a shared row of the two meshes.
const lip = [
  858, 863, 853, 850, 859, 853, 848, 847, 851, 853, 847, 840, 837, 838, 842, 855, 856, 852, 845,
  844, 846, 854, 855, 856, 856,
];
const seamRow = 11,
  lipRow = 16;
function cuffUV(u, _, j, i) {
  const x = (u - 0.5) * 236;
  const front = lip[i] + 1;
  const y =
    j <= seamRow
      ? mix(572, 783, j / seamRow)
      : j <= lipRow
        ? mix(783, front, (j - seamRow) / (lipRow - seamRow))
        : mix(front, 915, (j - lipRow) / 4);
  return [1318 + x, y];
}

function panels(add) {
  for (const [suffix, sign] of sides) {
    add("fold" + suffix, "dress", 5, 9, (u, t) => [
      sign < 0 ? 257.7 - 11.7 * t + 13 * u : 493.5 + 11.7 * t - 13 * u,
      611 + 18 * t,
    ]);
  }
  add("skirt", "dress", 36, edge.length - 1, (u, _, j) => [
    mix(edge[j][1], edge[j][2], u),
    edge[j][0],
  ]);
  add("shirt", "capes", 14, 14, (u, t) => [762 + 379 * u, 403 + t * 272]);
  add("cape", "capes", 32, 19, (u, t) => [18 + u * 723, 351 + 350 * t]);
  add("flower", "capes", 16, 24, (u, t) => [1200 + u * 294, 312 + 492 * t]);
  for (const [suffix] of sides) {
    for (const [i, [x, y, w, h]] of puffViews.entries())
      add("puff" + suffix + i, "linen", 10, 14, (u, t) => [x + w * (u - 0.5), y + h * (t - 0.5)]);
    add("cuff" + suffix, "linen", 24, lipRow + 4, cuffUV);
  }
}

const slotName = (id) => "cc." + id;
export function installClaude(data, art) {
  const s = data.skeleton,
    skin = s.skins[0].attachments;
  for (const key of Object.keys(sheets)) data.images[key] = art[key];
  const body = [],
    arms = [],
    trim = [],
    front = [],
    badge = [];
  panels((id, texture, nx, ny, uv) => {
    const uvs = [],
      triangles = [],
      vertices = [];
    const [width, height] = sheets[texture];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const [x, y] = uv(i / nx, j / ny, j, i);
        uvs.push(x / width, y / height);
        vertices.push(0, 0);
        const q = j * (nx + 1) + i;
        if (i < nx && j < ny) triangles.push(q, q + 1, q + nx + 2, q, q + nx + 2, q + nx + 1);
      }
    const place = (list, part = "", first = 0, end = ny) => {
      const name = slotName(id + part);
      skin[name] = {
        [name]: {
          type: "mesh",
          name,
          path: texture,
          width,
          height,
          vertices,
          uvs,
          triangles: triangles.slice(first * 6 * nx, end * 6 * nx),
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
    };
    if (id.startsWith("cuff")) {
      place(arms, "", 0, seamRow);
      place(front, ".rim", seamRow, lipRow);
      place(arms, ".inside", lipRow);
    } else if (id === "cape") place(trim);
    else if (id === "flower") place(badge);
    else place(body);
  });
  // Both the legs and boots are drawn on the same continuous piece.
  // No underlying shorts, sleeves or bare feet should reach the renderer.
  for (const slot of s.slots) {
    if (/^(top$|shorts$|thigh\.|shin\.|instep\.|toe\.|upper\.|fore\.)/.test(slot.id))
      slot.attachment = null;
  }
  const insert = (id, ...items) =>
    s.slots.splice(
      s.slots.findIndex((v) => v.id === id),
      0,
      ...items,
    );
  insert("head-face", ...body, ...trim);
  insert("hand.r", ...badge, ...arms);
  s.slots.push(...front);
}

function axes(a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  return { angle: Math.atan2(dx, dy), length };
}
function along([x, y], angle, depth, side) {
  const sa = Math.sin(angle),
    ca = Math.cos(angle);
  return [x + depth * sa + side * ca, y + depth * ca - side * sa];
}
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Maintain an opaque core where two registered views overlap. Remove
// hidden strokes at the outgoing silhouette once the new view covers it.
function crossfade(weights) {
  let cover = 0;
  for (let i = weights.length - 1; i >= 0; i--) {
    const a = weights[i];
    weights[i] *= 1 - smooth(0.84, 1, cover);
    cover = Math.max(cover, a);
  }
  return weights;
}

function sleeve(S, E, W, P, sign) {
  const upper = axes(S, E),
    fore = axes(E, W);
  const bend = -sign * turn(fore.angle - upper.angle);
  const folded = Math.abs(bend);
  const open = smooth(69, 40, fore.length);
  const reach = smooth(0.08, 0.8, folded);
  const roll = (0.22 + 0.34 * open) * turn(axes(W, P).angle - fore.angle);
  const puff = crossfade([1, smooth(0.05, 0.78, folded), smooth(0.8, 1.9, folded), open]);
  const tilt =
    sign *
    (0.62 + 0.145 * smooth(0.6, 2.2, bend) - 1.42 * smooth(0.16, 1.77, -bend)) *
    (1 - 0.68 * open);
  function upperPoint(u, t) {
    const width = (u - 0.5) * (67 - 4 * reach);
    const depth = mix(-6 + 4 * reach, upper.length + 19, t);
    return along(S, upper.angle, depth, width);
  }
  function lowerPoint(u, _, j) {
    const x = 2 * u - 1,
      i = Math.round(u * 24);
    const w = 29.6 - 1.6 * reach + open;
    // A rotating cylinder compresses the far eyelets. Fix both silhouette
    // edges and turn the row monotonically, including at the elbow.
    const rollX = tilt * (1 - smooth(9, lipRow, j));
    const u0 = x / 0.5;
    const wrapped = Math.abs(u0) < 1 ? (0.5 * (u0 + rollX)) / (1 + u0 * rollX) : x;
    // Soften the arch of the ruffle for a side view and expose its
    // interior as the projected radius shortens. The hand comes between.
    const edge = 9.5 - 12 * open + (lip[i] - 849) * 0.24 + open * 7 * x * x;
    const seam = -11.4 - 4.6 * open;
    const depth =
      j <= seamRow
        ? mix(-fore.length - 7 - 7 * open, seam, j / seamRow)
        : j <= lipRow
          ? mix(seam, edge, (j - seamRow) / (lipRow - seamRow))
          : mix(edge, edge + 2 + 15 * open, (j - lipRow) / 4);
    return along(W, fore.angle + roll * smooth(0, lipRow, j), depth, wrapped * w);
  }
  return { upperPoint, lowerPoint, puff, fan: sign * upper.angle };
}

export function dressClaude(actor) {
  const { skeleton } = actor;
  const slots = new Map(skeleton.slots.map((slot) => [slot.data.id, slot]));
  const root = skeleton.bones[0];
  const head = skeleton.bones.find((v) => v.data.id === "head");
  const tip = skeleton.bones.find((v) => v.data.id === "hairTip.l");
  const rest = actor.data.skeleton.animations.find((a) => a.name === "idle");
  const natural = tip.data.rotation + rest.bones["hairTip.l"].rotate[0].value[0];
  const bone = (name) => {
    const b = actor.bone(name);
    return [b.x - root.worldX, 729 - b.y + root.worldY];
  };
  const grids = new Map();
  panels((id, _, w, h, uv) => {
    const coords = [];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) coords.push(uv(i / w, j / h, j, i));
    const parts = ["", ".rim", ".inside"]
      .map((part) => slots.get(slotName(id + part)))
      .filter(Boolean);
    grids.set(id, { w, h, parts, coords, points: new Float32Array(2 * coords.length) });
  });
  function place(id, vertex, opacity = 1, sample = false) {
    const { w, h, parts, coords, points } = grids.get(id);
    if (opacity > 0) {
      let k = 0;
      for (let j = 0; j <= h; j++)
        for (let i = 0; i <= w; i++) {
          const [x, y] = sample ? vertex(...coords[k / 2]) : vertex(i / w, j / h, j);
          points[k++] = x;
          points[k++] = 729 - y;
        }
    }
    for (const slot of parts) {
      slot.deform = points;
      slot.color[3] = opacity;
    }
  }
  const painted = (id, point) => place(id, point, 1, true);
  function layers() {
    const hips = bone("hips"),
      chest = bone("chest"),
      neck = bone("neck");
    const [cx, cy] = chest,
      [nx, ny] = neck;
    const [hx, hy] = bone("head");
    // Use the existing follow-through track. It has both a settled pose
    // and loop tangents, so scrubbing and real-time playback stay identical.
    const trail = tip.rotation - natural;
    const fan = {};
    for (const [key, sign] of sides) {
      const arm = sleeve(
        bone("arm" + key),
        bone("forearm" + key),
        bone("wrist" + key),
        bone("palm" + key),
        sign,
      );
      fan[sign] = arm.fan;
      for (let i = 0; i < 4; i++) place("puff" + key + i, arm.upperPoint, arm.puff[i]);
      place("cuff" + key, arm.lowerPoint);
    }
    function hem(x, y) {
      const loosen = smooth(514, 688, y);
      const boot = smooth(793, 847, y);
      const axis = mix(cx, hips[0], loosen);
      const offset = mix(cy - 368, hips[1] - 474, loosen);
      const sway = (0.6 * (nx - hips[0]) + 0.16 * (hx - nx - 1) - 1.15 * trail) * loosen;
      const spread = (0.13 * (hips[1] - 474) + 1.95 * (fan[1] + fan[-1] - 0.56)) * loosen;
      return [
        2 + (x - 375) * 0.817 + (1 - boot) * (axis - sway + (spread * (x - 375)) / 130),
        729 + (y - 933) * 0.815 + (1 - boot) * offset,
      ];
    }
    painted("skirt", hem);
    for (const [key, side] of sides)
      place("fold" + key, (u, t) => hem(375.4 + side * (90.5 + 31.3 * t - 26 * u), 575 + 43 * t));
    painted("shirt", (x, y) => {
      const v = (y - 403) / 272;
      const width = 0.272 + 0.04 * smooth(570, 675, y);
      return [mix(nx, cx, v) + 1.8 + (x - 953) * width, mix(ny - 8, cy + 0.5, v)];
    });
    // Raise the outside of one cape wing with its own sleeve. Keep the
    // rosette, high collar and jabot on the breastbone, behind the chin.
    painted("cape", (x, y) => {
      const dx = (x - 381) * 0.286;
      const v = smooth(465, 690, y);
      const lift = fan[dx < 0 ? -1 : 1] - 0.28;
      const side = dx < 0 ? -1 : 1;
      const hinge = 23 * side;
      const swing = side * Math.max(-0.11, lift) * 0.578 * smooth(22, 74, Math.abs(dx));
      return along(
        [mix(nx, cx, 0.87 * v) + 2 + hinge, ny + 2],
        swing,
        (y - 468) * 0.263,
        dx - hinge,
      );
    });
    // Rotate the pin with the skull. The ribbon follows the hair at its
    // root, while the long gold tassel tends back towards the vertical.
    const angle = Math.atan2(head.c, head.a) - (93.22 * Math.PI) / 180;
    const pin = along([hx, hy], angle, -141, 89);
    painted("flower", (x, y) => {
      const dx = (x - 1300) * 0.334,
        dy = (y - 412) * 0.372;
      const weight = smooth(38, 134, dy);
      return along(pin, angle * (1 - 0.72 * weight) + 0.024 * trail * weight, dy, dx);
    });
  }
  const update = actor.update.bind(actor);
  actor.update = (dt) => {
    update(dt);
    layers();
  };
  layers();
  return actor;
}
