import { smooth as spline } from "../../base/curves.mjs";
import { mix, smooth } from "../../codex/garment.mjs";
import { light, star } from "../magic.mjs";

const tau = 2 * Math.PI;
const ice = "#f2feff",
  blue = "#67cfff",
  mint = "#96f8f8",
  gold = "#ffdb9d";
const colors = [ice, "#ffffff", mint, gold, blue];
const seed = (i) => {
  const x = Math.sin(i * 25.75 + 3.9) * 4953.18;
  return x - Math.floor(x);
};
const pulse = (t, a, b, c, d) => smooth(a, b, t) * smooth(d, c, t);
const tracks = {
  blossom: [
    [43, 215],
    [47, 283],
    [50, 326],
    [54, 377],
    [60, 482],
    [66, 607],
    [70, 709],
    [74, 826],
  ],
  unwind: [
    [29, -75],
    [33, 48],
    [38, 178],
    [43, 286],
    [46, 389],
    [48, 456],
    [52, 510],
    [57, 632],
    [59, 695],
    [61.1, 755],
    [66, 824],
  ],
  unfold: [
    [39, 0],
    [42, 16],
    [44, 35],
    [46, 76],
    [48, 156],
    [49, 224],
    [51, 305],
    [54, 406],
    [57, 490],
  ],
  cascade: [
    [24, -80],
    [27, 15],
    [34, 190],
    [39, 308],
    [43, 387],
    [50, 540],
    [55, 684],
    [60, 818],
  ],
};
const halo = {
  blossom: [34, 45, 67, 74],
  unwind: [28, 36, 56, 66],
  unfold: [37, 46, 51, 62],
  cascade: [23, 31, 53, 61],
};
export function lighting(actor, id, f) {
  const rows = tracks[id];
  const phase = smooth(rows[0][0], rows.at(-1)[0], f);
  const point = (name) => {
    const b = actor.bone(name);
    return [b.x, 729 - b.y];
  };
  const [x, cy] = point("chest");
  const center = cy - 33,
    y = spline(rows, f)[0];
  const [hx, hy] = point("head");
  const wrists = [point("wrist.r"), point("wrist.l")];
  const elbows = [point("forearm.r"), point("forearm.l")];
  return {
    id,
    f,
    x,
    center,
    y,
    phase,
    glow: pulse(f, ...halo[id]),
    wrists,
    elbows,
    sleeve: sleeveTurn(id, f, elbows, wrists),
    pin: [hx + 94, hy - 133],
  };
}
function edge(w, x) {
  const { id, f, y } = w;
  if (id === "blossom") return y - 0.00061 * x * x + 0.4 * Math.sin(f * 0.36 + x * 0.043);
  if (id === "unwind") {
    // Let the side bows of the skirt follow its centre.
    const lag = smooth(44, 97, Math.abs(x));
    return (
      y -
      0.108 * x +
      8 * Math.sin(x * 0.014 + f * 0.33) -
      55 * lag * smooth(448, 515, y) * smooth(635, 555, y)
    );
  }
  return y - 0.00065 * x * x + 5 * Math.sin(x * 0.031 + f * 0.43);
}
// A cuff catches the light slightly before the cloth below it. Follow
// both elbows as the long folds swing in and the linen lace rolls open.
function sleeves(g, w) {
  const level = smooth(42.45, 45.9, w.f);
  if (!level || w.f >= 52) return;
  for (const [x, y] of w.elbows) {
    g.save();
    g.translate(0.77 * x, y - 11);
    g.scale(1, 0.9);
    const r = level * 112;
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, r + 6);
    grad.addColorStop(0, "#fff");
    grad.addColorStop(Math.max(0.001, (r - 6) / (r + 6)), "#fff");
    grad.addColorStop(1, "#ffffff00");
    g.fillStyle = grad;
    g.globalAlpha = smooth(0, 0.08, level) * smooth(52, 49, w.f);
    g.fillRect(-125, -125, 250, 250);
    g.restore();
  }
}
function shoeCues(w) {
  const span = {
    blossom: [67.25, 69],
    unwind: [58.2, 60.7],
    unfold: [47.4, 53.2],
    cascade: [53.1, 54.9],
  }[w.id];
  return smooth(...span, w.f);
}
// Zip up the shoe from the floor at the very end of the sweep. In the
// return to bare feet the normal wave uncovers the cuff first, then the
// whole boot lifts at its sole. Keep this pass inside the train.
function toeBoxes(g, w) {
  const q = shoeCues(w);
  if (!q || w.id === "unwind" || w.id === "cascade") return;
  const top = mix(757, 643, q);
  if (w.id === "unfold") {
    // Lift the train at the outside corners first. Its moving edge
    // meets the spreading orange hem just below the knees. Keep the
    // two embroidered shoes still until the light reaches them.
    const rise = mix(757, 590, q);
    g.save();
    g.fillStyle = "#fff";
    for (let pass = 0; pass <= 12; pass++) {
      g.globalAlpha = 1 / (13 - pass);
      g.beginPath();
      g.moveTo(-246, 780);
      for (let x = -246; x <= 246; x += 6) {
        g.lineTo(x, rise - 0.001 * x * x * smooth(0, 0.65, q) + (pass - 6) * 3);
      }
      g.lineTo(246, 780);
      g.fill();
    }
    g.restore();
    return;
  }
  for (const side of [-1, 1]) {
    const x = side * 37;
    g.save();
    g.translate(x, top);
    const fill = g.createLinearGradient(0, -13, 0, 16);
    fill.addColorStop(0, "#ffffff00");
    fill.addColorStop(1, "#fff");
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(-32, -12, 64, 144, 23);
    g.fill();
    g.restore();
  }
}
export function aperture(g, w) {
  toeBoxes(g, w);
  // Let the last fold lift off the cotton trousers from the bottom.
  // It meets the descending ribbon before the waist loses its seam.
  if (w.id === "unwind" && w.f > 48) {
    // The lining comes away first, then the side bows. Keep the old
    // skirt opaque right up to a moving fold. A single opacity ramp
    // over the whole skirt reads as a second pair of legs.
    const ink = g.createLinearGradient(0, 413, 0, 651);
    ink.addColorStop(0, "#ffffff00");
    ink.addColorStop(0.09, "#ffffff");
    ink.addColorStop(0.982, "#ffffff");
    ink.addColorStop(1, "#ffffff00");
    g.save();
    g.fillStyle = ink;
    for (let pass = 0; pass <= 12; pass++) {
      const offset = (pass - 6) * 2.65;
      g.globalAlpha = 1 / (13 - pass);
      g.beginPath();
      g.moveTo(-180, 652);
      for (let x = -180; x <= 180; x += 6) {
        const lag = smooth(14, 81, Math.abs(x)) * (1.34 - 0.36 * Math.tanh(0.02 * x));
        const fold = smooth(49.64 + lag, 53.37 + lag, w.f);
        g.lineTo(x, mix(672, 416, fold) + offset);
      }
      g.lineTo(180, 652);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  if (w.id === "unfold") {
    sleeves(g, w);
    const r = w.y;
    g.globalAlpha = smooth(39, 43.1, w.f);
    const grad = g.createRadialGradient(w.x, w.center, 0, w.x, w.center, r + 25);
    grad.addColorStop(0, "#fff");
    grad.addColorStop(Math.max(0.001, (r - 22) / (r + 25)), "#fff");
    grad.addColorStop(1, "#ffffff00");
    g.fillStyle = grad;
    g.fillRect(-410, -56, 820, 850);
    return;
  }
  // The short overlapping passes approximate a smooth feather following
  // the moving hem, leaving the face and both hands entirely opaque.
  g.fillStyle = "#ffffff";
  const band = w.id === "unwind" ? 19 : 18;
  for (let pass = 0; pass <= 16; pass++) {
    const offset = band * (1 - pass / 8);
    g.globalAlpha = 1 / (17 - pass);
    g.beginPath();
    g.moveTo(-400, -60);
    for (let x = -400; x <= 400; x += 10) g.lineTo(x, edge(w, x) + offset);
    g.lineTo(400, -60);
    g.closePath();
    g.fill();
  }
}

// Keep each elbow in phase with the new upper sleeve, then run to both
// wrists together. Isolate the forearms while the main wave crosses them
// so it cannot reveal a second cuff when the hand passes above the elbow.
function sleeveTurn(id, f, elbows, wrists) {
  const outward = id === "blossom";
  if (!outward && id !== "unwind") return;
  const [start, end] = outward ? [53.8, 61.4] : [44.15, 50.15];
  // Keep the raised wrist independent from the time the collar catches
  // the main light until the wave has passed the hanging hand.
  if (outward ? f < 43 || f > 63 : f < 41 || f > 54) return;
  const t = Math.min(1, Math.max(0, (f - start) / (end - start)));
  const progress = mix(t, smooth(0, 1, t), 0.22);
  const bands = elbows.map(([ex, ey], i) => {
    const dx = wrists[i][0] - ex,
      dy = wrists[i][1] - ey;
    const len = Math.max(1, Math.hypot(dx, dy));
    const k = mix(-26, len + 32, progress) / len;
    return { x: ex + dx * k, y: ey + dy * k, angle: Math.atan2(dy, dx) };
  });
  // The raised hand can pass the midline. Separate the two strokes in
  // the gap between the inner ends of the forearms, not at screen centre.
  const near = Math.max(wrists[0][0], elbows[0][0]);
  const far = Math.min(wrists[1][0], elbows[1][0]);
  return { progress, bands, split: (near + far) / 2 };
}
export function cuffs(g, { sleeve }) {
  const { bands, split } = sleeve;
  bands.forEach(({ x, y, angle }, i) => {
    const dx = 11 * Math.cos(angle),
      dy = 11 * Math.sin(angle);
    const grad = g.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
    grad.addColorStop(0, "#fff");
    grad.addColorStop(1, "#ffffff00");
    g.fillStyle = grad;
    g.fillRect(i ? split : -400, -60, i ? 400 - split : 400 + split, 850);
  });
}
function stroke(g, points, width, color, alpha) {
  if (alpha <= 0 || points.length < 2) return;
  g.save();
  g.globalAlpha *= alpha;
  g.beginPath();
  g.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.stroke();
  g.restore();
}
function trace(n, fn) {
  return Array.from({ length: n + 1 }, (_, j) => fn(j / n));
}
function closeTo(w) {
  const { y, id } = w;
  if (id === "blossom")
    return spline(
      [
        [218, 22],
        [295, 56],
        [351, 106],
        [451, 127],
        [547, 182],
        [605, 204],
        [659, 131],
        [695, 71],
        [773, 30],
      ],
      y,
    )[0];
  return spline(
    [
      [-22, 97],
      [97, 157],
      [285, 166],
      [369, 184],
      [440, 197],
      [593, 214],
      [678, 220],
      [745, 151],
    ],
    y,
  )[0];
}
function dust(g, w, amount, life, total, start, finish) {
  const { id, f } = w;
  if (f < start || f > finish + life) return;
  for (let i = 0; i < total; i++) {
    const v = i * 6 + 12;
    const birth = mix(start, finish, seed(v));
    const age = (f - birth) / (life * (0.34 + 0.66 * seed(v + 1)));
    if (age <= 0 || age >= 1) continue;
    const l = seed(v + 2) * 2 - 1,
      s = Math.sign(l);
    const height = spline(tracks[id], birth)[0];
    const fan = closeTo({ id, y: height });
    const x = l * fan + s * (12 + seed(v + 3) * 42) * age + 6 * Math.sin(5 * age + l * 12);
    const y = height - 16 + seed(v + 4) * 32 - (18 + seed(v + 5) * 39) * age + 18 * age * age;
    if (y > 739 || y < 0 || Math.abs(x) > 338) continue;
    const visibility = smooth(0, 17, y) * smooth(740, 718, y);
    const face = 1 - smooth(0, 102, y) * smooth(292, 226, y) * smooth(131, 61, Math.abs(x));
    const alpha = amount * visibility * (0.14 + face * 0.86) * Math.sin(Math.PI * age);
    const size = 1.09 + seed(v + 1) ** 3 * 4.38;
    g.globalAlpha = alpha;
    if (size > 3.45) {
      light(g, x, y, size * 2.2, size * 2.2, blue, 0.6);
      star(g, x, y, 1.4 * size, age * 0.47, colors[i % 4]);
    } else {
      g.fillStyle = colors[i % 5];
      g.beginPath();
      g.arc(x, y, size, 0, tau);
      g.fill();
    }
  }
  g.globalAlpha = 1;
}

// A single strand travels around the hair, goes behind the left lock
// and winds across the waist before unravelling under the slippers.
// The narrower filaments are phase-shifted along the same timed path.
const path = [
  [26, -180, 103],
  [28, -113, 74],
  [30, 28, 30],
  [31.5, 135, 24],
  [33, 229, 45],
  [34.8, 272, 115],
  [36.6, 235, 186],
  [38, 140, 242],
  [40, -46, 271],
  [41.7, -209, 297],
  [43, -274, 320],
  [44.6, -293, 378],
  [46.5, -223, 430],
  [47.9, -30, 472],
  [49.3, 187, 461],
  [50.4, 267, 484],
  [51.4, 289, 507],
  [52.4, 248, 552],
  [53.7, 94, 600],
  [55.4, -123, 640],
  [56.9, -244, 676],
  [58.6, -268, 696],
  [61.1, -212, 704],
  [62.9, -36, 691],
  [65, 155, 668],
  [66.8, 212, 649],
];
function winding(g, w, rear) {
  const { f } = w;
  if (f < 26 || f > 77) return;
  const fades = pulse(f, 26, 33, 60, 69);
  if (!fades) return;
  // Top turn behind her head, long front crossing below her closed eyes.
  // Changing passes on the outside of the loops keeps the band continuous.
  const behind = [
    [26, 34.8],
    [44, 46.7],
    [60.6, 66.8],
  ];
  const ahead = [
    [34.8, 44],
    [46.7, 60.6],
  ];
  for (const [u, v] of rear ? behind : ahead) {
    const from = Math.max(u, f - 13.5),
      to = Math.min(v, f + 1.3);
    if (to <= from) continue;
    const points = trace(Math.ceil((to - from) * 6), (r) => {
      const t = mix(from, to, r),
        age = f - t;
      const [x, y] = spline(path, t);
      const [p, q] = spline(path, t - 0.06),
        [m, n] = spline(path, t + 0.06);
      const inv = 1 / (Math.hypot(m - p, n - q) || 1);
      const a = smooth(-1.3, 2.1, age) * smooth(13.5, 3, age);
      const h = pulse(t, 26, 32, 58, 66.8);
      const k = pulse(t, 35, 38, 41, 44);
      // Let it sink a little during each turn to track the unfolding skirt.
      return {
        x,
        y: y + Math.max(0, age) * (1.86 + 3.5 * k) * h,
        dx: (n - q) * inv,
        dy: (p - m) * inv,
        width: a * (8 + 21 * h) * (1 + 0.13 * Math.sin(t * 1.5)),
        t,
        a,
      };
    });
    function strip(center, size, bias, color, alpha, phase) {
      const bank = (d) =>
        points.map((p) => {
          const slip = 4.2 * Math.sin(0.96 * p.t - 0.47 * f + phase);
          const dist =
            p.width * (center + size * d) +
            p.a * (bias + slip) +
            0.16 * bias * Math.sin(p.t * 0.62 + phase);
          return [p.x + p.dx * dist, p.y + p.dy * dist];
        });
      const ribbon = bank(-1).concat(bank(1).reverse());
      g.save();
      g.globalAlpha = alpha * fades;
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(...ribbon[0]);
      for (const p of ribbon) g.lineTo(...p);
      g.closePath();
      g.fill();
      g.restore();
    }
    strip(0, 1.34, 0, blue, 0.145, 0.1);
    strip(0.08, 0.9, 0, mint, 0.4, 1.1);
    strip(-0.2, 0.62, 0, "#b8e9ff", 0.53, 0.8);
    strip(0.03, 0.19, 0, ice, 0.72, 0);
    strip(-0.7, 0.065, -3, ice, 0.74, 2.23);
    strip(0.63, 0.06, 2, ice, 0.67, 3.15);
    strip(0.18, 0.032, 15, mint, 0.89, 1.2);
    strip(-0.72, 0.029, -17, mint, 0.76, 2.6);
  }
}
function wisps(g, w) {
  const { f } = w;
  if (f < 26 || f > 78) return;
  for (let i = 0; i < 171; i++) {
    const birth = mix(26, 64, seed(i + 114));
    const d = (f - birth) / (6 + 10 * seed(i + 55));
    if (d < 0 || d > 1) continue;
    const [a, b] = spline(path, birth);
    const x = a + (seed(i + 93) - 0.5) * (68 + 74 * d);
    const y = b + (seed(i + 672) - 0.5) * 73 - 35 * d;
    const amount = smooth(353, 305, Math.abs(x)) * smooth(0, 24, y) * smooth(736, 715, y);
    const outside = smooth(66, 159, Math.abs(x)) + (1 - smooth(53, 106, y));
    const opacity = Math.min(1, 0.21 + outside) * amount * Math.sin(Math.PI * d);
    if (!opacity) continue;
    twinkle(g, x, y, 2 + 5 * seed(657 + i), d, opacity, i % 3 ? gold : ice);
  }
}
function twinkle(g, x, y, r, angle, amount, tint) {
  if (amount <= 0) return;
  g.save();
  g.globalAlpha *= amount;
  light(g, x, y, r * 2.8, r * 2.8, tint, 0.55);
  star(g, x, y, r, angle, tint);
  star(g, x, y, r * 0.69, angle, ice);
  g.restore();
}

// A ring of small ice facets opens at the collar. Its far edge is
// occluded by the torso, the near edge follows the turning skirt panels.
function circlet(g, w, rear) {
  const { f } = w;
  const level = pulse(f, 35, 44, 67, 71.25);
  if (!level) return;
  const y = Math.min(714, Math.max(w.y, 307)) + 3 * Math.sin(f * 0.42);
  const radius = closeTo({ id: w.id, y }) * (1 + 0.105 * smooth(43, 55, f)) + 15;
  const base = rear ? Math.PI : 0;
  const center = radius < 112 ? w.x : 0;
  const pt = (u, s = 0) => {
    const a = u * Math.PI + base,
      x = radius * Math.cos(a);
    return [center + x, edge({ ...w, y }, x) + (radius * 0.068 + 9) * (Math.sin(a) - 1) + s];
  };
  const arc = trace(58, (u) => pt(u));
  g.save();
  g.globalAlpha = level;
  stroke(g, arc, 31, blue, 0.13);
  stroke(g, arc, 17, "#9aeeff", 0.24);
  stroke(g, arc, 6, mint, 0.52);
  stroke(g, arc, 2.1, ice, 0.92);
  const low = trace(65, (u) => pt(u, 5.8 + 3 * Math.sin(u * 12 + f * 0.38)));
  stroke(g, low, 1.5, ice, 0.73);
  const n = 24;
  for (let i = 0; i < n; i++) {
    const u = ((i + f * 0.37) % n) / n;
    const [x, h] = pt(u);
    const beat = (Math.sin(2.13 * i + 0.5 * f) + 1) / 2;
    const size = 1.5 + beat * 4;
    const taper = smooth(0, 0.1, u) * smooth(1, 0.9, u);
    const a = (0.6 + beat * 0.4) * taper;
    twinkle(g, x, h - 3 - 8 * beat, size, f * 0.043, a, i % 5 ? ice : gold);
  }
  g.restore();
}
function wreath(g, w) {
  const { x, f, center } = w;
  const amount = pulse(f, 30, 40, 47, 54);
  if (amount) {
    const y = center - 24;
    light(g, x, y, 96, 57, blue, 0.57 * amount);
    light(g, x, y, 39, 35, ice, 0.73 * amount);
    twinkle(g, x, y, 15 + 4 * Math.sin(0.73 * f), 0.045 * f, amount, ice);
  }
  const [px, py] = w.pin;
  twinkle(g, px, py, 16, 0.064 * f, pulse(f, 47.8, 51.3, 52, 56), gold);
}

function threads(g, w) {
  if (!w.sleeve) return;
  const { bands, progress } = w.sleeve;
  const wave = pulse(progress, 0.1, 0.26, 0.73, 0.91);
  if (!wave) return;
  for (const { x, y, angle } of bands) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    light(g, 0, 0, 21, 32, blue, wave * 0.4);
    const thread = trace(19, (t) => [3 * Math.sin(Math.PI * t), 42 * t - 21]);
    stroke(g, thread, 2.2, ice, wave * 0.79);
    twinkle(g, 2, 9, 6.5, 0.06 * w.f, wave * 0.84, ice);
    g.restore();
  }
}

// A soft, broken cascade instead of a solid bar across the eyes.
// Each tuft rides the same curved boundary as the silk underneath it.
function surf(g, w, rear) {
  const { y, f, glow } = w;
  if (!glow || y < -41 || y > 821) return;
  const spread = closeTo(w) * (0.61 + 0.39 * smooth(32, 315, y)),
    low = smooth(280, 440, y);
  const forehead = pulse(f, 28, 31, 35.5, 38.5);
  g.save();
  g.globalAlpha = glow * smooth(-18, 66, y) * smooth(772, 674, y);
  for (let j = 0; j < 25; j++) {
    const u = (j / 24) * 2 - 1;
    const x = spread * u;
    const distance = edge(w, x) + (rear ? -10 : 0) + 6 * Math.sin(j * 2 + 0.59 * f);
    const swirl = 0.48 + 0.5 * Math.cos(j * 0.86 - 0.46 * f);
    const level =
      (1 - 0.82 * forehead * smooth(102, 36, Math.abs(x))) *
      (0.78 + 0.22 * swirl) *
      smooth(0, 36, distance) *
      smooth(738, 698, distance) *
      smooth(1.06, 0.78, Math.abs(u));
    const width = 34 + 14 * low + 10 * swirl;
    light(
      g,
      x,
      distance,
      width,
      26 + swirl * 16,
      rear ? blue : mint,
      level * (rear ? 0.38 : 0.205),
    );
    if (!rear && j % 2 === 0)
      light(g, x, distance, width * 0.52, 16 + 12 * swirl, ice, level * 0.3);
    if (!rear) {
      const angle = 0.37 * f + 5.9 * j;
      const r = 1 + 3.4 * (0.5 + 0.5 * Math.sin(j * 1.8 - f * 0.66));
      twinkle(
        g,
        x + 4 * Math.cos(angle),
        distance - 7 * Math.sin(angle),
        r,
        0.2 * Math.cos(angle),
        level,
        ice,
      );
      twinkle(g, x - 12, distance + 17 * Math.cos(angle + 4), r * 0.68, -0.2, level, mint);
    }
  }
  g.restore();
}
function droplets(g, w) {
  const { f } = w;
  if (f < 25 || f > 70) return;
  for (let j = 0; j < 181; j++) {
    const birth = 25 + 33 * seed(j + 250);
    const t = (f - birth) / (5 + 7 * seed(j + 152));
    if (t < 0 || t > 1) continue;
    const h = spline(tracks.cascade, birth)[0];
    const s = j % 2 ? 1 : -1;
    const x =
      s *
      ((0.68 + 0.35 * seed(2 * j + 71)) *
        closeTo({ id: w.id, y: h }) *
        (0.42 + 0.58 * smooth(20, 250, h)) +
        24 * t);
    const y = edge({ ...w, y: h }, x) - t * 63 + 24 * seed(j + 81);
    const size = 1.9 + 4.2 * seed(j + 17);
    const a = Math.sin(Math.PI * t) * smooth(-7, 18, y) * smooth(744, 713, y);
    if (!a) continue;
    g.save();
    g.globalAlpha = a;
    light(g, x, y, size * 2.4, size * 2.45, mint, 0.48);
    g.beginPath();
    g.ellipse(x, y, 0.79 * size, size, 0.52 * s, 0, tau);
    g.strokeStyle = "#caf7ff";
    g.lineWidth = 1.1;
    g.stroke();
    g.fillStyle = ice;
    g.beginPath();
    g.arc(x - size * 0.36, y - 1, 1, 0, tau);
    g.fill();
    g.restore();
  }
}

// The third change is driven by the clasp, with a small light between
// the hands, a short bloom across the shoulder line, then falling gold.
function sparks(g, w) {
  if (w.f < 39 || w.f > 83) return;
  for (let j = 0; j < 148; j++) {
    const i = j * 8 + 272;
    const birth = 39 + seed(i) * 13;
    const t = (w.f - birth) / (10 + seed(i + 1) * 21);
    if (t <= 0 || t >= 1) continue;
    const a = tau * seed(i + 2);
    const dist = 1 - (1 - t) ** 2;
    const x = Math.cos(a) * (62 + dist * (120 + 131 * seed(i + 3)));
    const y = w.center + Math.sin(a) * (77 + dist * 218) + 118 * t * t - 37 * t;
    const outward = smooth(59, 148, Math.abs(x)) + smooth(352, 470, y);
    const opacity = Math.min(1, 0.14 + outward) * Math.sin(Math.PI * t);
    if (y > 739) continue;
    const size = 2 + seed(i + 4) ** 1.7 * 6.5;
    twinkle(
      g,
      x,
      y,
      size,
      Math.sin(t * 4 + a) * 0.41,
      opacity * (1 - smooth(677, 734, y)),
      j % 4 ? gold : mint,
    );
  }
}
function blossomBetweenHands(g, w) {
  const { x, center: y, f, elbows, wrists } = w;
  const contact = pulse(f, 35.5, 41, 43, 48);
  const burst = pulse(f, 41, 47.5, 48.5, 53);
  const collar = pulse(f, 43, 48, 49, 54);
  const hem = pulse(f, 47, 50, 53, 57);
  const speed = smooth(41, 51.5, f);
  const cy = 0.5 * (wrists[0][1] + wrists[1][1]);
  light(g, x, cy + 12, 71, 108, blue, 0.59 * contact);
  light(g, x, cy, 38, 57, ice, 0.72 * contact);
  twinkle(g, x, cy, 12 + 10 * contact, f * 0.1, contact, ice);
  for (const [ex, ey] of elbows) {
    const level = pulse(f, 39, 43, 45.5, 49);
    light(g, ex, ey + 31, 78, 128, mint, 0.38 * level);
    light(g, ex, ey, 48, 60, ice, 0.26 * level);
  }
  if (burst > 0) {
    const r = 47 + 143 * speed;
    for (const sign of [-1, 1]) {
      const arc = trace(36, (u) => [
        x + sign * r * Math.sin(u * 2.38 + 0.32),
        y - 55 + 125 * u + speed * (u - 0.44) * 148,
      ]);
      stroke(g, arc, 21, mint, 0.16 * burst);
      stroke(g, arc, 4, ice, 0.48 * burst);
      const [wx, wy] = wrists[sign < 0 ? 0 : 1];
      light(g, wx + 12 * sign, wy, 67, 60, blue, 0.48 * burst);
      twinkle(g, wx + 15 * sign, wy - 3, 17, f * 0.073, 0.83 * burst, ice);
    }
    light(g, x, y + 29, 221, 151, mint, 0.44 * burst);
    light(g, x, y + 15, 126, 123, ice, 0.53 * burst);
    light(g, x, y + 14, 217, 18, ice, 0.6 * burst);
  }
  twinkle(g, ...w.pin, 18, f * 0.042, collar, gold);
  if (hem) {
    const r = w.y,
      span = Math.min(208, 0.85 * r);
    const curve = trace(68, (t) => {
      const dx = span * (2 * t - 1);
      return [x + dx, y + Math.sqrt(Math.max(0, r * r - dx * dx))];
    });
    const front = hem * smooth(751, 656, y + r);
    stroke(g, curve, 27, blue, 0.121 * front);
    stroke(g, curve, 15, mint, 0.25 * front);
    stroke(g, curve, 3.2, ice, 0.86 * front);
    for (let i = 1; i < 68; i += 2) {
      const [u, v] = curve[i];
      const phase = 0.67 * f + i * 2.31;
      twinkle(
        g,
        u,
        v - 4 * Math.sin(phase),
        3 + Math.cos(phase) * 2,
        phase * 0.19,
        front,
        colors[i % 4],
      );
    }
    light(g, x, y + r, span * 1.2, 86, mint, front * 0.4);
  }
  sparks(g, w);
}

export function back(g, w) {
  if (w.id === "unwind") winding(g, w, true);
  if (!w.glow) return;
  const { f, glow, x, center } = w;
  if (w.id === "unfold") {
    const spread = smooth(41, 52, f);
    light(g, x, center + 67, 175 + 155 * spread, 278, mint, glow * 0.29);
    for (const sign of [-1, 1]) light(g, sign * 142, center + 18, 119, 248, blue, glow * 0.33);
  } else if (w.id === "cascade") surf(g, w, true);
  else if (w.id === "blossom") circlet(g, w, true);
}
export function shimmer(g, w) {
  if (!w.glow) return;
  const { x, y, id, center, f, glow } = w;
  g.save();
  g.globalCompositeOperation = "source-atop";
  if (id === "unfold") {
    light(g, x, center + 17, 247, 231, blue, glow * 0.225);
    light(g, x, center + y, 277, 119, mint, glow * 0.32);
  } else if (id === "blossom") {
    light(g, x, Math.max(294, y), 232, 107, blue, glow * 0.285);
  } else {
    const gaze = pulse(f, 27, 31, 35, 40);
    light(g, x, y, 320, 93, blue, glow * (0.34 - 0.17 * gaze));
    for (const side of [-1, 1]) {
      light(g, side * 143, y + 8, 75, 176, mint, glow * 0.28);
    }
  }
  g.restore();
}
export function front(g, w) {
  const { id, f } = w;
  if (id === "unwind") {
    winding(g, w, false);
    wisps(g, w);
  } else if (id === "blossom") {
    wreath(g, w);
    circlet(g, w, false);
    dust(g, w, 1, 15, 276, 46, 70);
  } else if (id === "unfold") {
    blossomBetweenHands(g, w);
  } else {
    surf(g, w, false);
    droplets(g, w);
    dust(g, w, 0.89, 13, 307, 25, 57);
    const [wx, wy] = w.wrists[0];
    twinkle(g, wx - 8, wy - 6, 17, 0.093 * f, pulse(f, 37, 41, 42, 46), mint);
    twinkle(g, ...w.pin, 18, 0.076 * f, pulse(f, 25, 29, 30, 34), gold);
  }
  threads(g, w);
  const q = shoeCues(w);
  const amount = Math.sin(Math.PI * q);
  if (amount > 0.001) {
    for (const x of [-31, 31]) {
      light(g, x, 699, 64, 53, blue, amount * 0.58);
      light(g, x, 706, 39, 35, ice, amount * 0.76);
      twinkle(g, x, 707, 11, 0.04 * f, amount, ice);
    }
  }
}
