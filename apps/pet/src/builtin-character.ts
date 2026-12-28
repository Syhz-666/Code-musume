import type { CharacterManifest, Clip } from "@code-musume/protocol";
import versions from "../../../art/code-musume/animation/skeletal-lab/base/versions.json";
import rigStillsUrl from "../assets/builtin/base-rig.png";
import claudeCodexChangeUrl from "../assets/builtin/claude-codex-change.webp";
import claudeHomewearChangeUrl from "../assets/builtin/claude-homewear-change.webp";
import claudeIdleUrl from "../assets/builtin/claude-idle.webp";
import claudeReactionsUrl from "../assets/builtin/claude-reactions.webp";
import claudeRestUrl from "../assets/builtin/claude-rest.webp";
import claudeSleepingUrl from "../assets/builtin/claude-sleeping.webp";
import claudeThinkingUrl from "../assets/builtin/claude-thinking.webp";
import claudeWorkUrl from "../assets/builtin/claude-work.webp";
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
export type RigOutfit = "base-rig" | "default" | "codex";
export function rigOutfit(characterId: string, formId: string | null): RigOutfit | null {
  return characterId === "builtin" &&
    (formId === "base-rig" || formId === "default" || formId === "codex")
    ? formId
    : null;
}
export function builtinAssetUrl(image: string) {
  if (image === "homewear-rig.png") return homewearUrl;
  if (image === "base-rig.png") return rigStillsUrl;
  if (image === "claude-codex-change.webp") return claudeCodexChangeUrl;
  if (image === "claude-homewear-change.webp") return claudeHomewearChangeUrl;
  if (image === "claude-idle.webp") return claudeIdleUrl;
  if (image === "claude-reactions.webp") return claudeReactionsUrl;
  if (image === "claude-sleeping.webp") return claudeSleepingUrl;
  if (image === "claude-rest.webp") return claudeRestUrl;
  if (image === "claude-thinking.webp") return claudeThinkingUrl;
  if (image === "claude-work.webp") return claudeWorkUrl;
  if (image === "codex-rig.png") return codexUrl;
  if (image === "costume-change.webp") return costumeChangeUrl;
  throw new Error("Unknown builtin atlas");
}
