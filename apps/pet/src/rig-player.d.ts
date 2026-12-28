declare module "virtual:rig-player" {
  import type { DisplayState } from "@code-musume/protocol";

  export interface Motion {
    id: DisplayState;
    total: number;
    enter: number;
    hold: number;
    poster: number;
    once: boolean;
  }
  export interface Actor {
    data: { catalog: Motion[]; rigVersion: string };
  }
  export const RigPlayer: { loadCharacter(data: unknown): Promise<Actor> };
  export const codexTimings: Record<string, { frames: number; fps: number }>;
  export function poseView(canvas: HTMLCanvasElement): {
    draw(actor: Actor, camera: { x: number; y: number; zoom: number }): void;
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

declare module "*/codex/timeline.mjs" {
  import type { Actor, codexTimings, Motion, makePlayer } from "virtual:rig-player";
  export function codexCamera(height: number): { x: number; y: number; zoom: number };
  export function codexTimeline(
    base: Motion[],
    timings: typeof codexTimings,
    full: boolean,
  ): Motion[];
  export function fittingPlayer(
    actor: Actor,
    catalog: Motion[],
    create: typeof makePlayer,
  ): ReturnType<typeof makePlayer>;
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
