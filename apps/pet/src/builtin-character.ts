import type { CharacterManifest, Clip } from "@code-musume/protocol";
import versions from "../../../art/code-musume/animation/skeletal-lab/base/versions.json";
import rigStillsUrl from "../assets/builtin/base-rig.png";
import claudeCodexChangeUrl from "../assets/builtin/claude-codex-change.webp";
import claudeHomewearChangeUrl from "../assets/builtin/claude-homewear-change.webp";
import claudeUrl from "../assets/builtin/claude-rig.png";
import codexUrl from "../assets/builtin/codex-rig.png";
import costumeChangeUrl from "../assets/builtin/costume-change.webp";
import homewearUrl from "../assets/builtin/homewear-rig.png";
import manifest from "../assets/builtin/musume.json";

export const builtinManifest: CharacterManifest = {
  ...manifest,
  forms: manifest.forms.map(({ clips, ...form }) => {
    const defined: Record<string, Clip> = {};
    for (const [name, clip] of Object.entries(clips)) {
      if (clip) defined[name] = clip;
    }
    return { ...form, clips: defined };
  }),
};
export const RIG_VERSION =
  versions.labels[String(versions.current) as keyof typeof versions.labels];
export function isBaseRig(characterId: string, formId: string | null) {
  return characterId === "builtin" && formId === "base-rig";
}
export type RigOutfit = "base-rig" | "default" | "codex" | "claude";
export function rigOutfit(characterId: string, formId: string | null): RigOutfit | null {
  return characterId === "builtin" &&
    (formId === "base-rig" || formId === "default" || formId === "codex" || formId === "claude")
    ? formId
    : null;
}
export function builtinAssetUrl(image: string) {
  if (image === "homewear-rig.png") return homewearUrl;
  if (image === "base-rig.png") return rigStillsUrl;
  if (image === "claude-codex-change.webp") return claudeCodexChangeUrl;
  if (image === "claude-homewear-change.webp") return claudeHomewearChangeUrl;
  if (image === "claude-rig.png") return claudeUrl;
  if (image === "codex-rig.png") return codexUrl;
  if (image === "costume-change.webp") return costumeChangeUrl;
  throw new Error("Unknown builtin atlas");
}
