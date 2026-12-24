import type { CharacterManifest, Clip } from "@code-musume/protocol";
import versions from "../../../art/code-musume/animation/skeletal-lab/base/versions.json";
import attentionUrl from "../assets/builtin/attention.png";
import rigStillsUrl from "../assets/builtin/base-rig.png";
import claudeCodexChangeUrl from "../assets/builtin/claude-codex-change.webp";
import claudeHomewearChangeUrl from "../assets/builtin/claude-homewear-change.webp";
import claudeIdleUrl from "../assets/builtin/claude-idle.webp";
import claudeReactionsUrl from "../assets/builtin/claude-reactions.webp";
import claudeRestUrl from "../assets/builtin/claude-rest.webp";
import claudeSleepingUrl from "../assets/builtin/claude-sleeping.webp";
import claudeThinkingUrl from "../assets/builtin/claude-thinking.webp";
import claudeWorkUrl from "../assets/builtin/claude-work.webp";
import codexIdleUrl from "../assets/builtin/codex-idle.png";
import codexReactionsUrl from "../assets/builtin/codex-reactions.webp";
import codexRestUrl from "../assets/builtin/codex-rest.webp";
import codexThinkingUrl from "../assets/builtin/codex-thinking.webp";
import codexWorkUrl from "../assets/builtin/codex-work.webp";
import costumeChangeUrl from "../assets/builtin/costume-change.webp";
import errorUrl from "../assets/builtin/error.png";
import manifest from "../assets/builtin/musume.json";
import sleepingUrl from "../assets/builtin/sleeping.png";
import spriteUrl from "../assets/builtin/spritesheet.png";
import thinkingUrl from "../assets/builtin/thinking.png";
import workingUrl from "../assets/builtin/working.png";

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
export const builtinSpriteUrl = spriteUrl;
export const RIG_VERSION =
  versions.labels[String(versions.current) as keyof typeof versions.labels];
export function isBaseRig(characterId: string, formId: string | null) {
  return characterId === "builtin" && formId === "base-rig";
}
export function builtinAssetUrl(image: string) {
  if (image === "base-rig.png") return rigStillsUrl;
  if (image === "spritesheet.png") return spriteUrl;
  if (image === "thinking.png") return thinkingUrl;
  if (image === "working.png") return workingUrl;
  if (image === "attention.png") return attentionUrl;
  if (image === "claude-codex-change.webp") return claudeCodexChangeUrl;
  if (image === "claude-homewear-change.webp") return claudeHomewearChangeUrl;
  if (image === "claude-idle.webp") return claudeIdleUrl;
  if (image === "claude-reactions.webp") return claudeReactionsUrl;
  if (image === "claude-sleeping.webp") return claudeSleepingUrl;
  if (image === "claude-rest.webp") return claudeRestUrl;
  if (image === "claude-thinking.webp") return claudeThinkingUrl;
  if (image === "claude-work.webp") return claudeWorkUrl;
  if (image === "codex-idle.png") return codexIdleUrl;
  if (image === "codex-reactions.webp") return codexReactionsUrl;
  if (image === "codex-rest.webp") return codexRestUrl;
  if (image === "codex-thinking.webp") return codexThinkingUrl;
  if (image === "codex-work.webp") return codexWorkUrl;
  if (image === "costume-change.webp") return costumeChangeUrl;
  if (image === "error.png") return errorUrl;
  if (image === "sleeping.png") return sleepingUrl;
  throw new Error("Unknown builtin atlas");
}
