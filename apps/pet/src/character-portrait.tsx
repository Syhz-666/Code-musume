import type { CharacterForm } from "@code-musume/protocol";
import { useEffect, useRef, useState } from "react";
import { invoke } from "./bridge";
import { builtinAssetUrl, isBaseRig } from "./builtin-character";
import { Icon } from "./settings-art";
import { spriteFramePosition } from "./sprite-layout";

export function formName(characterId: string, id: string) {
  if (isBaseRig(characterId, id)) return "基础服装";
  if (characterId === "builtin") {
    if (id === "default") return "居家睡衣";
    if (id === "claude") return "Claude 形态";
    if (id === "codex") return "Codex 形态";
  }
  return id;
}

// Decode just the selected atlas and keep only the idle frame on the canvas.
export function CharacterPortrait({ id, form }: { id: string; form: CharacterForm }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    let cancelled = false;
    async function paint() {
      const idle = form.clips.idle;
      if (!idle) throw new Error("Missing idle frame");
      const name = idle.image ?? form.image;
      const src =
        id === "builtin"
          ? builtinAssetUrl(name)
          : await invoke<string>("get_character_asset", { id, form: form.id, image: name });
      if (cancelled) return;
      const img = new Image();
      img.src = src;
      await img.decode();
      const ctx = canvas.current?.getContext("2d");
      if (cancelled || !ctx) return;
      const { row, column } = spriteFramePosition(form.columns, idle, 0);
      const { cellWidth: w, cellHeight: h } = form;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, column * w, row * h, w, h, 0, 0, w, h);
      setState("ready");
    }
    setState("loading");
    void paint().catch(() => {
      if (!cancelled) setState("failed");
    });
    return () => {
      cancelled = true;
    };
  }, [form, id]);
  return (
    <div className="portrait" data-testid="character-portrait" data-state={state}>
      <Icon name="sparkle" size={26} />
      <Icon name="sparkle" />
      <canvas
        ref={canvas}
        width={form.cellWidth}
        height={form.cellHeight}
        hidden={state !== "ready"}
        aria-label={formName(id, form.id)}
      />
      {state !== "ready" && <small>{state === "failed" ? "预览暂不可用" : "正在加载…"}</small>}
      <span>{formName(id, form.id)}</span>
    </div>
  );
}
