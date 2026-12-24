import { makePlayer, poseView, RigPlayer } from "virtual:rig-player";
import type { DisplayState } from "@code-musume/protocol";
import rigUrl from "../assets/builtin/base.rig?url";
import { RIG_VERSION } from "./builtin-character";

// This module and the rig are loaded only for the explicitly selected built-in form.
export async function loadRig(signal: AbortSignal) {
  const response = await fetch(rigUrl, { signal });
  if (!response.ok || !response.body) throw new Error("Unavailable rig");
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  const data = await new Response(stream).json();
  signal.throwIfAborted();
  if (data.rigVersion !== RIG_VERSION) throw new Error("Incompatible rig");
  const actor = await RigPlayer.loadCharacter(data);
  signal.throwIfAborted();
  const player = makePlayer(actor);
  const canvas = document.createElement("canvas");
  canvas.className = "rig-pet";
  canvas.setAttribute("aria-hidden", "true");
  const view = poseView(canvas);
  const gl = canvas.getContext("webgl2");
  const camera = { x: 0, y: 351, zoom: 312 / 800 };
  let requested: DisplayState | undefined;
  let wasAnimated = false;
  let last = 0;
  return {
    canvas,
    reset() {
      requested = undefined;
    },
    paint(state: DisplayState, now: number, animate: boolean, manual: boolean) {
      if (!gl || gl.isContextLost()) throw new Error("Lost rig rendering context");
      if (!requested || wasAnimated !== animate || !animate) {
        if (state !== requested || wasAnimated !== animate) {
          const clip = actor.data.catalog.find((item) => item.id === state);
          if (!clip) throw new Error("Missing motion");
          player.seek(state, animate ? 0 : clip.poster);
        }
      } else {
        // Advance the pose that was on screen before requesting a new gesture.
        player.repeat(manual && player.state.once && player.state.id === requested);
        player.advance(Math.min((now - last) / 1000, 0.1), !manual);
        if (state !== requested) player.change(state);
      }
      requested = state;
      last = now;
      wasAnimated = animate;
      view.draw(actor, camera);
      const clip = player.state;
      const frames = Math.ceil(clip.total * 60);
      const ready = clip.id === state && !player.transitioning;
      return {
        state: clip.id,
        ready,
        frames,
        frame: Math.min(frames - 1, Math.floor(player.clock * 60)),
        phase: !animate
          ? "still"
          : clip.id !== state
            ? "exit"
            : player.clock < clip.enter
              ? "enter"
              : clip.once
                ? "once"
                : "loop",
        running: animate && !(ready && clip.once && !manual && player.clock >= clip.total),
      };
    },
    dispose() {
      canvas.remove();
      view.dispose();
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
