// Authoring coordinates on art/original.png are y-down. The drawing has a
// tilted face inside a centered hair silhouette. The motion tracker measures
// *changes* in roll, so remove the drawing's bias once in the bind pose.
// Keep the two distinctive lid contours of the PNG. The fringe overlaps
// one eye more than the other. Ease the original convergence by 3.74 and
// 1.57 units along the eye line, without mirroring or enlarging either eye.
export const sockets = {
  ".r": { x: 111, y: 220, dx: -1.41, dy: 0.93, iris: [118.25, 223.52] },
  ".l": { x: 217, y: 205, dx: -0.84, dy: 0.76, iris: [212.56, 210.07] },
};
const a = sockets[".r"],
  b = sockets[".l"];
const x0 = (a.x + a.dx + b.x + b.dx) / 2,
  y0 = (a.y + a.dy + b.y + b.dy) / 2;
export const tilt = Math.atan2(a.y + a.dy - b.y - b.dy, b.x + b.dx - a.x - a.dx);
const c = Math.cos(tilt),
  s = Math.sin(tilt);

// Offsets relative to the registration origin used by the PNG tracker.
// Keep the initial roll in the animation, not in the setup drawing.
export function pngHead(r) {
  const x = x0 - 166,
    y = y0 - 213;
  return {
    dx: x * Math.cos(r) - y * Math.sin(r),
    dy: x * Math.sin(r) + y * Math.cos(r),
    roll: r - tilt,
  };
}

// Center the socket midpoint on the head bone at the expression pivot.
export function toFeature(x, y) {
  return [166 + c * (x - x0) - s * (y - y0), 213 + s * (x - x0) + c * (y - y0)];
}
export function toSocket(k, x, y) {
  const { dx, dy } = sockets[k];
  return toFeature(x + dx, y + dy);
}
// The lower silhouette still drifts to image right after de-rolling.
// Recenter the cheeks and tip of the chin progressively. Keep the bridge
// of the nose and the skull pivot fixed. Correct ear heights at the sides.
function contourOffset(u, v) {
  const side = (u - 166) / 95;
  const edge = Math.sign(side) * ramp((Math.abs(u - 166) - 49) / 46);
  const cheek = 3.57 * ramp((v - 242) / 22) - 0.49 * ramp((v - 265) / 6);
  const chin = 1.27 * ramp((v - 271) / 10) + 1.28 * ramp((v - 281) / 10);
  return [-cheek - chin, -2.45 * edge * ramp((v - 181) / 54)];
}
export function toHead(x, y) {
  const [u, v] = toFeature(x, y);
  const [dx, dy] = contourOffset(u, v);
  return [u + dx, v + dy];
}
export function toDrawing(x, y) {
  // Contact probes measure distance in the painted jaw, before registration.
  let u = x,
    v = y;
  for (let n = 0; n < 6; n++) {
    const [dx, dy] = contourOffset(u, v);
    u = x - dx;
    v = y - dy;
  }
  return [x0 + c * (u - 166) + s * (v - 213), y0 - s * (u - 166) + c * (v - 213)];
}

// Hair at the part is already upright. Follow the face only where the
// fringe crosses the brow and the temple locks meet the ears. Leave the
// lower ends free to hang at the shoulders.
const ramp = (v) => {
  const u = Math.min(1, Math.max(0, v));
  return u * u * (3 - 2 * u);
};
function blend(x, y, f) {
  const [u, v] = toHead(x, y);
  return [x + f * (u - x), y + f * (v - y)];
}
export const frontPoint = (x, y) => blend(x, y, ramp((y - 48) / 100));
export const sidePoint = (x, y) => blend(x, y, 1 - ramp((y - 242) / 110));
