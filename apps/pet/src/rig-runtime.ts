import { codexTimings, type Motion, makePlayer, poseView, RigPlayer } from "virtual:rig-player";
import type { DisplayState } from "@code-musume/protocol";
import torsoUrl from "../../../art/code-musume/animation/skeletal-lab/base/art/torso.png?url";
import { installTorso } from "../../../art/code-musume/animation/skeletal-lab/base/torso.mjs";
import armlets from "../../../art/code-musume/animation/skeletal-lab/codex/art/armlets.png?url";
import gown from "../../../art/code-musume/animation/skeletal-lab/codex/art/gown.png?url";
import limbs from "../../../art/code-musume/animation/skeletal-lab/codex/art/limbs.png?url";
import sleeves from "../../../art/code-musume/animation/skeletal-lab/codex/art/sleeves.png?url";
import veils from "../../../art/code-musume/animation/skeletal-lab/codex/art/veils.png?url";
import {
  fitGarment,
  installFitting,
} from "../../../art/code-musume/animation/skeletal-lab/codex/fitting.mjs";
import { codexPerformance } from "../../../art/code-musume/animation/skeletal-lab/codex/performance.mjs";
import {
  codexCamera,
  codexTimeline,
  fittingPlayer,
} from "../../../art/code-musume/animation/skeletal-lab/codex/timeline.mjs";
import pajamasUrl from "../../../art/code-musume/animation/skeletal-lab/homewear/art/pink.png?url";
import {
  dress,
  homewearCamera,
  installGarment,
} from "../../../art/code-musume/animation/skeletal-lab/homewear/garment.mjs";
import rigUrl from "../assets/builtin/base.rig?url";
import { RIG_VERSION, type RigOutfit } from "./builtin-character";

// Each outfit owns a private copy of the shared rig, including its motion tracks.
export async function loadRig(outfit: RigOutfit, signal: AbortSignal) {
  const response = await fetch(rigUrl, { signal });
  if (!response.ok || !response.body) throw new Error("Unavailable rig");
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  const data = await new Response(stream).json();
  signal.throwIfAborted();
  if (data.rigVersion !== RIG_VERSION) throw new Error("Incompatible rig");
  const catalog: Motion[] =
    outfit === "codex" ? codexTimeline(data.catalog, codexTimings, true) : data.catalog;
  if (outfit !== "base-rig") installTorso(data, torsoUrl);
  if (outfit === "default") installGarment(data, pajamasUrl);
  if (outfit === "codex") {
    installFitting(data, { gown, armlets, limbs, sleeves, veils });
    codexPerformance(data, catalog);
  }
  const actor = await RigPlayer.loadCharacter(data);
  signal.throwIfAborted();
  if (outfit === "default") dress(actor);
  const player =
    outfit === "codex"
      ? fittingPlayer(fitGarment(actor, catalog), catalog, makePlayer)
      : makePlayer(actor);
  const canvas = document.createElement("canvas");
  canvas.className = "rig-pet";
  canvas.dataset.outfit = outfit;
  canvas.setAttribute("aria-hidden", "true");
  const view = poseView(canvas);
  const gl = canvas.getContext("webgl2");
  const camera =
    outfit === "codex"
      ? codexCamera(312)
      : outfit === "default"
        ? homewearCamera(312)
        : { x: 0, y: 351, zoom: 312 / 800 };
  let requested: DisplayState | undefined;
  let wasAnimated = false;
  let last = 0;
  return {
    outfit,
    canvas,
    reset() {
      requested = undefined;
    },
    paint(state: DisplayState, now: number, animate: boolean, manual: boolean) {
      if (!gl || gl.isContextLost()) throw new Error("Lost rig rendering context");
      if (!requested || wasAnimated !== animate || !animate) {
        if (state !== requested || wasAnimated !== animate) {
          const clip = catalog.find((item) => item.id === state);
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
      const frames = animate ? Math.ceil(clip.total * 60) : 1;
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
