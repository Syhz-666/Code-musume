import { claudeCamera, dressClaude, installClaude } from "../../claude/garment.mjs";
import { fitGarment } from "../../codex/fitting.mjs";
import { mix, smooth } from "../../codex/garment.mjs";
import { codexCamera } from "../../codex/timeline.mjs";
import { dress, homewearCamera } from "../../homewear/garment.mjs";
import { clasp, patterns, shoes, tuck } from "../wardrobe.mjs";
import { entryPlayer } from "./entry.mjs";
import { routes } from "./routes.mjs";
import { composeActions } from "./takes.mjs";

export function prepare(data, art, clips, rests) {
  // Keep the skirt's bare-leg cut and the cuffs' front edges local to
  // their own passes. Only the weighted face, hands and hair are shared.
  const s = data.skeleton;
  const cc = { ...s, slots: s.slots.map((slot) => ({ ...slot })) };
  installClaude({ ...data, skeleton: cc }, art);
  const orders = patterns(data, art);
  const names = new Set(s.slots.map((s) => s.id));
  orders.claude = [];
  for (const slot of cc.slots) {
    if (!slot.attachment) continue;
    if (!names.has(slot.id)) s.slots.push(slot);
    orders.claude.push(slot.id);
  }
  // A forearm reaching the collar is closer than the fall of hair.
  // Keep the hair in front of the shoulder, behind the lower sleeve.
  const pink = orders.default;
  pink.splice(pink.indexOf("temple.r"), 1);
  pink.splice(pink.indexOf("pj.sleeve.r0"), 0, "temple.r");
  // Fasten the bow to the hair in both passes. Its own emergence controls
  // its size and colour without cutting off the tassel at the moving edge.
  for (const key of ["default", "codex"]) {
    const layers = orders[key];
    layers.splice(layers.indexOf("hand.r"), 0, "cc.flower");
  }
  composeActions(data, clips, rests);
  const live = new Set(s.slots.map((s) => s.id));
  const skin = s.skins[0].attachments;
  for (const id of Object.keys(skin)) if (!live.has(id)) delete skin[id];
  const paths = new Set(
    Object.values(skin).flatMap((parts) => Object.values(parts).map((v) => v.path)),
  );
  for (const id of Object.keys(data.images)) if (!paths.has(id)) delete data.images[id];
  return orders;
}

const cameras = { default: homewearCamera, claude: claudeCamera, codex: codexCamera };
const sweep = (f, a, b, c, d) => smooth(a, b, f) * smooth(d, c, f);
function gust(id, f) {
  switch (id) {
    case "blossom":
      return sweep(f, 48, 69, 72, 86) - 0.069 * sweep(f, 83, 88, 88, 95);
    case "unfold":
      return (
        sweep(f, 42, 57, 76, 92) * (1 + 0.045 * Math.sin(0.384 * (f - 54))) -
        0.07 * sweep(f, 89, 93, 94, 101)
      );
    case "unwind":
      return -0.2 * sweep(f, 29, 47, 51, 59);
    case "cascade":
      return 0.22 * sweep(f, 19, 33, 37, 56);
  }
}

// Rotate the two outside skirt panels about the sash, keeping the band,
// the projecting bow knots and the boot soles registered. The rosettes
// follow their own panel while the ends of the ribbons lag the turn.
function overskirt(slots, id, f) {
  const swing = gust(id, f),
    trailing = gust(id, f - 2.6);
  const cloth = slots.get("cc.skirt").deform;
  if (swing || trailing)
    for (let i = 0; i < cloth.length; i += 2) {
      const x = cloth[i] - 2,
        y = 729 - cloth[i + 1],
        ax = Math.abs(x),
        side = Math.sign(x);
      // The drawing includes boots in the last rows. Stop the turn at
      // the ruffle and leave both shafts and soles at the fitted width.
      if (y >= 646) continue;
      const outside = mix(smooth(12, 78, ax), smooth(60, 121, ax), smooth(550, 642, y));
      const fan = smooth(410, 487, y) * outside;
      const fall = smooth(508, 621, y);
      const delayed = mix(swing, trailing, fall * 0.6);
      const angle = fan * (0.352 * delayed + 0.045 * side * (trailing - swing));
      const dx = ax - 36,
        dy = y - 411,
        c = Math.cos(angle),
        s = Math.sin(angle);
      const sway = (trailing - swing) * smooth(507, 570, y) * smooth(46, 88, ax);
      cloth[i] += side * (dx * (c - 1) + dy * s + 13 * sway);
      cloth[i + 1] +=
        dx * s + dy * (1 - c) + delayed * fall * outside * 3.2 * Math.cos(x * 0.063 + 0.3 * f);
    }
  const pin = slots.get("cc.flower").deform;
  const pinAlpha = {
    blossom: smooth(48, 54, f),
    unwind: smooth(41, 32, f),
    unfold: smooth(46, 52, f),
    cascade: smooth(34, 26, f),
  }[id];
  slots.get("cc.flower").color[3] = pinAlpha;
  const twist = id === "unwind" ? sweep(f, 13, 26, 29, 43) : 0;
  const breeze = (id === "blossom" || id === "unfold" ? 1 : 0) * (0.61 * swing + 0.39 * trailing);
  const ox = pin[2 * 5],
    oy = pin[2 * 5 + 1];
  for (let i = 0; i < pin.length; i += 2) {
    const dx = pin[i] - ox,
      dy = oy - pin[i + 1];
    const scale = 0.74 + 0.26 * pinAlpha + 0.077 * Math.sin(Math.PI * pinAlpha);
    pin[i] += dx * (scale - 1);
    pin[i + 1] -= dy * (scale - 1);
    const a = smooth(36, 145, dy) * (0.24 * breeze + 0.14 * twist);
    pin[i] += dy * Math.sin(a) + dx * (Math.cos(a) - 1);
    pin[i + 1] += dy * (1 - Math.cos(a)) + dx * Math.sin(a);
  }
  const cape = slots.get("cc.cape").deform;
  const flutter = swing - trailing;
  for (let i = 0; i < cape.length; i += 2) {
    const lift = smooth(34, 91, Math.abs(cape[i])) * smooth(306, 364, 729 - cape[i + 1]);
    cape[i + 1] += lift * (3.21 * swing + 12.3 * flutter);
  }
}

// As the raised palm turns down, both sides of the sleeve turn about
// one stitched point. Bring the appliqué to the crease, then let the
// embroidery painted on the other face emerge from that same crease.
function rollHem(slots, f) {
  if (f <= 70.8 || f >= 78.4) return;
  const flower = slots.get("cx.knot.r");
  const roll = smooth(70.88, 73.2, f);
  if (roll && flower.color[3]) {
    const v = flower.deform,
      center = v[0],
      slip = 4.8 * roll + 5.9 * smooth(72, 73.2, f);
    flower.color[3] *= smooth(73.2, 72.8, f);
    for (let i = 0; i < v.length; i += 2) {
      v[i] -= slip + (v[i] - center) * 0.6 * roll;
      v[i + 1] -= 14 * roll;
    }
  }
  // Take up the slack only in the last eleven rows of the silk cut.
  const front = slots.get("cx.silk.r").deform;
  const tuck = sweep(f, 70.8, 72.68, 73.28, 75.08);
  const release = sweep(f, 74.8, 76, 76.4, 78.4);
  const stride = 2 * 29;
  for (let row = 84; row <= 94; row++) {
    const w = smooth(83, 93, row);
    for (let j = row * stride; j < (row + 1) * stride; j += 2) {
      front[j] += w * (-10.75 * tuck + 1.65 * release);
      front[j + 1] -= 3.6 * w * tuck;
    }
  }
}

function silk(actor, slots, id, f) {
  const opening = id === "cascade";
  if (!opening) {
    const closed = sweep(f, 12.3, 16.6, 40.7, 44.2);
    if (closed) for (const side of [".r", ".l"]) clasp(actor, slots, side, 0.91 * closed);
  }
  const spread = opening
    ? sweep(f, 38, 56, 59, 74) - 0.16 * sweep(f, 70, 79, 80, 94)
    : 0.096 * sweep(f, 8, 17, 19, 28) - 0.33 * sweep(f, 20, 34, 40, 56);
  const arms = opening
    ? [
        0.24 * sweep(f, 33, 49, 55, 70) +
          0.18 * sweep(f, 63, 73, 74, 84) -
          0.057 * sweep(f, 80, 87, 89, 99),
        0.064 * sweep(f, 37, 51, 56, 73) - 0.015 * sweep(f, 70, 75, 77, 85),
      ]
    : [1, 0.95].map(
        (k) =>
          k *
          (0.243 * sweep(f, 8, 16, 18, 24) -
            0.427 * sweep(f, 19, 29, 39, 50) +
            0.19 * sweep(f, 44, 51, 55, 67)),
      );
  const gather = opening ? 0.54 * sweep(f, 25, 42, 66, 79) : 0;
  for (const [key, slot] of slots) {
    if (!key.startsWith("cx.") || !slot.deform.length) continue;
    const pts = slot.deform;
    const long = /^cx\.(silk|inner|bias|reverse|knot)\./.test(key);
    const bell = /^cx\.(sleeve|pleat|edging)\./.test(key);
    if (long || bell) {
      const side = key.endsWith(".r") ? -1 : 1;
      const anchor = actor.bone(`forearm${key.slice(-2)}`);
      const tilt = arms[side < 0 ? 0 : 1];
      const retract = opening ? 0 : smooth(43.9, 48.6, f);
      const hang = opening ? 0 : sweep(f, 19, 28, 40, 50);
      const drawn = opening || !long ? 0 : sweep(f, 17, 25, 40, 45);
      const swing = opening ? 0 : sweep(f, 8, 16, 18, 24);
      if (bell && opening && side < 0) tuck(actor, slot, key.slice(-2), gather);
      for (let i = 0; i < pts.length; i += 2) {
        const dy = anchor.y - pts[i + 1],
          dx = (pts[i] - anchor.x) * side;
        // The two long ends trail the hands. Keep the near folds at
        // the waist but let their embroidered tips drop to either side
        // of the knee instead of folding across the other panel.
        const bend = hang * (0.14 * smooth(117, 281, dy) - 0.178 * smooth(244, 106, dy));
        const angle = (tilt + bend - 0.42 * swing * smooth(248, 90, dy)) * smooth(1, 92, dy);
        // Preserve the order of the pleats even at full contraction.
        const fold = dy <= 0 ? 1 : mix(1, 17 / (17 + dy), retract);
        pts[i] += side * ((dy * Math.sin(angle) + dx * Math.cos(angle)) * fold - dx);
        pts[i + 1] += dy - (dy * Math.cos(angle) - dx * Math.sin(angle)) * fold;
        if (drawn && dy > 0) {
          // When the wrists meet, the silk falls towards the palms. Keep
          // the two folds apart where they pass in front of the waist.
          const q = drawn * smooth(4, 76, dy);
          pts[i] -= side * q * 22;
          pts[i + 1] += q * (15 + 19 * smooth(109, 232, dy));
        }
      }
    } else if (/^cx\.(train|lining|gown)$/.test(key)) {
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i],
          y = 729 - pts[i + 1],
          side = 2 * smooth(-54, 17, x) - 1;
        const amount = smooth(503, 619, y);
        const a = 0.087 * spread * side * amount;
        const fold = opening
          ? 0
          : 0.27 * smooth(42, 52, f) * smooth(37, 161, Math.abs(x)) * smooth(453, 624, y);
        pts[i] -= fold * x;
        pts[i] += (y - 485) * Math.sin(a) + (x - 40 * side) * (Math.cos(a) - 1);
        pts[i + 1] += (y - 485) * (1 - Math.cos(a)) + (x - 40 * side) * Math.sin(a);
      }
    }
  }
  if (opening) rollHem(slots, f);
}

// Match the 20 cells across a sleeve in homewear/garment.mjs.
const cottonColumns = 20;

// The cotton drawing has a roomy, round elbow. Gather its outside fold
// into the narrower puff as the hand turns up. All four paintings share
// two meshes; tuck each only once and leave the wrist lip in place.
function gatherElbow(actor, slots, amount, returning) {
  if (!amount) return;
  const shoulder = actor.bone("arm.r");
  const elbow = actor.bone("forearm.r");
  const wrist = actor.bone("wrist.r");
  const dx = (shoulder.x + wrist.x) / 2 - elbow.x;
  const dy = (shoulder.y + wrist.y) / 2 - elbow.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const stride = 2 * (cottonColumns + 1);
  const panels = new Set([slots.get("pj.sleeve.r0").deform, slots.get("pj.sleeve.r1").deform]);
  for (const panel of panels) {
    for (let row = 29; row <= 68; row++) {
      const gather = amount * sweep(row, 29, 46, 53, 68);
      for (let i = row * stride; i < (row + 1) * stride; i += 2) {
        const x = panel[i] - elbow.x,
          y = panel[i + 1] - elbow.y;
        const outside = gather * smooth(17, -4, (x * dx + y * dy) / length);
        panel[i] += outside * (returning ? -4.2 - 0.045 * x : 0.036 * dx - 0.37 * x);
        panel[i + 1] += outside * (0.036 * dy - 0.39 * y);
      }
    }
  }
}

export function tailor(actor, orders, clocks) {
  const { skeleton } = actor;
  const slots = new Map(skeleton.slots.map((s) => [s.data.id, s]));
  const layers = Object.fromEntries(
    Object.entries(orders).map(([k, list]) => [k, list.map((id) => slots.get(id))]),
  );
  // Forearms cross the collar and hair. Keep the hand between the sleeve
  // lining and its lip in both outfits, even while the cuff is rolling over.
  const forearm = ({ data: { id } }) =>
    id.startsWith("hand.") ||
    id.startsWith("cc.cuff.") ||
    (id.startsWith("pj.sleeve.") && !id.endsWith(".cap"));
  for (const id of ["default", "claude"]) {
    layers[`${id}.body`] = layers[id].filter((slot) => !forearm(slot));
    layers[`${id}.arms`] = layers[id].filter(forearm);
  }
  // Two separately antialiased edges would leave a hairline through the
  // cotton elbow. Give only this pass a seam allowance of two mesh rows.
  const seams = layers["default.body"]
    .filter((slot) => slot.data.id.endsWith(".cap"))
    .map((cap) => {
      const mesh = skeleton.slotAttachment(cap);
      const lower = skeleton.slotAttachment(slots.get(cap.data.id.slice(0, -4)));
      const original = mesh.triangles;
      const stitch = lower.triangles.subarray(0, 2 * cottonColumns * 6);
      const joined = new Uint16Array(original.length + stitch.length);
      joined.set(original);
      joined.set(stitch, original.length);
      return { mesh, original, joined };
    });
  dress(actor);
  fitGarment(actor, [clocks.codex]);
  dressClaude(actor);
  const sample = entryPlayer(actor, clocks);
  const feet = shoes(actor, slots);
  const tails = layers.codex.filter((slot) =>
    /^cx\.(silk|inner|bias|reverse|knot)\./.test(slot.data.id),
  );
  // During the release, draw the long ends behind the linen sleeves
  // in both passes. The wave cannot detach a tip from the wrist.
  layers.draped = layers.claude.flatMap((slot) =>
    slot.data.id === "cc.skirt" ? [slot, ...tails] : [slot],
  );
  let fall = 1;
  return {
    sample(id, t, height, idleTime) {
      sample(id, t, idleTime);
      const f = Math.max(0, t) * 24;
      overskirt(slots, id, f);
      fall = id === "unfold" ? smooth(48.7, 47.1, f) : 1;
      if (id === "unfold" || id === "cascade") {
        // Only move the silk fitting's whole insteps during the boot swap.
        const u = id === "unfold" ? sweep(f, 35, 46, 55, 70) : sweep(f, 41, 52, 58, 76);
        feet(10.6 * u, 0);
        silk(actor, slots, id, f);
      } else {
        const tuck = id === "blossom" ? sweep(f, 50.5, 55.5, 58, 64) : sweep(f, 38, 44, 45.7, 51);
        gatherElbow(actor, slots, tuck, id === "unwind");
        // Gather the loose cotton at the ankles. Move each boot as
        // one piece while its toe passes the smaller bare foot.
        const waft = id === "blossom" ? sweep(f, 60, 66, 72, 84) : sweep(f, 43, 55, 63, 69);
        feet(0, 0.29 * waft);
        if (id === "unwind") {
          // Tuck the trousers inside the lace at the boot opening.
          const cotton = slots.get("pj.trousers").deform;
          const amount = 0.34 * sweep(f, 47, 51, 57, 60.4);
          for (let i = 0; i < cotton.length; i += 2) {
            const y = 729 - cotton[i + 1],
              x = cotton[i];
            const pinch = smooth(590, 650, y) * smooth(686, 655, y);
            cotton[i] += amount * pinch * (Math.sign(x) * 37 - x) * smooth(0, 11, Math.abs(x));
          }
        }
        const pts = slots.get("cc.skirt").deform;
        for (let j = 0; j < pts.length; j += 2) {
          const side = 2 * smooth(-10, 11, pts[j]) - 1;
          pts[j] += waft * smooth(605, 665, 729 - pts[j + 1]) * (side * 10 - 1.4);
        }
      }
      const { from, to } = routes[id];
      const a = cameras[from](height),
        b = cameras[to](height);
      return { ...a, x: mix(a.x, b.x, smooth(9, 82, f)) };
    },
    withOutfit(id, draw) {
      const saved = skeleton.drawOrder;
      skeleton.drawOrder = layers[id];
      if (id === "default.body") for (const seam of seams) seam.mesh.triangles = seam.joined;
      const opacities =
        (id === "codex" || id === "draped") && fall < 1 ? tails.map((slot) => slot.color[3]) : null;
      if (opacities) for (const slot of tails) slot.color[3] *= fall;
      try {
        return draw();
      } finally {
        if (id === "default.body") for (const seam of seams) seam.mesh.triangles = seam.original;
        if (opacities)
          tails.forEach((slot, i) => {
            slot.color[3] = opacities[i];
          });
        skeleton.drawOrder = saved;
      }
    },
  };
}
