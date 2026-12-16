import assert from "node:assert/strict";
import { hook, makeCharacter, manualPet, nativeInvoke, selectWindow } from "../helpers.mjs";

describe("Isolated restart setup", () => {
  it("[restart/prepare] persists preferences and leaves a real work event active", async () => {
    await browser.setTimeout({ script: 10000 });
    await selectWindow("pet");
    const config = await nativeInvoke("get_config");
    await nativeInvoke("set_config", {
      config: { ...config, renderer: "dom", reducedMotion: true },
    });
    await nativeInvoke("set_animation_preview_enabled", { enabled: true });
    await nativeInvoke("set_animation_preview_state", { state: "sleeping" });
    const imported = await nativeInvoke("import_character", { source: makeCharacter() });
    assert.match(imported.id, /^import-/);
    await nativeInvoke("save_banter", {
      config: {
        enabled: false,
        idleEnabled: false,
        model: "mock-model",
        nickname: "小蓝",
        baseUrl: "http://127.0.0.1:1/v1",
      },
      key: null,
      deleteKey: false,
    });
    await hook("claude-code", "UserPromptSubmit");
    await manualPet("sleeping", "thinking");
  });
});
