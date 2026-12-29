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

// The cuffs in the front view hide two narrow strips of the skirt. Trace
// the side seams and continue the ink and the ivory shading from just
// below each cuff. Two rows at y=555 let the UVs jump without a visible
// gap or an interpolation across the illustrated hand and sleeve.
// [y, left, right, width of strip, sample left, sample right, sample y]
const skirtColumns = 42;
const edge = [
  [489.7, 327.1, 425.3],
  [495, 327.6, 425],
  [501, 328.5, 424],
  [510, 328.9, 423.5],
  [521, 325.5, 428.2],
  [526, 323.3, 430],
  [530, 321.1, 431.4],
  [536, 315.4, 438.8],
  [540, 312, 442.3],
  [545, 307.3, 446.9],
  [555, 298.1, 455.4, 9.5],
  [555, 298.1, 455.4, 9.5, 258.6, 494, 610.4],
  [572, 284.5, 468.7, 11.6, 258.4, 494.2, 610.8],
  [580, 278.9, 474.7, 12, 258.3, 494.0, 611.3],
  [587, 274, 479.5, 14, 258.1, 494.3, 611.5],
  [596, 267.9, 485.1, 17, 257.9, 494.5, 611.9],
  [605, 262.2, 490.6, 19, 257.6, 494.8, 612.3],
  [611, 258.3, 494.1, 21, 257.7, 494.8, 612.6],
  [615, 255.8, 496.6, 18],
  [627, 248.1, 504.1],
  [637, 241.5, 510.6],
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

function skirtPoint(j, i, texture) {
  const [y, left, right, strip = 8, fromLeft, fromRight, fromY] = edge[j];
  // The fourth and fifth vertices coincide at each seam. Only the four
  // outside vertices can sample a different area of the drawing.
  const n = Math.min(i, skirtColumns - i);
  if (n >= 4) return [mix(left + strip, right - strip, (i - 4) / (skirtColumns - 8)), y];
  const sign = i < 4 ? 1 : -1;
  if (texture && fromY) {
    const width = sign > 0 ? 1 : mix(0.75, 1, smooth(555, 579, y));
    const offset = [0, 1.45, 8.55, 16.6][n] * width;
    return [(sign > 0 ? fromLeft : fromRight) + sign * offset, fromY];
  }
  const d = Math.min(1, strip / 16);
  const offset = [0, 1.95 * d, 7.85 * d, strip][n];
  // Join on the bias, following the direction of the folds.
  const bias = y === 555 && !texture ? [10, 9, 4, 0][n] : 0;
  return [(sign > 0 ? left : right) + sign * (offset - 0.79 * bias), y + bias];
}

// Pin the four paintings at matching points around the gathers. The first
// painting owns the ink outline. The other three end just inside that ink,
// so rolling the elbow can blend folds without ever blending silhouettes.
// Each row holds [left x, y, right x] at the same fold on both sides.
// biome-ignore format: keep adjacent garment stations together
const puffViews = [
  [
    [154, 160, 296], [133, 180, 315], [117, 213, 331], [108, 244, 341],
    [103, 276, 353], [94, 300, 361], [90, 320, 362], [90, 341, 359],
    [97, 357, 351], [109, 372, 341], [125, 386, 335], [136, 399, 323],
    [153, 411, 303], [167, 423, 289], [188, 422, 266], [210, 420, 243],
  ],
  [
    [522, 166, 659], [511, 183, 670], [494, 212, 685], [486, 244, 695],
    [481, 273, 706], [476, 298, 717], [472, 320, 720], [470, 341, 718],
    [472, 357, 710], [478, 370, 704], [487, 383, 699], [493, 396, 687],
    [512, 411, 663], [526, 425, 651], [543, 425, 633], [565, 424, 608],
  ],
  [
    [884, 200, 1027], [866, 219, 1047], [850, 241, 1068], [842, 265, 1083],
    [838, 290, 1083], [825, 305, 1078], [820, 320, 1073], [821, 334, 1074],
    [826, 347, 1068], [834, 358, 1058], [843, 366, 1045], [847, 377, 1036],
    [865, 390, 1022], [888, 398, 1005], [900, 406, 992], [922, 403, 973],
  ],
  [
    [1242, 201, 1409], [1226, 218, 1416], [1214, 239, 1432], [1206, 261, 1442],
    [1198, 279, 1443], [1193, 293, 1442], [1190, 307, 1446], [1191, 322, 1446],
    [1195, 336, 1442], [1201, 348, 1434], [1211, 360, 1424], [1224, 371, 1414],
    [1232, 384, 1404], [1247, 395, 1389], [1267, 399, 1360], [1280, 407, 1349],
  ],
];
const rings = [0, 0.25, 0.5, 0.73, 0.88, 0.947, 1, 1.065];
function puffUV(view, i, j) {
  const [l, cy, r] = view[5],
    k = view.length;
  const at = (n) => {
    const m = n % (2 * k);
    const [left, y, right] = view[m < k ? m : 2 * k - m - 1];
    return [m < k ? left : right, y];
  };
  const n = Math.floor(j / 3);
  const [x, y] = at(n),
    [x1, y1] = at(n + 1);
  const t = j / 3 - n;
  return [mix((l + r) / 2, mix(x, x1, t), rings[i]), mix(cy, mix(y, y1, t), rings[i])];
}
// Roll the lacing around the cuff on one continuous cloth surface.
// The side views place the outer eyelets about 35 px from centre. Only
// the last view includes the lining needed as the palm comes towards us.
// Register the lip's wavy ink boundary as a shared row of the two meshes.
// biome-ignore format: matching [x, y] points along the edge of the ruffle
const lip = [
  [1200, 856], [1214, 856], [1220, 856], [1230, 860], [1236, 863], [1243, 864],
  [1249, 863], [1252, 861], [1255, 856], [1259, 848], [1264, 849], [1272, 852],
  [1279, 855], [1285, 856], [1291, 855], [1295, 854], [1298, 851], [1300, 845],
  [1304, 842], [1312, 839], [1322, 837], [1331, 838], [1339, 840], [1344, 843],
  [1346, 850], [1349, 854], [1354, 856], [1361, 856], [1367, 855], [1374, 852],
  [1382, 847], [1389, 845], [1394, 845], [1398, 847], [1398.5, 853], [1400, 855],
  [1402, 855], [1411, 853], [1417, 853], [1423, 856], [1436, 856],
];
const seamRow = 11,
  lipRow = 16;
function cuffUV(_, __, j, i) {
  const x = lip[i][0] - 1318;
  const front = lip[i][1] + 1.3;
  const top = 570 + 35 * (1 - Math.sqrt(Math.max(0, 1 - (x / 80) ** 2)));
  const y =
    j <= seamRow
      ? mix(top, 783, j / seamRow)
      : j <= lipRow
        ? mix(783, front, (j - seamRow) / (lipRow - seamRow))
        : mix(front, 915, (j - lipRow) / 4);
  return [1318 + x, y];
}

// Follow the painted front edge of the standing collar. Behind this line
// the brown lining belongs behind the rig's neck, including on a deep nod.
// biome-ignore format: follow the front edge of the collar from left to right
const collar = [
  [18, 380], [50, 380], [80, 380], [110, 380], [140, 380], [170, 380], [200, 380], [225, 380],
  [243, 380], [261, 380], [280, 380], [294, 380], [301, 380], [307, 382], [319, 383],
  [327, 384], [331, 386], [334, 389], [335, 393], [338, 394], [343, 394], [352, 393],
  [360, 393], [366, 394], [371, 396], [374, 399], [375, 402], [381, 403],
  [386, 402], [388, 399], [391, 396], [396, 394], [402, 393], [411, 393], [419, 394],
  [426, 393], [427, 390], [429, 387], [432, 385], [436, 384], [441, 383], [451, 383],
  [458, 382], [462, 380], [469, 380], [481, 380], [501, 380], [521, 380], [541, 380],
  [565, 380], [590, 380], [615, 380], [645, 380], [675, 380], [705, 380], [741, 380],
];
function capeUV(_, __, j, i) {
  const [x, seam] = collar[i];
  const y = j === 0 ? 351 : j < 4 ? mix(seam, 424, (j - 1) / 3) : mix(424, 701, (j - 4) / 16);
  return [x, y];
}

function panels(add) {
  // The blouse ends above its original black binding. Tuck the ivory
  // fabric behind the belt sewn into the skirt panel.
  add("shirt", "capes", 24, 20, (u, t) => [762 + 379 * u, 403 + t * 260]);
  add("skirt", "dress", skirtColumns, edge.length - 1, (_, __, j, i) => skirtPoint(j, i, true));
  add("cape", "capes", collar.length - 1, 20, capeUV);
  add("flower", "capes", 16, 24, (u, t) => [1200 + u * 294, 312 + 492 * t]);
  for (const [suffix] of sides) {
    for (const [i, view] of puffViews.entries())
      add(
        `puff${suffix}${i}`,
        "linen",
        rings.length - 1,
        view.length * 6,
        (_, __, j, k) => puffUV(view, k, j),
        i ? rings.length - 3 : rings.length - 1,
        `puff${suffix}`,
      );
    add(`cuff${suffix}`, "linen", lip.length - 1, lipRow + 4, cuffUV);
  }
}

const slotName = (id) => `cc.${id}`;
export function installClaude(data, art) {
  const s = data.skeleton,
    skin = s.skins[0].attachments;
  for (const key of Object.keys(sheets)) data.images[key] = art[key];
  const back = [],
    body = [],
    arms = [],
    trim = [],
    front = [],
    badge = [];
  panels((id, texture, nx, ny, uv, outer = nx) => {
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
        if (i < outer && j < ny) triangles.push(q, q + 1, q + nx + 2, q, q + nx + 2, q + nx + 1);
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
          triangles: triangles.slice(first * 6 * outer, end * 6 * outer),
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
    } else if (id === "cape") {
      place(back, ".lining", 0, 1);
      place(trim, "", 1);
    } else if (id === "flower") place(badge);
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
  insert("neck", ...back);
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

// Only the folds change with view. Their supporting surface ends at a
// single, opaque outline which follows the arm all the way to the elbow.
function sleeve(S, E, W, P, sign, cradle) {
  const upper = axes(S, E),
    fore = axes(E, W);
  const bend = -sign * turn(fore.angle - upper.angle);
  const folded = Math.abs(bend);
  const open = smooth(69, 40, fore.length);
  const reach = smooth(0.18, 1.42, folded);
  // The thinking hand crosses the waist and then turns under the jaw.
  // Follow the actual bend, including a partial lift on interruption.
  const tuck = cradle ? smooth(0.38, 2.65, bend) : 0;
  const roll = (0.28 + 0.45 * open + 0.04 * tuck) * turn(axes(W, P).angle - fore.angle);
  const puff = [1, smooth(0.23, 0.92, folded), smooth(0.84, 1.94, folded), open];
  const tilt =
    sign *
    (0.32 + 0.04 * smooth(0.6, 2.2, bend) - 0.74 * smooth(0.16, 1.77, -bend)) *
    (1 - 0.84 * open);
  const width = 30.9 - 2.1 * reach + 1.8 * open + 2.4 * tuck;
  const height = upper.length + 10 + reach * 4.3 - 5.0 * open + 2 * tuck;
  const bendAngle = -sign * 1.74 * Math.tanh(bend / 1.95);
  const cap = smooth(0.63, 1.35, sign * upper.angle);
  // Lay the top edge beneath the cape. Keep the outer elbow round,
  // gathering the inside of the bend into the narrower laced band.
  const pivot = upper.length - 8 + 4 * smooth(1.2, 2.76, folded);
  function upperPoint(x, y) {
    const across = (x - 226) / 136;
    const t = (y - 160) / 266;
    const shoulder = 1 - smooth(0, 0.56, t);
    const side = across * width * (1 - 0.12 * shoulder);
    const near = -sign * shoulder * (7 - 5 * cap);
    const depth = mix(8 - 7 * cap, height, t) + 2 * shoulder * across * sign;
    const arc = bendAngle * t * t;
    const elbow = along([0, pivot], arc, depth - pivot, side + near);
    const cloth = along(
      S,
      upper.angle * (1 - shoulder * (0.24 - 0.16 * cap)),
      elbow[1] + 3 * reach * t,
      elbow[0],
    );
    // Turn the last pleats into the mouth of the forearm piece.
    const socket = along(E, fore.angle, 10 + 5 * tuck, 0.32 * side - 2 * tuck);
    const gather = reach * (0.81 - 0.04 * tuck) * smooth(0.6, 1.04, t);
    return [mix(cloth[0], socket[0], gather), mix(cloth[1], socket[1], gather)];
  }
  const short = smooth(48, 22, fore.length);
  function lowerPoint(texX, _, j, i) {
    const x = (texX - 1318) / 118;
    // Roll the laces around the middle of the cylinder. Leave room for
    // both rows of eyelets even in the most oblique view.
    const lateral = tilt * (1 - smooth(9, lipRow, j));
    const front = x + lateral * 0.49 * Math.max(0, 1 - (x / 0.61) ** 2);
    // Map the lacing onto the outside face of the folded cuff. Pin both
    // silhouette edges and the hand opening while the eyelets turn away.
    const s = x / 0.65;
    const side = Math.abs(s) < 1 ? (0.65 * (s + 0.51)) / (1 + 0.51 * s) : x;
    const wrapped = mix(front, side, tuck * (1 - smooth(seamRow, lipRow, j)));
    const width = mix(25.4 - 1.4 * reach, 28.3, smooth(0, seamRow, j)) + 0.85 * open;
    // In a head-on view the inside recedes behind the hand. Never retract
    // the near side past the wrist. It turns with the hand at the opening.
    const rim = 9.2 - 2.9 * open - 1.7 * tuck + (lip[i][1] - 849) * 0.22 + open * 3.5 * x * x;
    const seam = -11.4 + 2.8 * open;
    const cuffTop = -fore.length - 3 + 5 * reach - 13 * short + (4 + 1.2 * open) * (x / 0.68) ** 2;
    const depth =
      j <= seamRow
        ? mix(cuffTop, seam, j / seamRow)
        : j <= lipRow
          ? mix(seam, rim, (j - seamRow) / (lipRow - seamRow))
          : mix(rim, 14.8 + 6.2 * open, (j - lipRow) / 4);
    // Seat the back of the band on the puff without dragging the ruffle.
    const fold = tuck * (1 - smooth(0, seamRow, j));
    return along(W, fore.angle + roll * smooth(3, lipRow, j), depth, wrapped * width + 4.8 * fold);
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

  // Register the pattern once. The four puff textures share one set of
  // moving vertices per arm. The skirt alone has repaired UVs that differ
  // from its rest coordinates.
  const grids = new Map();
  panels((id, _, w, h, uv, _outer, group = id) => {
    const parts = ["", ".rim", ".inside", ".lining"]
      .map((part) => slots.get(slotName(id + part)))
      .filter(Boolean);
    if (grids.has(group)) {
      grids.get(group).parts.push(...parts);
      return;
    }
    const coords = [];
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++)
        coords.push(id === "skirt" ? skirtPoint(j, i, false) : uv(i / w, j / h, j, i));
    grids.set(group, { w, h, parts, coords, points: new Float32Array(2 * coords.length) });
  });
  function place(id, vertex, opacities) {
    const { w, h, parts, coords, points } = grids.get(id);
    let k = 0;
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const [u, v] = coords[k / 2];
        const [x, y] = vertex(u, v, j, i);
        points[k++] = x;
        points[k++] = 729 - y;
      }
    for (const [index, slot] of parts.entries()) {
      slot.deform = points;
      slot.color[3] = opacities?.[index] ?? 1;
    }
  }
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
        bone(`arm${key}`),
        bone(`forearm${key}`),
        bone(`wrist${key}`),
        bone(`palm${key}`),
        sign,
        actor.animation === "thinking" && sign < 0,
      );
      fan[sign] = arm.fan;
      place(`puff${key}`, arm.upperPoint, arm.puff);
      place(`cuff${key}`, arm.lowerPoint);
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
    place("skirt", hem);
    place("shirt", (x, y) => {
      const v = (y - 403) / 260;
      const width = 0.272 + 0.034 * smooth(535, 629, y) - 0.046 * smooth(622, 663, y);
      return [mix(nx, cx, v) + 2.4 + (x - 947) * width, mix(ny + 5, cy + 2.4, v)];
    });
    // Raise the outside of one cape wing with its own sleeve. Keep the
    // rosette, high collar and jabot on the breastbone, behind the chin.
    place("cape", (x, y) => {
      const collarFit = 1 - smooth(392, 442, y);
      const dx = (x - 381) * (0.286 - 0.032 * collarFit) - 5.4 * collarFit;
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
    place("flower", (x, y) => {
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
