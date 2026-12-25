declare module "virtual:rig-player" {
  import type { DisplayState } from "@code-musume/protocol";

  interface Motion {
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
