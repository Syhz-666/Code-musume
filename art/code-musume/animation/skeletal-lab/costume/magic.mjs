import { mix, smooth } from "../codex/garment.mjs";

// Model coordinates, Y down. All particles are functions of the animation
// clock, so a seek or a cancelled change brings back the very same sparks.
const tau = 2 * Math.PI;
const seed = (n) => {
  const x = Math.sin(n * 45.78 + 1.308) * 1989.352;
  return x - Math.floor(x);
};
const sky = "#88dcff",
  mint = "#a1f6fc",
  ice = "#f2fdff",
  blush = "#ffd8e4";
const colors = [ice, mint, sky, "#ffffff", blush];
const windowAt = (time, a, b, c, d) => smooth(a, b, time) * smooth(d, c, time);

export function light(g, x, y, rx, ry, color, strength) {
  // The desktop camera ends at model row 759. Roll off inside that line,
  // especially when the lowest halo brushes the soles on a dark desktop.
  ry = Math.min(ry, 755 - y);
  if (strength <= 0 || rx <= 0 || ry <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.41, `${color}a0`);
  gradient.addColorStop(1, `${color}00`);
  g.globalAlpha *= strength;
  g.fillStyle = gradient;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

export function star(g, x, y, size, angle, color) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, -size);
  for (let j = 0; j < 4; j++) {
    g.quadraticCurveTo(size * 0.12, -size * 0.12, size, 0);
    g.rotate(Math.PI / 2);
  }
  g.fill();
  g.restore();
}

export function wave(actor, enter, t) {
  const bone = (id) => {
    const b = actor.bone(id);
    return [b.x, 729 - b.y];
  };
  const [cx, cy] = bone("chest");
  const x = cx,
    y = cy - 22;
  // Leave room to read the collar, sleeves and hem in succession. Keep the
  // acting clock intact: the returning gesture should still open its eyes
  // and release its hands on the same beats as the original.
  const a = enter ? 0.318 : 0.298,
    b = enter ? 1.85 : 1.765;
  const phase = Math.min(1, Math.max(0, (t - a) / (b - a)));
  const radius = enter ? phase * 484 : 149 * smooth(a, 1.067, t);
  // Travel at a steady rate through the visible part of the skirt. Easing
  // at both ends spends most of the time outside the actual silhouette.
  const skirt = Math.min(415, Math.max(0, (b - t) * 428));
  const wrists = [".r", ".l"].map((side) => bone(`wrist${side}`));
  const glow = enter ? windowAt(t, 0.15, 0.61, 1.62, 2.06) : windowAt(t, 0.15, 0.57, 1.494, 1.88);
  return { enter, t, x, y, phase, radius, skirt, wrists, glow };
}

// Pick up a blue reflection in the tips of the hair and the falling folds.
// This pass uses the dressed character's alpha. It can neither add a
// background nor make the lit parts of the hair more opaque.
export function reflection(g, { x, y, t, enter, wrists, radius: r }) {
  const amount = enter
    ? windowAt(t, 0.31, 0.866, 1.08, 1.74)
    : windowAt(t, 0.191, 0.51, 0.75, 1.23);
  if (!amount) return;
  g.save();
  g.globalCompositeOperation = "source-atop";
  if (enter) {
    const fall = smooth(0.65, 1.57, t);
    light(g, x, y + 54 + fall * 175, 182, 132 + 116 * fall, sky, amount * 0.265);
    for (const [wx, wy] of wrists) {
      light(g, wx, wy + 80, 91, 192, mint, amount * 0.34);
    }
    for (const s of [-1, 1]) {
      light(
        g,
        x + s * (87 + 101 * fall),
        y + Math.min(310, r * 0.73),
        160,
        184,
        mint,
        amount * 0.5,
      );
    }
  } else {
    const lift = smooth(0.195, 0.94, t);
    for (const s of [-1, 1]) {
      light(g, x + s * (128 + 6 * s), 394 - 123 * lift, 51, 187, sky, 0.7 * amount);
      light(g, x + s * (102 + 42 * lift), 462 - 83 * lift, 81, 118, mint, 0.81 * amount);
    }
    light(g, x, 389, 121, 94, sky, 0.26 * amount);
  }
  g.restore();
}

// A soft advancing edge around the bodice and two smaller edges following
// the wrists. Each incoming pixel takes exactly the outgoing pixel's share.
function ellipse(g, x, y, rx, ry, stops) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [q, color] of stops) grad.addColorStop(q, color);
  g.fillStyle = grad;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

export function mask(g, { x, y, radius: r, skirt, wrists, t, enter }, instep) {
  const u = Math.max(0, (r - (enter ? 23 : 20)) / r);
  ellipse(g, x, y, 1.04 * r, r, [
    [0, "#fff"],
    [u, "#fff"],
    [1, "#fff0"],
  ]);
  for (const [wx, wy] of wrists) {
    const progress = enter ? smooth(0.766, 1.142, t) : smooth(0.742, 1.055, t);
    if (progress > 0)
      ellipse(g, wx, wy, 82 * progress, 83 * progress, [
        [0, "#fff"],
        [0.54, "#fff"],
        [1, "#fff0"],
      ]);
  }
  // Gather the train inwards from its free edges, keeping it attached at
  // the waist. A downward-only wipe would leave disconnected cloth below.
  if (!enter && skirt < 415) {
    g.save();
    g.translate(x, 439);
    g.scale(0.75, 1);
    const fold = g.createRadialGradient(0, 0, Math.max(0, skirt - 30), 0, 0, skirt + 13);
    fold.addColorStop(0, "#fff0");
    fold.addColorStop(1, "#fff");
    g.fillStyle = fold;
    g.fillRect(-510, -380, 1020, 785);
    g.restore();
  }
  // Catch each toe inside the shoe before forming the embroidered knot.
  // Keep the skirt between and outside the feet on its own travelling edge.
  // Advance the shoe from the sole up, or keep it in front until the
  // trouser leg reaches it. Never cut a hole back into the moving hem.
  const step = enter ? smooth(687, 731, y + r) : smooth(683, 743, 439 + skirt);
  if (!step) return;
  instep.save();
  instep.clearRect(0, 0, 230, 186);
  instep.translate(115, -611);
  for (const s of [-1, 1])
    ellipse(instep, 37 * s, 717, 20, 42, [
      [0, "#fff"],
      [0.87, "#fff"],
      [1, "#fff0"],
    ]);
  instep.globalCompositeOperation = "destination-in";
  const edge = mix(744, 671, step);
  const wipe = instep.createLinearGradient(0, edge - 6, 0, edge + 6);
  wipe.addColorStop(0, "#fff0");
  wipe.addColorStop(1, "#fff");
  instep.fillStyle = wipe;
  instep.fillRect(-115, 611, 230, 186);
  instep.restore();
  g.save();
  if (!enter) g.globalCompositeOperation = "destination-out";
  g.drawImage(instep.canvas, -115, 611);
  g.restore();
}

// A separate rear arc leaves the body opaque. The front arc is allowed
// to pass in front of the hem but never passes over the face.
function arc(g, { enter, t }, far) {
  const alpha = enter
    ? windowAt(t, 0.856, 1.425, 1.673, 2.028)
    : windowAt(t, 0.704, 1.068, 1.472, 1.785);
  if (!alpha) return;
  const u = enter ? smooth(0.875, 1.841, t) : smooth(0.84, 1.701, t);
  const span = enter ? mix(111, 297, u) : mix(211, 39, u);
  const y = enter ? mix(435, 690, 1 - (1 - u) ** 2) : mix(703, 451, u);
  g.save();
  for (let j = 0; j < 2; j++) {
    const angle = (enter ? 1 : -1) * t * 2.15 + j * Math.PI;
    g.beginPath();
    for (let i = 0; i <= 72; i++) {
      const p = (i / 72) * Math.PI + (far ? Math.PI : 0);
      const x = (span + 10 * j) * Math.cos(p);
      const h =
        y +
        Math.sin(p) * (24 + 6 * j) +
        Math.cos(p) * (j ? 18 : -19) * (1 - u) +
        Math.sin(3 * p + angle) * 6;
      g.lineTo(x, h);
    }
    g.lineCap = "round";
    for (const [width, a, color] of [
      [25, 0.063, sky],
      [11, 0.15, mint],
      [4.8, 0.29, mint],
      [1.55, 0.85, ice],
    ]) {
      g.strokeStyle = color;
      g.globalAlpha = alpha * a * (j ? 0.64 : 1) * (far ? 0.71 : 1);
      g.lineWidth = width;
      g.stroke();
    }
  }
  g.restore();
}

export function behind(g, w) {
  if (w.glow <= 0) return;
  const { x, y, radius: r, glow, enter } = w;
  for (const s of [-1, 1]) {
    const yy = enter ? Math.min(y + r * 0.86, 652) : Math.min(438 + w.skirt * 0.74, 629);
    light(
      g,
      x + s * Math.min(53 + 0.35 * r, 176),
      yy,
      103,
      123,
      mint,
      0.217 * glow * (enter ? 1 : 0.81),
    );
  }
  arc(g, w, true);
}

function motes(g, { t, enter, glow, x, y }) {
  const n = enter ? 275 : 101;
  for (let i = 0; i < n; i++) {
    const p = seed(i * 6),
      q = seed(i * 6 + 1),
      r = seed(i * 6 + 2),
      w = seed(i * 6 + 3);
    const u = (t - (enter ? 0.23 : 0.698) - p * (enter ? 1.39 : 0.945)) / (0.52 + 0.53 * q);
    if (u <= 0 || u >= 1) continue;
    const s = i % 2 ? -1 : 1;
    const dy = (enter ? 380 : 350) * p;
    const px = x + s * ((29 + dy * 0.45) * (0.24 + r) + u * (33 + 23 * w));
    const py = (enter ? y + dy : 690 - dy * 0.8) + (q - 0.4) * 82 - u * (30 + 49 * w);
    if (py < 291 || py > 732 || Math.abs(px) > 311) continue;
    const blink = Math.sin(Math.PI * u) ** 0.75;
    const size = (i % 7 ? 1.48 + 2 * q : 4.3 + 4.1 * q) * blink;
    g.save();
    g.globalAlpha =
      blink *
      Math.min(1, glow * 3) *
      smooth(291, 319, py) *
      smooth(732, 688, py) *
      smooth(311, 279, Math.abs(px));
    if (size > 3) light(g, px, py, size * 2.6, size * 2.6, sky, 0.62);
    if (i % 3 === 1) {
      g.beginPath();
      g.arc(px, py, size * 0.8, 0, tau);
      g.fillStyle = colors[i % 4];
      g.fill();
    } else star(g, px, py, size * 1.37, (w - 0.5) * 0.67, colors[i % 5]);
    g.restore();
  }
}

// Wisps follow the two outside skirt edges. Their vertical range narrows
// into a slow curl at the hem while the lower folds are swinging out.
function hemMist(g, { t, x }) {
  const amount = windowAt(t, 0.839, 1.438, 1.637, 2.048);
  if (!amount) return;
  const down = smooth(0.755, 1.581, t),
    spread = smooth(1.304, 1.804, t);
  const floor = mix(442, 693, down);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 49; i++) {
      const q = i / 48;
      const u = q + 0.05 * Math.sin(t * 7 + q * 4);
      const travel = Math.sin(u * 3.68 - 1.13);
      const tail = smooth(0.45, 1, q),
        curl = (t - 1.45) * 4.9 + q * 7.9 + s;
      const center = 78 + down * 94 + spread * 58;
      const px = x + s * (center * (1 + 0.174 * travel) + Math.sin(curl) * 28 - tail * 82 * spread);
      const py = floor - (1 - u) * (208 - 173 * spread) + (13 + 15 * down) * Math.cos(curl) + s * 9;
      const strength = amount * Math.sin(Math.PI * q) ** 0.73 * smooth(735, 699, py);
      if (strength <= 0) continue;
      if (i % 3 === 0) light(g, px, py, 34 + seed(i) * 13, 38, mint, 0.33 * strength);
      for (let j = 0; j < 3; j++) {
        const noise = i * 7 + j;
        const rx = px + (2 * seed(noise + 1) - 1) * 32,
          ry = py + (2 * seed(noise + 2) - 1) * 31;
        const size = (1.6 + 4.2 * seed(noise)) * strength * smooth(739, 715, ry);
        if (!size) continue;
        g.save();
        g.globalAlpha = strength * 0.84;
        if (j === 1) {
          g.beginPath();
          g.arc(rx, ry, size * 0.86, 0, tau);
          g.strokeStyle = i % 3 === 0 ? ice : sky;
          g.lineWidth = 1.4;
          g.stroke();
        } else star(g, rx, ry, size, 0.3, colors[i % 4]);
        g.restore();
      }
    }
  }
}

export function front(g, w) {
  const { t, enter, x, y, radius: r, glow, wrists } = w;
  if (glow > 0) {
    const strength = glow * (enter ? 0.76 : 0.61);
    const origin = enter
      ? windowAt(t, 0.161, 0.312, 0.43, 0.672)
      : windowAt(t, 0.17, 0.351, 0.458, 0.735);
    light(g, x, y + 6, 74, 60, sky, origin * 0.72);
    light(g, x, y + 3, 42, 34, ice, origin * 0.92);
    if (origin > 0.04) star(g, x, y + 3, 22 * origin, 0.15, ice);
    const waveY = enter ? y + r - 14 : 439 + w.skirt - 14;
    // Pearl-blue vapour follows the moving edge in small overlapping
    // highlights. Keep the crown and the transparent margins untouched.
    const life = enter
      ? windowAt(t, 0.298, 0.554, 1.474, 1.793)
      : windowAt(t, 0.814, 1.071, 1.477, 1.693);
    const width = enter
      ? mix(68, 218, smooth(0.408, 1.496, t))
      : mix(48, 195, smooth(1.612, 1.009, t));
    const surface = enter ? mix(waveY, 692, smooth(625, 730, waveY)) : waveY;
    const depth = enter ? 78 * (1 - smooth(1.345, 1.638, t)) : 58;
    for (let i = -9; i <= 9; i++) {
      const q = i / 9;
      const edge = width * q;
      const h =
        surface - q * q * depth + Math.sin(9 * q + 8 * t) * 12 + Math.cos(t * 5 + q * 5) * 6;
      const dy = Math.min(712, Math.max(346, h));
      const opacity = life * strength * (1 - 0.68 * q * q);
      light(g, x + edge, dy, 46, 36 + 18 * seed(i + 49), sky, opacity * 0.23);
      light(g, x + edge, dy, 34, 25, mint, opacity * 0.42);
      light(g, x + edge, dy + 3, 20, 12, ice, opacity * 0.49);
      const shine = Math.sin(q * 4.2 + 8 * t);
      star(g, x + edge, dy + 19 * shine, (5 + 3 * shine) * opacity, 0.12 * shine, ice);
    }
    const cuffs = enter
      ? windowAt(t, 0.606, 0.787, 0.908, 1.139)
      : windowAt(t, 0.568, 0.732, 0.842, 1.021);
    for (const [wx, wy] of wrists) {
      light(g, wx, wy, 56, 49, sky, cuffs * 0.58);
      light(g, wx, wy, 30, 28, ice, cuffs * 0.76);
      star(g, wx, wy, 12 * cuffs, 0.18, ice);
    }
    const sole = enter
      ? windowAt(t, 1.239, 1.386, 1.489, 1.659)
      : windowAt(t, 0.949, 1.056, 1.175, 1.322);
    light(g, 0, 704, 132, 37, mint, sole * 0.37);
    for (const s of [-1, 1]) light(g, 36 * s, 694, 46, 49, ice, sole * 0.56);
    if (enter) hemMist(g, w);
    motes(g, w);
  }
  arc(g, w, false);
}
