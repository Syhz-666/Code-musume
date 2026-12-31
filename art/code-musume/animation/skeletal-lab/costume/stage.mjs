import { behind, front, mask, reflection, wave } from "./magic.mjs";
import { wardrobe } from "./wardrobe.mjs";

export { prepareCostume } from "./performance.mjs";

function surface(width, height) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return canvas.getContext("2d");
}

// Both garment passes refer to a single posed skeleton. Keep the original
// recording in the viewer, outside the animation and every compositing pass.
export function createStage(actor, orders, height, draw) {
  const width = Math.round((height * 12) / 13);
  const suit = wardrobe(actor, orders);
  const output = surface(width, height),
    source = surface(width, height);
  const destination = surface(width, height),
    aperture = surface(width, height),
    instep = surface(230, 186);
  const clear = (g) => g.clearRect(0, 0, width, height);
  const place = (context, cam, action) => {
    context.save();
    context.translate(width * 0.5 - cam.x * cam.zoom, height * 0.5 + (cam.y - 729) * cam.zoom);
    context.scale(cam.zoom, cam.zoom);
    action();
    context.restore();
  };
  const render = (g, id, camera) => {
    clear(g);
    suit.pose(id, () => g.drawImage(draw(id, camera), 0, 0, width, height));
  };
  function reveal(layer, op) {
    layer.globalCompositeOperation = op;
    layer.drawImage(aperture.canvas, 0, 0);
    layer.globalCompositeOperation = "source-over";
  }
  function paint(target, t, fx = true, idleTime = 0) {
    const enter = target === "codex",
      origin = enter ? "default" : "codex";
    suit.sample(enter, t, idleTime);
    const cam = suit.camera(height, enter, t),
      w = wave(actor, enter, t);
    clear(output);
    if (fx) place(output, cam, () => behind(output, w));
    if (w.phase > 0 && w.phase < 1) {
      render(source, origin, cam);
      render(destination, target, cam);
      clear(aperture);
      place(aperture, cam, () => mask(aperture, w, instep));
      // Complementary coverage in premultiplied alpha. Hair and fingers
      // stay fully opaque across the travelling edge with no second outline.
      reveal(source, "destination-out");
      reveal(destination, "destination-in");
      source.globalCompositeOperation = "lighter";
      source.drawImage(destination.canvas, 0, 0);
      source.globalCompositeOperation = "source-over";
    } else render(source, w.phase === 0 ? origin : target, cam);
    if (fx) place(source, cam, () => reflection(source, w));
    output.drawImage(source.canvas, 0, 0);
    if (fx) place(output, cam, () => front(output, w));
    return output.canvas;
  }
  return { canvas: output.canvas, paint };
}
