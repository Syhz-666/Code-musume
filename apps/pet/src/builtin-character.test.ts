import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { STATE_LABELS } from "@code-musume/protocol";
import { describe, expect, it } from "vitest";
import {
  builtinAssetUrl,
  builtinManifest,
  builtinSpriteUrl,
  isBaseRig,
  RIG_VERSION,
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
    expect(builtinSpriteUrl).toContain("spritesheet.png");
  });

  it("keeps the base rig and its fallback poses in sync with the motion catalog", () => {
    expect(isBaseRig("imported", "base-rig")).toBe(false);
    const form = builtinManifest.forms.find((item) => isBaseRig(builtinManifest.id, item.id));
    if (!form) throw new Error("Missing base rig");
    expect(builtinAssetUrl(form.image)).toContain("base-rig.png");
    const bytes = readFileSync(resolve(import.meta.dirname, "../assets/builtin/base.rig"));
    const data = JSON.parse(gunzipSync(bytes).toString());
    expect(data.rigVersion).toBe(RIG_VERSION);
    const states = data.catalog.map((clip: { id: string }) => clip.id);
    expect([...states].sort()).toEqual(Object.keys(STATE_LABELS).sort());
    expect(Object.keys(form.clips)).toEqual(states);
    for (const [index, id] of states.entries()) {
      expect(form.clips[id]).toMatchObject({
        row: Math.floor(index / form.columns),
        column: index % form.columns,
        frames: 1,
      });
    }
  });

  it("keeps the shared resolution and non-overlapping clips for all states", () => {
    for (const form of builtinManifest.forms.filter((item) => item.id === "default")) {
      expect(
        Object.keys(form.clips)
          .filter((key) => !key.startsWith("form-to-"))
          .sort(),
      ).toEqual(
        [
          ...Object.keys(STATE_LABELS),
          "thinking-enter",
          "thinking-exit",
          "working-enter",
          "working-exit",
          "waiting-permission-enter",
          "waiting-permission-exit",
          "notification-enter",
          "done-enter",
          "sleeping-enter",
          "sleeping-exit",
          "error-enter",
          "error-exit",
        ].sort(),
      );
      expect(form.cellWidth).toBe(192);
      expect(form.cellHeight).toBe(208);
      expect(form.columns).toBe(16);
      expect(form.clips.idle).toEqual({
        row: 0,
        column: 0,
        frames: 243,
        fps: 24,
        looping: true,
      });
      expect(form.clips.thinking).toMatchObject({
        image: "thinking.png",
        frames: 120,
        fps: 24,
        looping: true,
      });
      expect(form.clips["thinking-enter"]).toMatchObject({ frames: 60, fps: 48, looping: false });
      expect(form.clips["thinking-exit"]).toMatchObject({ frames: 30, fps: 60, looping: false });
      expect(builtinAssetUrl("thinking.png")).toContain("thinking.png");
      expect(builtinAssetUrl("codex-idle.png")).toContain("codex-idle.png");
      expect(form.clips.working).toMatchObject({
        image: "working.png",
        frames: 88,
        fps: 24,
        looping: true,
      });
      expect(form.clips["working-enter"]).toMatchObject({ frames: 36, fps: 48, looping: false });
      expect(form.clips["working-exit"]).toMatchObject({ frames: 30, fps: 60, looping: false });
      expect(builtinAssetUrl("working.png")).toContain("working.png");
      expect(form.clips["waiting-permission"]).toMatchObject({
        image: "attention.png",
        frames: 85,
        fps: 24,
        looping: true,
      });
      expect(form.clips["waiting-permission-enter"]).toMatchObject({ frames: 37, looping: false });
      expect(form.clips["waiting-permission-exit"]).toMatchObject({ frames: 24, looping: false });
      expect(form.clips["notification-enter"]).toEqual({
        image: "attention.png",
        row: 9,
        column: 2,
        frames: 23,
        fps: 24,
        looping: false,
      });
      expect(form.clips.notification).toEqual({
        image: "attention.png",
        row: 10,
        column: 9,
        frames: 43,
        fps: 24,
        looping: false,
      });
      expect(form.clips["done-enter"]).toEqual({
        row: 15,
        column: 5,
        frames: 25,
        fps: 24,
        looping: false,
      });
      expect(form.clips.done).toEqual({
        image: "thinking.png",
        row: 13,
        column: 2,
        frames: 36,
        fps: 24,
        looping: false,
      });
      expect(form.clips["sleeping-enter"]).toEqual({
        image: "sleeping.png",
        row: 0,
        column: 0,
        frames: 17,
        fps: 24,
        looping: false,
      });
      expect(form.clips.sleeping).toEqual({
        image: "sleeping.png",
        row: 1,
        column: 1,
        frames: 91,
        fps: 24,
        looping: true,
      });
      expect(form.clips["sleeping-exit"]).toEqual({
        image: "sleeping.png",
        row: 6,
        column: 12,
        frames: 17,
        fps: 48,
        looping: false,
      });
      expect(form.clips["error-enter"]).toEqual({
        image: "error.png",
        row: 0,
        column: 0,
        frames: 33,
        fps: 24,
        looping: false,
      });
      expect(form.clips.error).toEqual({
        image: "error.png",
        row: 2,
        column: 1,
        frames: 1,
        fps: 1,
        looping: false,
      });
      expect(form.clips["error-exit"]).toEqual({
        image: "error.png",
        row: 2,
        column: 2,
        frames: 33,
        fps: 60,
        looping: false,
      });
      expect(builtinAssetUrl("attention.png")).toContain("attention.png");
      expect(builtinAssetUrl("sleeping.png")).toContain("sleeping.png");
      expect(builtinAssetUrl("error.png")).toContain("error.png");
      expect(() => builtinAssetUrl("missing.png")).toThrow();
      const occupied = new Set<string>();
      for (const clip of Object.values(form.clips)) {
        for (let i = 0; i < clip.frames; i++) {
          const slot = `${clip.image ?? form.image}:${clip.row * form.columns + clip.column + i}`;
          expect(occupied.has(slot)).toBe(false);
          occupied.add(slot);
        }
      }
      const claudeChange = form.clips["form-to-claude"];
      if (!claudeChange) throw new Error("Missing homewear to Claude Code change");
      expect(occupied.size).toBe(1146 + claudeChange.frames);
      expect(form.clips["form-to-codex"]).toMatchObject({
        image: "costume-change.webp",
        frames: 74,
        looping: false,
      });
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
