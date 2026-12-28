import assert from "node:assert/strict";
import {
  hook,
  makeCharacter,
  manualPet,
  nativeInvoke,
  pet,
  selectWindow,
  setRendererConfig,
} from "../helpers.mjs";

describe("Isolated restart setup", () => {
  it("[restart/prepare] persists preferences and leaves a real work event active", async () => {
    await browser.setTimeout({ script: 10000 });
    await pet({ state: "idle" });
    // A fallback applies to this window only. The next launch should try Pixi again.
    await nativeInvoke("show_settings");
    await selectWindow("settings");
    const config = await nativeInvoke("get_config");
    await setRendererConfig({ ...config, renderer: "dom", fullscreenHide: true });
    await pet({ state: "idle", renderer: "dom", animationRunning: true });
    await selectWindow("settings");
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
