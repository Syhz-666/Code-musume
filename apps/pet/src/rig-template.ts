import type { Motion } from "virtual:rig-player";
import rigUrl from "../assets/builtin/base.rig?url";
import { RIG_VERSION, type RigOutfit } from "./builtin-character";

// Only the parts that the outfit installers write need independent storage.
// Keep the original JSON arrays for read-only geometry and deformation samples.
type Skin = { attachments: Record<string, Record<string, object>> };
type Take = { name: string; deform: { base: Record<string, unknown> } };
type Template = {
  rigVersion: string;
  images: Record<string, string>;
  catalog: Motion[];
  skeleton: { skins: Skin[]; animations: Take[] };
};

let template: Promise<Template> | undefined;

export function clearTemplate() {
  template = undefined;
}

async function readTemplate(): Promise<Template> {
  const response = await fetch(rigUrl);
  if (!response.ok || !response.body) throw new Error("Unavailable rig");
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  const data: Template = await new Response(stream).json();
  if (data.rigVersion !== RIG_VERSION) throw new Error("Incompatible rig");
  return data;
}

async function copySkin(
  { attachments, ...skin }: Skin,
  outfit: RigOutfit,
  yieldWork: YieldWork,
): Promise<Skin> {
  const copy: Skin["attachments"] = {};
  for (const [slot, group] of Object.entries(attachments)) {
    // fitSlitLegs rewrites UVs and bone-local coordinates in place. The
    // other fittings replace attachment records or add new ones.
    if (outfit === "codex" && /^(thigh|shin|instep)\.[lr]$/.test(slot)) {
      copy[slot] = structuredClone(group);
      await yieldWork();
    } else {
      copy[slot] = Object.fromEntries(Object.entries(group).map(([id, mesh]) => [id, { ...mesh }]));
    }
  }
  return { ...skin, attachments: copy };
}

type YieldWork = () => void | Promise<void>;

export async function outfitData(
  outfit: RigOutfit,
  signal: AbortSignal,
  yieldWork: YieldWork,
): Promise<Template> {
  signal.throwIfAborted();
  // A cancelled fitting must not abort the shared read for a newer request.
  template ??= readTemplate().catch((error) => {
    template = undefined;
    throw error;
  });
  const { images, skeleton, ...metadata } = await template;
  signal.throwIfAborted();
  const { skins, animations, ...rest } = skeleton;
  // openPalms replaces entire channels but edits joint keys. Retargeting
  // also writes play ranges and the catalog's release map. Yield between
  // takes so this work can overlap the gesture already playing.
  const takes: Take[] = [];
  for (const { deform, ...take } of animations) {
    takes.push({
      ...structuredClone(take),
      deform: { ...deform, base: { ...deform.base } },
    });
    await yieldWork();
  }
  return {
    ...structuredClone(metadata),
    images: { ...images },
    skeleton: {
      ...structuredClone(rest),
      skins: await Promise.all(skins.map((skin) => copySkin(skin, outfit, yieldWork))),
      animations: takes,
    },
  };
}
