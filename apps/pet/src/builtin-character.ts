import versions from "../../../art/code-musume/animation/skeletal-lab/base/versions.json";
import rigStillsUrl from "../assets/builtin/base-rig.png";
import claudeCodexChangeUrl from "../assets/builtin/claude-codex-change.webp";
import claudeHomewearChangeUrl from "../assets/builtin/claude-homewear-change.webp";
import claudeUrl from "../assets/builtin/claude-rig.png";
import codexUrl from "../assets/builtin/codex-rig.png";
import homewearUrl from "../assets/builtin/homewear-rig.png";
import manifest from "../assets/builtin/musume.json";

export type Clip = {
  image?: string;
  row: number;
  column: number;
  frames: number;
  fps: number;
  looping: boolean;
};

export type Costume = {
  key: string;
  frames: number;
  fps: number;
  recording: (Clip & { image: string }) | null;
};

export const builtinManifest = {
  ...manifest,
  forms: manifest.forms.map(({ id, clips, ...form }) => {
    if (id !== "default" && id !== "claude" && id !== "codex" && id !== "base-rig")
      throw new Error(`Unknown outfit ${id}`);
    const defined: Record<string, Clip> = {};
    const changes: Record<string, Costume> = {};
    for (const [name, clip] of Object.entries(clips)) {
      if (!clip) continue;
      if ("rig" in clip) {
        changes[name] = { key: name, frames: clip.frames, fps: clip.fps, recording: null };
      } else if ("image" in clip && name.startsWith("form-to-")) {
        changes[name] = { key: name, frames: clip.frames, fps: clip.fps, recording: clip };
      } else defined[name] = clip;
    }
    return { ...form, id, clips: defined, changes } as const;
  }),
};
export const RIG_VERSION =
  versions.labels[String(versions.current) as keyof typeof versions.labels];
export type CharacterForm = (typeof builtinManifest.forms)[number];
export type RigOutfit = CharacterForm["id"];

export function builtinForm(id: string): CharacterForm {
  const form =
    builtinManifest.forms.find((item) => item.id === id) ??
    builtinManifest.forms.find((item) => item.id === builtinManifest.defaultForm);
  if (!form) throw new Error("Missing default outfit");
  return form;
}

export function builtinAssetUrl(image: string) {
  if (image === "homewear-rig.png") return homewearUrl;
  if (image === "base-rig.png") return rigStillsUrl;
  if (image === "claude-codex-change.webp") return claudeCodexChangeUrl;
  if (image === "claude-homewear-change.webp") return claudeHomewearChangeUrl;
  if (image === "claude-rig.png") return claudeUrl;
  if (image === "codex-rig.png") return codexUrl;
  throw new Error("Unknown builtin atlas");
}
