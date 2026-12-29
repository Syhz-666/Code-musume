import type { CharacterForm, Clip } from "./builtin-character";
import { spriteFramePosition } from "./sprite-layout";
import type { Sheet } from "./sprite-sheet";

/** Brief premultiplied blend between poses, shared by Pixi and the DOM renderer. */
export class SpriteTransition {
  readonly canvas = document.createElement("canvas");
  private snapshot = document.createElement("canvas");
  private key = "";
  private since = 0;
  private duration = 180;
  active = false;

  constructor(stage: HTMLElement) {
    this.canvas.className = "sprite-transition";
    this.canvas.setAttribute("aria-hidden", "true");
    stage.appendChild(this.canvas);
  }

  reset() {
    this.key = "";
    this.active = false;
    this.canvas.style.display = "none";
  }

  paint(
    image: Sheet,
    form: CharacterForm,
    clip: Clip,
    index: number,
    key: string,
    now: number,
    duration = 180,
  ) {
    const position = spriteFramePosition(form.columns, clip, index);
    this.mix(image, form, key, now, true, duration, position.column, position.row);
  }

  // Read the WebGL surface only on the handoff to/from a recorded costume clip.
  // Capture it in the same draw call, before the WebGL drawing buffer is cleared.
  bridgeRig(canvas: HTMLCanvasElement, form: CharacterForm, now: number, leaving: boolean) {
    if (!leaving && !this.key) return;
    // If a third outfit is queued, finish the incoming blend before
    // capturing this neutral pose for the next recording.
    const arriving = this.active || (this.key !== "" && this.key !== "rig");
    this.mix(canvas, form, "rig", now, !leaving || arriving, 120, 0, 0);
    if (!leaving && !this.active) this.reset();
  }

  private mix(
    image: Sheet | HTMLCanvasElement,
    form: CharacterForm,
    key: string,
    now: number,
    animate: boolean,
    duration: number,
    column: number,
    row: number,
  ) {
    if (this.canvas.width !== form.cellWidth || this.canvas.height !== form.cellHeight) {
      this.canvas.width = this.snapshot.width = form.cellWidth;
      this.canvas.height = this.snapshot.height = form.cellHeight;
      this.reset();
    }
    if (animate && this.key && key !== this.key) {
      const snapshot = this.snapshot.getContext("2d");
      snapshot?.clearRect(0, 0, form.cellWidth, form.cellHeight);
      // Freeze the already mixed pose when a transition is interrupted.
      snapshot?.drawImage(this.canvas, 0, 0);
      this.since = now;
      this.duration = duration;
      this.active = true;
    }
    if (!animate) this.active = false;
    this.key = key;
    const context = this.canvas.getContext("2d");
    if (!context) return;
    const progress = Math.min(1, Math.max(0, (now - this.since) / this.duration));
    const weight = this.active ? progress * progress * (3 - 2 * progress) : 1;
    context.clearRect(0, 0, form.cellWidth, form.cellHeight);
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1 - weight;
    if (this.active) context.drawImage(this.snapshot, 0, 0);
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = weight;
    context.drawImage(
      image,
      column * form.cellWidth,
      row * form.cellHeight,
      image instanceof HTMLCanvasElement ? image.width : form.cellWidth,
      image instanceof HTMLCanvasElement ? image.height : form.cellHeight,
      0,
      0,
      form.cellWidth,
      form.cellHeight,
    );
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    if (progress >= 1) this.active = false;
    const height = (144 * form.cellHeight) / form.cellWidth;
    this.canvas.style.width = "144px";
    this.canvas.style.height = `${height}px`;
    this.canvas.style.display = this.active ? "block" : "none";
  }
}
