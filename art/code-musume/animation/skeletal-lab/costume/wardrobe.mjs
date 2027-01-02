import { installTorso } from "../base/torso.mjs";
import { fitGarment, installFitting } from "../codex/fitting.mjs";
import { footInset, mix, smooth } from "../codex/garment.mjs";
import { codexCamera } from "../codex/timeline.mjs";
import { dress, homewearCamera, installGarment } from "../homewear/garment.mjs";

// Assemble both dress patterns on *one* character. The original fitters have
// different orders for the locks, wrists and toes. Keep both orders and give
// bare insteps their own attachments before the shoe fitter trims the vamp.
export function patterns(data, art) {
  installTorso(data, art.torso);
  const { skeleton } = data,
    skin = skeleton.skins[0].attachments;
  const home = { ...skeleton, slots: skeleton.slots.map((slot) => ({ ...slot })) };
  installGarment({ ...data, skeleton: home }, art.pink);
  for (const slot of home.slots) {
    if (!slot.id.startsWith("instep.")) continue;
    const leg = slot.id,
      id = `pj.${leg}`;
    skin[id] = { [id]: { ...structuredClone(skin[leg][leg]), name: id } };
    Object.assign(slot, { id, name: id, attachment: id });
  }
  installFitting(data, art);
  const layers = {
    default: home.slots.filter((s) => s.attachment),
    codex: skeleton.slots.filter((s) => s.attachment),
  };
  const unique = new Map();
  for (const slot of [...layers.default, ...layers.codex]) unique.set(slot.id, slot);
  skeleton.slots = [...unique.values()];
  return Object.fromEntries(
    Object.entries(layers).map(([id, slots]) => [id, slots.map((s) => s.id)]),
  );
}

// Extra movement of the freely hanging sections only. Work in the model's
// root space after the fitting has solved the neck, waist, wrist and instep.
// Outer folds open about the hips. The hem rises with its arc, while the
// lower panels of the suspended sleeves follow the elbow with a delay.
function sweep(t, start, crest, fade, end) {
  return smooth(start, crest, t) * smooth(end, fade, t);
}

// The pumps are cut for a narrower stance than the bare instep. While
// swapping a foot, register the entire vamp, heel and weighted instep at
// the same contact. Ease back to the normal fitting as the silk settles.
// The toes draw together just before entering the narrower toe box. Neither
// this adjustment nor the garment registration changes the standing targets.
export function shoes(actor, slots) {
  const { skeleton } = actor;
  const trousers = slots.get("pj.trousers");
  const pieces = [];
  for (const side of [".r", ".l"]) {
    const sign = side === ".r" ? -1 : 1;
    for (const name of ["thigh", "shin", "instep", "pj.instep", "toe"]) {
      const bare = name === "pj.instep" || name === "toe";
      const slot = slots.get(name + side);
      const mesh = skeleton.slotAttachment(slot);
      const offsets = new Float32Array(mesh.deformLength);
      const weights = [];
      let j = 0,
        m = 0;
      for (let i = 0; i < mesh.vertexCount; i++) {
        const count = mesh.bones[j++];
        let x = 0,
          y = 0;
        const group = [];
        for (let n = 0; n < count; n++) {
          const b = skeleton.bones[mesh.bones[j++]];
          const [x0, y0, w] = mesh.positions.subarray(m, m + 3);
          m += 3;
          x += (b.a * x0 + b.b * y0 + b.worldX) * w;
          y += (b.c * x0 + b.d * y0 + b.worldY) * w;
          group.push(b);
        }
        const factor = bare
          ? (sign * 37 - x) * smooth(682, 718, 729 - y)
          : sign * smooth(444, 673, 729 - y);
        for (const bone of group) weights.push({ bone, factor });
      }
      pieces.push({ slot, offsets, weights, bare });
    }
  }
  return (delta, curl) => {
    for (const { slot, offsets, weights, bare } of pieces) {
      const shift = bare ? curl : delta;
      if (!shift) {
        slot.deform = [];
        continue;
      }
      let k = 0;
      for (const { bone: b, factor } of weights) {
        const local = (shift * factor) / (b.a * b.d - b.b * b.c);
        offsets[k++] = b.d * local;
        offsets[k++] = -b.c * local;
      }
      slot.deform = offsets;
    }
    // Gather the loose cotton around the ankle as the narrower shoes
    // appear. Leave the inside of the trouser seam and the knees in place.
    if (curl) {
      const cloth = trousers.deform;
      for (let i = 0; i < cloth.length; i += 2) {
        const x = cloth[i],
          y = 729 - cloth[i + 1];
        cloth[i] +=
          (37 * Math.sign(x) - x) * curl * smooth(577, 681, y) * smooth(0, 13, Math.abs(x));
      }
    }
    if (!delta) return;
    for (const id of [
      "cx.heel.r",
      "cx.shoe.r",
      "cx.jewel",
      "cx.heel.l",
      "cx.shoe.l",
      "cx.garter",
    ]) {
      const points = slots.get(id).deform;
      const dx =
        id === "cx.garter" ? -delta * smooth(444, 673, 516) : id.endsWith(".l") ? delta : -delta;
      for (let j = 0; j < points.length; j += 2) points[j] += dx;
    }
  };
}
// The lifted wrist gathers a little of the hanging bell at the elbow.
export function tuck(actor, slot, side, amount) {
  if (!amount) return;
  const arm = actor.bone(`forearm${side}`),
    wrist = actor.bone(`wrist${side}`);
  const dx = wrist.x - arm.x,
    dy = wrist.y - arm.y,
    length = Math.hypot(dx, dy);
  const nx = -dy / length,
    ny = dx / length;
  const pts = slot.deform;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i] - arm.x,
      y = pts[i + 1] - arm.y;
    const across = nx * x + ny * y;
    // Compress the excess width smoothly without doubling a row of ink
    // back onto its neighbour. Everything inside the forearm stays put.
    const excess = Math.max(0, Math.abs(across) - 14);
    const weight = smooth(length - 16, 12, (dx * x + dy * y) / length);
    const d = Math.sign(across) * (excess - 8 * (1 - Math.exp(-excess / 8))) * weight * amount;
    pts[i] -= nx * d;
    pts[i + 1] -= ny * d;
  }
}

// The clasp is lower than any of the eight working gestures. Fold the
// sleeve lengthwise on the forearm rather than leaving two open bells
// face-on at the waist. Row zero is also the seam of the inside lining.
export function clasp(actor, slots, side, strength) {
  const sign = side === ".r" ? -1 : 1;
  const arm = actor.bone(`forearm${side}`),
    wrist = actor.bone(`wrist${side}`);
  const dx = sign * (wrist.x - arm.x),
    dy = arm.y - wrist.y;
  const length = Math.hypot(dx, dy);
  const nx = dy / length,
    ny = -dx / length;
  const cloth = slots.get(`cx.sleeve${side}`).deform;
  const outline = slots.get(`cx.edging${side}`).deform;
  const across = 28,
    down = 24,
    stride = across + 1;
  for (let column = 0; column <= across; column++) {
    const u = column / across,
      drop = (1 - u) ** 2;
    const width = 19 * (1 - 2 * u) + 13 * drop;
    const along = -5 - 6 * Math.sin(Math.PI * u) + 19 * drop;
    const ex = arm.x + sign * (nx * width - ny * along);
    const ey = arm.y - (ny * width + nx * along);
    for (let row = 1; row <= down; row++) {
      const t = row / down,
        bend = 4 * t * (1 - t),
        i = 2 * (row * stride + column);
      const x = mix(cloth[2 * column], ex, t) + sign * bend * 2;
      const y = mix(cloth[2 * column + 1], ey, t) - bend * 7 * drop;
      cloth[i] = mix(cloth[i], x, strength);
      cloth[i + 1] = mix(cloth[i + 1], y, strength);
    }
  }
  // Trace the same boundary as the front panel, keeping the thickness of
  // the line independent of the changing width of the material.
  const count = outline.length / 4;
  function at(i) {
    const dist = ((i + count - 1) % (count - 1)) / across;
    const edge = Math.floor(dist),
      q = dist - edge;
    const a = [0, across, down * stride + across, down * stride][edge];
    const d = [1, stride, -1, -stride][edge];
    const j = q * (edge % 2 ? down : across);
    const u = 2 * (a + d * Math.floor(j)),
      v = u + 2 * d;
    return [0, 1].map((k) => mix(cloth[u + k], cloth[v + k], j % 1));
  }
  for (let i = 0; i < count; i++) {
    const [x, y] = at(i),
      [ax, ay] = at(i - 0.35),
      [bx, by] = at(i + 0.35);
    const tx = bx - ax,
      ty = by - ay,
      width = 0.61 / (Math.hypot(tx, ty) || 1);
    const ox = (outline[i * 2] + outline[(i + count) * 2]) * 0.5;
    const oy = (outline[i * 2 + 1] + outline[(i + count) * 2 + 1]) * 0.5;
    for (const j of [0, 1]) {
      const k = 2 * (i + j * count),
        s = (2 * j - 1) * width;
      // Midline follows the fabric even while rotating into the clasp.
      outline[k] = x + mix(outline[k] - ox, sign * ty * s, strength);
      outline[k + 1] = y + mix(outline[k + 1] - oy, -sign * tx * s, strength);
    }
  }
}
// Grids from homewear/garment.mjs. The blouse side pin sits on the
// painted seam at row 16. The first row in front of the blouse is 45.
const armholePin = 2 * (16 * 19 + 18);
const sleeveIndex = (row, column) => 2 * (row * 21 + column);
function cubic(p, a, b, q, t) {
  const u = 1 - t;
  return u * u * u * p + 3 * t * u * (u * a + t * b) + t * t * t * q;
}

// On the open palm the cotton stripe is twice as wide as the bracelet.
// Draw both lips of the stripe onto the corresponding bracelet edges
// before the light crosses them. Otherwise the outer corners float free.
function gatherCuff(slots, side, strength) {
  if (!strength) return;
  const straight = slots.get(`pj.sleeve${side}0`).deform;
  const bent = slots.get(`pj.sleeve${side}1`).deform;
  // The homewear fitter reverses the columns of the two bent-arm
  // drawings when the palm turns outwards. They share a single grid.
  const panels = bent === straight ? [straight] : [straight, bent];
  const band = slots.get(`cx.cuff${side}`).deform;
  for (let col = 0; col <= 20; col++) {
    const u = col / 20;
    for (const axis of [0, 1]) {
      // Sample the ends and the raised centre of each embroidered edge.
      const edge = (row) => {
        const i = row * 66 + axis;
        const a = band[i + 64],
          b = band[i];
        return mix(a, b, u) + 4 * u * (1 - u) * (band[i + 32] - (a + b) / 2);
      };
      const top = edge(0),
        lip = edge(14);
      for (const cloth of panels) {
        const column = cloth === straight ? col : 20 - col;
        const delta = top - cloth[sleeveIndex(80, column) + axis];
        for (let row = 57; row <= 88; row++) {
          const i = sleeveIndex(row, column) + axis;
          const target =
            row < 80 ? cloth[i] + delta * smooth(56, 80, row) : mix(top, lip, (row - 80) / 8);
          cloth[i] = mix(cloth[i], target, strength);
        }
      }
    }
  }
}

// The returning gesture puts both forearms in front of the blouse. Keep
// the shoulder tucked behind it, but bring the inside edge round at the
// armhole rather than cutting it off at the bottom of the pocket.
function foldedCotton(actor, slots, side, strength) {
  if (!strength) return;
  const sign = side === ".r" ? -1 : 1;
  const sleeve = `pj.sleeve${side}`;
  const cloth = slots.get(sleeve + 0).deform;
  const elbow = actor.bone(`forearm${side}`);
  const wrist = actor.bone(`wrist${side}`);
  const armhole = slots.get(`pj.blouse${side}`).deform;
  const inner = [sign * armhole[armholePin] - 1.8, 729 - armhole[armholePin + 1]];
  const outer = [sign * elbow.x + 19, 729 - elbow.y - 14];
  const angle = Math.atan2(sign * (elbow.x - wrist.x), elbow.y - wrist.y);
  const c = Math.cos(angle * 0.76),
    s = Math.sin(angle * 0.76);
  const x = sign * wrist.x,
    y = 729 - wrist.y;
  // The four paintings share a grid. Use the continuous cotton panel for
  // this shallow front fold so there is just one seam and one cuff stripe.
  for (const section of [".cap", "", ".rim"]) {
    for (let i = 0; i < 4; i++) {
      const slot = slots.get(sleeve + i + section);
      slot.color[3] = mix(slot.color[3], i === 0 ? 1 : 0, strength);
    }
  }
  slots.get(`${sleeve}3.inside`).color[3] *= 1 - strength;
  for (let col = 0; col <= 20; col++) {
    const u = col / 20;
    const startX = mix(outer[0], inner[0], u),
      startY = mix(outer[1], inner[1], u);
    const d = (1 - 2 * u) * 26.5;
    const bandX = x + 12 * s + d * c,
      bandY = y - 12 * c + d * s;
    const first = sleeveIndex(16, col);
    const sx = sign * cloth[first],
      sy = 729 - cloth[first + 1];
    for (let row = 17; row <= 88; row++) {
      let px, py;
      if (row <= 45) {
        const q = (row - 16) / 29;
        px = cubic(sx, sx + 3, startX - 9 * u, startX, q);
        py = mix(sy, startY, q);
      } else if (row < 80) {
        const q = (row - 45) / 35;
        px = cubic(startX, startX - 2, bandX + 30 * s, bandX, q);
        py = cubic(startY, startY + 24, bandY - 30 * c, bandY, q);
      } else {
        const v = (row - 80) / 8,
          drop = v * (25 - 2.5 * (2 * u - 1) ** 2);
        px = bandX - drop * s;
        py = bandY + drop * c;
      }
      const i = sleeveIndex(row, col);
      cloth[i] = mix(cloth[i], sign * px, strength);
      cloth[i + 1] = mix(cloth[i + 1], 729 - py, strength);
    }
  }
}

// The front panel starts at row 45. Keep its inner ink connected to
// the side of the shirt throughout the release, until the arm swings clear.
function armholeJoin(slots, side, t) {
  const strength = sweep(t, 1.79, 1.844, 2.03, 2.136);
  if (!strength) return;
  const sign = side === ".r" ? -1 : 1;
  const cloth = slots.get(`pj.sleeve${side}0`).deform;
  const blouse = slots.get(`pj.blouse${side}`).deform;
  const end = sleeveIndex(45, 20);
  const drop = blouse[armholePin + 1] - cloth[end + 1];
  // The shirt's pocket side has a narrower allowance.
  const x = sign * blouse[armholePin] - 1.8 + smooth(6, 38, drop) * (sign < 0 ? 3.4 : 1.12);
  const offset = sign * Math.max(0, x - sign * cloth[end]) * strength;
  for (let row = 31; row < 67; row++) {
    const move = offset * smooth(31, 45, row) * smooth(67, 45, row);
    for (let col = 1; col <= 20; col++) cloth[sleeveIndex(row, col)] += (move * col) / 20;
  }
}

function follow(actor, slots, t, enter) {
  const hem = enter
    ? sweep(t, 1.071, 1.641, 1.725, 2.175) - 0.049 * sweep(t, 2.145, 2.25, 2.29, 2.46)
    : -0.18 * sweep(t, 0.12, 0.991, 1.36, 1.75);
  const sleeve = enter
    ? sweep(t, 0.85, 1.57, 1.73, 2.17) - 0.074 * sweep(t, 2.11, 2.24, 2.28, 2.45)
    : -0.19 * sweep(t, 0.08, 0.458, 1.011, 1.54);
  const breeze = enter ? sweep(t, 1.01, 1.67, 1.757, 2.18) : 0;
  const gather = enter ? 0.44 * sweep(t, 0.71, 0.9, 1.868, 2.114) : 0;
  const joined = enter ? 0 : sweep(t, 0.135, 0.263, 1.11, 1.35);
  if (joined) for (const side of [".r", ".l"]) clasp(actor, slots, side, joined);
  const low = actor.bone("hips").x;
  for (const [id, slot] of slots) {
    if (!slot.deform?.length) continue;
    const pts = slot.deform;
    if (/^cx\.(train|gown|lining)$/.test(id)) {
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i] - low,
          y = 729 - pts[i + 1];
        // The actual slit is to the left of centre. Distribute the swing
        // between its two inner edges, outside all three rosettes. The back
        // lining carries less lift and stays attached between both shoes.
        const rear = id === "cx.lining";
        const side = rear ? 2 * smooth(-114, 114, x) - 1 : 2 * smooth(-47, 19, x) - 1;
        // The hanging waist charm is painted on the right panel. Let the
        // cloth fan out below it instead of bending the chain with the slit.
        const front = id === "cx.gown" && side > 0;
        const theta =
          side *
          hem *
          (rear ? 0.13 : front ? 0.354 : 0.323) *
          (front ? smooth(515, 604, y) : smooth(472, 574, y));
        const cos = Math.cos(theta),
          sin = Math.sin(theta);
        const dx = x - 41 * side,
          dy = y - (front ? 482 : 458);
        const flap = breeze * smooth(553, 654, y) * smooth(70, 169, Math.abs(x));
        pts[i] += dx * (cos - 1) + dy * sin;
        pts[i + 1] += dy * (1 - cos) + dx * sin + flap * (7 + 2 * Math.cos(x * 0.057));
      }
      continue;
    }
    if (/^cx\.(sleeve|pleat|edging)\./.test(id)) {
      tuck(actor, slot, id.slice(-2), gather);
      continue;
    }
    if (!/^cx\.(silk|reverse|bias|inner|knot)\./.test(id)) continue;
    const sign = id.endsWith(".r") ? -1 : 1;
    const elbow = actor.bone(`forearm${id.slice(-2)}`);
    const anchor = 729 - elbow.y;
    for (let i = 0; i < pts.length; i += 2) {
      const drop = 729 - pts[i + 1] - anchor;
      const angle = (sign < 0 ? 0.55 : 0.515) * sleeve * smooth(6, 115, drop);
      const across = (pts[i] - elbow.x) * sign;
      pts[i] += sign * (drop * Math.sin(angle) + across * (Math.cos(angle) - 1));
      pts[i + 1] += drop * (1 - Math.cos(angle)) + across * Math.sin(angle);
    }
  }
}

export function wardrobe(actor, orders) {
  const { skeleton } = actor;
  const slots = new Map(skeleton.slots.map((s) => [s.data.id, s]));
  const home = orders.default.map((id) => slots.get(id));
  const codex = orders.codex.map((id) => slots.get(id));
  dress(actor);
  fitGarment(actor, []);
  const register = shoes(actor, slots);
  return {
    sample(enter, t, idleTime) {
      // Start at the actual breath/blink on screen. Mix the bones before
      // fitting the clothes so a lifting hand never has a second outline.
      const weight = idleTime ? smooth(0, 0.08, t) : 1;
      if (weight < 1) {
        actor.play(enter ? "idle" : "codexIdle", { loop: true, mix: 0 });
        actor.update(idleTime);
      }
      if (weight > 0) {
        actor.play(enter ? "intoCodex" : "intoHomewear", {
          loop: false,
          mix: weight < 1 ? t / weight : 0,
        });
        actor.update(t);
      }
      const contact = enter
        ? sweep(t, 1.01, 1.334, 1.766, 2.149)
        : sweep(t, 0.545, 1.026, 1.241, 1.58);
      const curl = enter
        ? sweep(t, 1.236, 1.349, 1.518, 1.639)
        : sweep(t, 0.921, 1.035, 1.208, 1.332);
      register((footInset - 3) * contact, 0.31 * curl);
      follow(actor, slots, t, enter);
      if (enter) {
        const tighten = sweep(t, 0.603, 0.826, 0.945, 1.071);
        for (const side of [".r", ".l"]) gatherCuff(slots, side, tighten);
      } else {
        const clasped = sweep(t, 0.18, 0.37, 1.789, 1.957);
        for (const side of [".r", ".l"]) {
          foldedCotton(actor, slots, side, clasped);
          armholeJoin(slots, side, t);
        }
      }
    },
    camera(height, enter, t) {
      const p = homewearCamera(height),
        c = codexCamera(height);
      const weight = enter ? smooth(0.15, 1.47, t) : smooth(1.62, 0.27, t);
      return { x: mix(p.x, c.x, weight), y: p.y, zoom: p.zoom };
    },
    pose(id, draw) {
      const previous = skeleton.drawOrder;
      skeleton.drawOrder = id === "codex" ? codex : home;
      try {
        draw();
      } finally {
        skeleton.drawOrder = previous;
      }
    },
  };
}
