import { idleClocks } from "./entry.mjs";
import { prepare, tailor } from "./fitting.mjs";
import { aperture, back, cuffs, front, lighting, shimmer } from "./light.mjs";
import { routes } from "./routes.mjs";

// The desktop has the two live fittings, not the gallery's three actors.
// Build just the requested gesture. A half-tick endpoint (99/24 seconds)
// is presented on the next display tick but still sampled at its exact time.
export function prepareRoute(data, art, { from, to, clip, rests, timings }) {
  const id = Object.keys(routes).find((key) => routes[key].from === from && routes[key].to === to);
  if (!id || !rests.claude || ((from === "codex" || to === "codex") && !rests.codex))
    throw Error(`Missing costume pose for ${from} → ${to}`);
  const seconds = Math.round(((clip.frames - 1) * 24) / clip.fps) / 24;
  const clocks = idleClocks(data, timings);
  const orders = prepare(data, art, { [id]: { seconds } }, rests);
  return (actor, height, draw) => {
    const stage = createStage(actor, orders, height, draw, clocks);
    return {
      canvas: stage.canvas,
      paint: (t, phase) => stage.paint(id, Math.min(t, seconds), true, phase),
    };
  };
}

// Both garment passes use the very same face, spine and digit transforms.
// Keep the archived atlas in the comparison panel only.
export function createStage(actor, orders, height, draw, clocks) {
  const width = Math.round((height * 12) / 13);
  const surface = () =>
    Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
  const art = tailor(actor, orders, clocks);
  const output = surface(),
    source = surface(),
    target = surface(),
    arms = surface(),
    mask = surface();
  const clear = (g) => g.clearRect(0, 0, width, height);
  function place(g, canvas, op = "source-over") {
    g.globalCompositeOperation = op;
    g.drawImage(canvas, 0, 0, width, height);
    g.globalCompositeOperation = "source-over";
  }
  function render(g, id, camera) {
    clear(g);
    // A partial pass uses its owner's view, even with the other dress's
    // streamers tucked behind the Claude skirt.
    const outfit = id === "draped" ? "claude" : id.split(".")[0];
    art.withOutfit(id, () => place(g, draw(outfit, camera)));
  }
  function world(g, camera, w, fn) {
    g.save();
    g.translate(
      width * 0.5 - camera.x * camera.zoom,
      height * 0.5 + (camera.y - 729) * camera.zoom,
    );
    g.scale(camera.zoom, camera.zoom);
    fn(g, w);
    g.restore();
  }
  function reveal(cam, w, shape, lower = source, upper = target) {
    clear(mask);
    world(mask, cam, w, shape);
    place(lower, mask.canvas, "destination-out");
    place(upper, mask.canvas, "destination-in");
    place(lower, upper.canvas, "lighter");
  }
  function paint(id, t, fx = true, idleTime = 0) {
    const cam = art.sample(id, t, height, idleTime),
      w = lighting(actor, id, Math.max(0, t) * 24);
    const { from, to } = routes[id];
    clear(output);
    if (fx) world(output, cam, w, back);
    if (w.phase === 0 || w.phase === 1) render(source, w.phase === 0 ? from : to, cam);
    else if (w.sleeve) {
      // Descending light changes the cape and shoulders. The hands can
      // point in opposite directions, so finish the sleeves in arm space.
      render(source, `${from}.body`, cam);
      render(target, `${to}.body`, cam);
      reveal(cam, w, aperture);
      const p = w.sleeve.progress;
      render(arms, `${p < 1 ? from : to}.arms`, cam);
      if (p > 0 && p < 1) {
        render(target, `${to}.arms`, cam);
        reveal(cam, w, cuffs, arms, target);
      }
      place(source, arms.canvas);
    } else {
      const draped = id === "unfold" && w.f < 48.7;
      render(target, draped ? "draped" : to, cam);
      render(source, from, cam);
      reveal(cam, w, aperture);
    }
    if (fx) world(source, cam, w, shimmer);
    place(output, source.canvas);
    if (fx) world(output, cam, w, front);
    return output.canvas;
  }
  return { paint, canvas: output.canvas };
}
