declare module "virtual:rig-player" {
  import type { DisplayState } from "@code-musume/protocol";

  export interface Motion {
    id: DisplayState;
    total: number;
    enter: number;
    hold: number;
    once: boolean;
  }
  export interface Actor {
    readonly time: number;
    data: { catalog: Motion[]; rigVersion: string };
    images: Map<string, HTMLImageElement | ImageBitmap>;
    skeleton: object;
  }
  export const RigPlayer: { createCharacter(data: unknown): Actor };
  export type ClipTimings = Record<string, { frames: number; fps: number }>;
  export const codexTimings: ClipTimings;
  export const claudeTimings: ClipTimings;
  export function poseView(canvas: HTMLCanvasElement): {
    draw(
      actor: Pick<Actor, "data" | "skeleton" | "images">,
      camera: { x: number; y: number; zoom: number },
    ): void;
    dispose(): void;
  };
  export function makePlayer(actor: Actor): {
    readonly state: Motion;
    readonly clock: number;
    readonly transitioning: boolean;
    change(id: DisplayState): void;
    seek(id: DisplayState, time: number): void;
    advance(seconds: number, holdOnce?: boolean): void;
    repeat(enabled: boolean): void;
  };
}

declare module "*/base/torso.mjs" {
  export function installTorso(data: unknown, url: string): void;
}

declare module "*/homewear/garment.mjs" {
  import type { Actor } from "virtual:rig-player";
  export function installGarment(data: unknown, url: string): void;
  export function dress(actor: Actor): Actor;
  export function homewearCamera(height: number): { x: number; y: number; zoom: number };
}

declare module "*/base/retarget.mjs" {
  import type { Actor, Motion, makePlayer } from "virtual:rig-player";
  export function fittingPlayer(
    actor: Actor,
    catalog: Motion[],
    create: typeof makePlayer,
  ): ReturnType<typeof makePlayer>;
}

declare module "*/claude/garment.mjs" {
  import type { Actor } from "virtual:rig-player";
  export function installClaude(
    data: unknown,
    images: Record<"dress" | "linen" | "capes", string>,
  ): void;
  export function dressClaude(actor: Actor): Actor;
  export function claudeCamera(height: number): { x: number; y: number; zoom: number };
}

declare module "*/claude/timeline.mjs" {
  import type { ClipTimings, Motion } from "virtual:rig-player";
  export function claudeTimeline(base: Motion[], timings: ClipTimings): Motion[];
}

declare module "*/claude/performance.mjs" {
  import type { Motion } from "virtual:rig-player";
  export function claudePerformance(data: unknown, catalog: Motion[]): void;
}

declare module "*/codex/timeline.mjs" {
  import type { ClipTimings, Motion } from "virtual:rig-player";
  export function codexCamera(height: number): { x: number; y: number; zoom: number };
  export function codexTimeline(base: Motion[], timings: ClipTimings, full: boolean): Motion[];
}

declare module "*/codex/fitting.mjs" {
  import type { Actor, Motion } from "virtual:rig-player";
  export function installFitting(
    data: unknown,
    images: Record<"gown" | "armlets" | "sleeves" | "veils" | "limbs", string>,
  ): void;
  export function fitGarment(actor: Actor, catalog: Motion[]): Actor;
}

declare module "*/codex/performance.mjs" {
  import type { Motion } from "virtual:rig-player";
  export function codexPerformance(data: unknown, catalog: Motion[]): void;
}

declare module "*/costume/stage.mjs" {
  import type { Actor } from "virtual:rig-player";
  export type Outfit = "default" | "codex";
  export type Orders = Record<Outfit, string[]>;
  export function prepareCostume(
    data: unknown,
    art: Record<"torso" | "pink" | "gown" | "armlets" | "sleeves" | "veils" | "limbs", string>,
    clips: Record<Outfit, { frames: number; fps: number }>,
    codexIdle: object,
  ): Orders;
  export function createStage(
    actor: Actor,
    orders: Orders,
    height: number,
    draw: (outfit: Outfit, camera: { x: number; y: number; zoom: number }) => HTMLCanvasElement,
  ): {
    canvas: HTMLCanvasElement;
    paint(target: Outfit, seconds: number, fx: boolean, idleTime: number): HTMLCanvasElement;
  };
}
