import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

// Reproduce interruptions in archived PNG takes alongside the new rigs.
// Only the layout and the handoff compositor are still used in the app.
export function atlasReference() {
  const pet = new URL("../../../../apps/pet/src/", import.meta.url);
  return [
    new URL("sprite-layout.ts", pet),
    new URL("./sprite-playback.mjs", import.meta.url),
    new URL("sprite-transition.ts", pet),
  ]
    .map((path) =>
      stripTypeScriptTypes(readFileSync(path, "utf8"))
        .replace('import { spriteFramePosition } from "./sprite-layout";', "")
        .replace(/^export /gm, ""),
    )
    .join("\n");
}
