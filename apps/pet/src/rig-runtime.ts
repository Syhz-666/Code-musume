import {
  type Actor,
  claudeTimings,
  codexTimings,
  type Motion,
  makePlayer,
  poseView,
  RigPlayer,
} from "virtual:rig-player";
import type { DisplayState } from "@code-musume/protocol";
import torsoUrl from "../../../art/code-musume/animation/skeletal-lab/base/art/torso.png?url";
import { fittingPlayer } from "../../../art/code-musume/animation/skeletal-lab/base/retarget.mjs";
import { installTorso } from "../../../art/code-musume/animation/skeletal-lab/base/torso.mjs";
import capes from "../../../art/code-musume/animation/skeletal-lab/claude/art/cape.png?url";
import linen from "../../../art/code-musume/animation/skeletal-lab/claude/art/sleeves.png?url";
import claudeDress from "../../../art/code-musume/animation/skeletal-lab/claude/art/turnaround.png?url";
import {
  claudeCamera,
  dressClaude,
  installClaude,
} from "../../../art/code-musume/animation/skeletal-lab/claude/garment.mjs";
import { claudePerformance } from "../../../art/code-musume/animation/skeletal-lab/claude/performance.mjs";
import { claudeTimeline } from "../../../art/code-musume/animation/skeletal-lab/claude/timeline.mjs";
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
} from "../../../art/code-musume/animation/skeletal-lab/codex/timeline.mjs";
import pajamasUrl from "../../../art/code-musume/animation/skeletal-lab/homewear/art/pink.png?url";
import {
  dress,
  homewearCamera,
  installGarment,
} from "../../../art/code-musume/animation/skeletal-lab/homewear/garment.mjs";
import type { RigOutfit } from "./builtin-character";
import { outfitData } from "./rig-template";
import { decodeSheet, type Sheet } from "./sprite-sheet";

// The base sheets are identical across fittings. Only cache data embedded
// in the window's template, never whole actors or their WebGL resources.
const shared = new Map<string, Promise<Sheet>>();
function sheet(url: string) {
  if (!url.startsWith("data:")) return decodeSheet(url, "none");
  let pending = shared.get(url);
  if (!pending) {
    pending = decodeSheet(url, "none").catch((error) => {
      shared.delete(url);
      throw error;
    });
    shared.set(url, pending);
  }
  return pending;
}

function frameBudget(signal: AbortSignal, background: boolean) {
  let start = performance.now();
  return (force = false) => {
    signal.throwIfAborted();
    if (!background || (!force && performance.now() - start < 5)) return;
    return new Promise<void>((resolve, reject) => {
      const id = requestAnimationFrame(() => {
        signal.removeEventListener("abort", cancel);
        start = performance.now();
        resolve();
      });
      function cancel() {
        cancelAnimationFrame(id);
        reject(signal.reason);
      }
      signal.addEventListener("abort", cancel, { once: true });
    });
  };
}

export async function loadRig(
  outfit: RigOutfit,
  signal: AbortSignal,
  firstPose?: () => DisplayState,
) {
  const yieldWork = frameBudget(signal, !!firstPose);
  const data = await outfitData(outfit, signal, yieldWork);
  let catalog: Motion[] = data.catalog;
  if (outfit !== "base-rig") installTorso(data, torsoUrl);
  await yieldWork();
  if (outfit === "default") {
    installGarment(data, pajamasUrl);
  } else if (outfit === "claude") {
    catalog = claudeTimeline(data.catalog, claudeTimings);
    installClaude(data, { dress: claudeDress, linen, capes });
    await yieldWork();
    claudePerformance(data, catalog);
  } else if (outfit === "codex") {
    catalog = codexTimeline(data.catalog, codexTimings, true);
    installFitting(data, { gown, armlets, limbs, sleeves, veils });
    await yieldWork();
    codexPerformance(data, catalog);
  }
  await yieldWork();
  const actor = RigPlayer.createCharacter(data);
  await Promise.all(
    Object.entries(data.images).map(async ([id, url]) => {
      actor.images.set(id, await sheet(url));
    }),
  );
  signal.throwIfAborted();
  if (outfit === "default") dress(actor);
  if (outfit === "claude") dressClaude(actor);
  if (outfit === "codex") fitGarment(actor, catalog);
  const player =
    outfit === "codex" || outfit === "claude"
      ? fittingPlayer(actor, catalog, makePlayer)
      : makePlayer(actor);
  await yieldWork();
  const canvas = document.createElement("canvas");
  canvas.className = "rig-pet";
  canvas.dataset.outfit = outfit;
  canvas.setAttribute("aria-hidden", "true");
  const view = poseView(canvas);
  const gl = canvas.getContext("webgl2");
  const camera = {
    "base-rig": { x: 0, y: 351, zoom: 312 / 800 },
    default: homewearCamera(312),
    codex: codexCamera(312),
    claude: claudeCamera(312),
  }[outfit];
  // Upload into the destination view itself. Bone 2D keys textures by
  // image identity, so successive partial draws reuse the previous batches.
  // This canvas is detached. No display clock or receipt runs until handoff.
  if (firstPose) {
    try {
      player.seek(firstPose(), 0);
      const images: Actor["images"] = new Map();
      let pixels = 0;
      for (const [id, image] of actor.images) {
        images.set(id, image);
        pixels += image.width * image.height;
        if (pixels < 1_000_000) continue;
        await yieldWork(true);
        view.draw({ data: actor.data, skeleton: actor.skeleton, images }, camera);
        pixels = 0;
      }
      await yieldWork(true);
      player.seek(firstPose(), 0);
      view.draw(actor, camera);
      if (!gl || gl.isContextLost()) throw new Error("Lost rig rendering context");
    } catch (error) {
      dispose();
      throw error;
    }
  }
  function dispose() {
    canvas.remove();
    view.dispose();
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    for (const [id, image] of actor.images) {
      if (!data.images[id]?.startsWith("data:") && image instanceof ImageBitmap) image.close();
    }
  }
  let requested: DisplayState | undefined;
  let last = 0;
  return {
    outfit,
    canvas,
    reset() {
      requested = undefined;
    },
    paint(state: DisplayState, now: number, manual: boolean) {
      if (!gl || gl.isContextLost()) throw new Error("Lost rig rendering context");
      if (!requested) {
        player.seek(state, 0);
      } else {
        // Advance the pose that was on screen before requesting a new gesture.
        player.repeat(manual && player.state.once && player.state.id === requested);
        player.advance(Math.min((now - last) / 1000, 0.1), !manual);
        if (state !== requested) player.change(state);
      }
      requested = state;
      last = now;
      view.draw(actor, camera);
      const clip = player.state;
      const frames = Math.ceil(clip.total * 60);
      const ready = clip.id === state && !player.transitioning;
      return {
        state: clip.id,
        ready,
        frames,
        frame: Math.min(frames - 1, Math.floor(player.clock * 60)),
        phase:
          clip.id !== state
            ? "exit"
            : player.clock < clip.enter
              ? "enter"
              : clip.once
                ? "once"
                : "loop",
        running: !(ready && clip.once && !manual && player.clock >= clip.total),
      };
    },
    dispose,
  };
}
