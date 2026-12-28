import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { STATE_LABELS } from "@code-musume/protocol";
import { describe, expect, it } from "vitest";
import { builtinAssetUrl, builtinManifest, RIG_VERSION } from "./builtin-character";

describe("bundled Code Musume character", () => {
  it("keeps default and agent forms compatible with existing configurations", () => {
    expect(builtinManifest.id).toBe("builtin");
    expect(builtinManifest.name).toBe("代码娘");
    expect(builtinManifest.defaultForm).toBe("default");
    expect(builtinManifest.agentForms).toEqual({ "claude-code": "claude", codex: "codex" });
    expect(builtinManifest.forms.map((form) => form.id)).toEqual([
      "default",
      "claude",
      "codex",
      "base-rig",
    ]);
  });

  it("uses the same eight motions and matching fallback stills for each rig outfit", () => {
    const bytes = readFileSync(resolve(import.meta.dirname, "../assets/builtin/base.rig"));
    const data = JSON.parse(gunzipSync(bytes).toString());
    expect(data.rigVersion).toBe(RIG_VERSION);
    const states = data.catalog.map((clip: { id: string }) => clip.id);
    expect([...states].sort()).toEqual(Object.keys(STATE_LABELS).sort());
    for (const [id, image] of [
      ["default", "homewear-rig.png"],
      ["base-rig", "base-rig.png"],
      ["codex", "codex-rig.png"],
      ["claude", "claude-rig.png"],
    ] as const) {
      const form = builtinManifest.forms.find((item) => item.id === id);
      if (!form) throw new Error("Missing rig outfit");
      expect(builtinAssetUrl(form.image)).toContain(image);
      expect(Object.keys(form.clips).filter((key) => !key.startsWith("form-to-"))).toEqual(states);
      for (const [index, state] of states.entries()) {
        expect(form.clips[state]).toEqual({
          row: Math.floor(index / form.columns),
          column: index % form.columns,
          fps: 1,
          frames: 1,
          looping: false,
        });
      }
    }
  });

  it("keeps the six directional costume recordings for the three automatic outfits", () => {
    const changes = builtinManifest.forms.flatMap(({ id, clips }) =>
      Object.entries(clips)
        .filter(([key]) => key.startsWith("form-to-"))
        .map(([key, clip]) => {
          expect(clip).toMatchObject({
            fps: clip.image === "costume-change.webp" ? 30 : 24,
            looping: false,
          });
          const image = clip.image ?? "";
          expect(builtinAssetUrl(image)).toContain(image);
          return [id, key.slice("form-to-".length), image, clip.frames];
        }),
    );
    expect(changes).toEqual([
      ["default", "codex", "costume-change.webp", 74],
      ["default", "claude", "claude-homewear-change.webp", 99],
      ["claude", "codex", "claude-codex-change.webp", 104],
      ["claude", "default", "claude-homewear-change.webp", 99],
      ["codex", "default", "costume-change.webp", 76],
      ["codex", "claude", "claude-codex-change.webp", 106],
    ]);
  });
});
