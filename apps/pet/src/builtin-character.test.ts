import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { STATE_LABELS } from "@code-musume/protocol";
import { describe, expect, it } from "vitest";
import {
  builtinAssetUrl,
  builtinManifest,
  isBaseRig,
  RIG_VERSION,
  rigOutfit,
} from "./builtin-character";

describe("bundled homewear character", () => {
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
    expect(rigOutfit("builtin", builtinManifest.defaultForm)).toBe("default");
  });

  it("uses the same eight motions and matching fallback stills for both built-in outfits", () => {
    const bytes = readFileSync(resolve(import.meta.dirname, "../assets/builtin/base.rig"));
    const data = JSON.parse(gunzipSync(bytes).toString());
    expect(data.rigVersion).toBe(RIG_VERSION);
    const states = data.catalog.map((clip: { id: string }) => clip.id);
    expect([...states].sort()).toEqual(Object.keys(STATE_LABELS).sort());
    for (const id of ["default", "base-rig"]) {
      expect(rigOutfit("imported", id)).toBeNull();
      expect(rigOutfit("builtin", id)).toBe(id);
      expect(isBaseRig("builtin", id)).toBe(id === "base-rig");
      const form = builtinManifest.forms.find((item) => item.id === id);
      if (!form) throw new Error("Missing rig outfit");
      expect(builtinAssetUrl(form.image)).toContain(
        id === "default" ? "homewear-rig.png" : "base-rig.png",
      );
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
    for (const id of ["codex", "claude", null]) expect(rigOutfit("builtin", id)).toBeNull();
  });

  it("keeps both recorded departures and excludes the old homewear animation pages", () => {
    const home = builtinManifest.forms.find((form) => form.id === "default");
    expect(home).toMatchObject({ cellWidth: 192, cellHeight: 208, columns: 16 });
    expect(home?.clips["form-to-codex"]).toMatchObject({
      image: "costume-change.webp",
      frames: 74,
      looping: false,
    });
    expect(home?.clips["form-to-claude"]).toMatchObject({
      image: "claude-homewear-change.webp",
      frames: 99,
      looping: false,
    });
    for (const image of ["spritesheet", "attention", "working", "thinking", "error", "sleeping"]) {
      expect(() => builtinAssetUrl(image + ".png")).toThrow();
    }
  });

  it("uses dedicated Codex artwork for each state and a separate return clip", () => {
    const codex = builtinManifest.forms.find((form) => form.id === "codex");
    expect(codex?.image).toBe("codex-idle.png");
    if (!codex) throw new Error("Missing Codex form");
    for (const state of Object.keys(STATE_LABELS)) {
      const clip = codex.clips[state];
      if (!clip) throw new Error(`Missing Codex clip for ${state}`);
      expect(clip.frames).toBeGreaterThan(1);
      const image = clip.image ?? codex.image;
      expect(image).toMatch(/^codex-/);
      expect(builtinAssetUrl(image)).toContain(image);
    }
    expect(codex.clips["form-to-default"]).toMatchObject({
      image: "costume-change.webp",
      frames: 76,
      looping: false,
    });
    expect(codex.clips["form-to-claude"]?.image).toBe("claude-codex-change.webp");
  });

  it("uses the Claude Code outfit for all eight states and all four costume directions", () => {
    const form = (id: string) => {
      const found = builtinManifest.forms.find((candidate) => candidate.id === id);
      if (!found) throw new Error(`Missing form ${id}`);
      return found;
    };
    const claude = form("claude");
    expect(claude.image).toBe("claude-idle.webp");
    for (const key of Object.keys(STATE_LABELS)) {
      expect(claude.clips[key]).toMatchObject({
        fps: 24,
        looping: !["done", "notification"].includes(key),
      });
      expect(claude.clips[key]?.frames).toBeGreaterThan(1);
    }
    for (const [source, target, page] of [
      ["default", "claude", "claude-homewear-change.webp"],
      ["claude", "default", "claude-homewear-change.webp"],
      ["codex", "claude", "claude-codex-change.webp"],
      ["claude", "codex", "claude-codex-change.webp"],
    ] as const) {
      const change = form(source).clips[`form-to-${target}`];
      expect(change).toMatchObject({ image: page, fps: 24, looping: false });
      expect(change).not.toEqual(form(target).clips[`form-to-${source}`]);
      expect(builtinAssetUrl(page)).toContain(page);
    }
    for (const [key, clip] of Object.entries(claude.clips)) {
      if (key.startsWith("form-to-")) continue;
      const page = clip.image ?? claude.image;
      expect(page).toMatch(/^claude-/);
      expect(builtinAssetUrl(page)).toContain(page);
    }
  });
});
