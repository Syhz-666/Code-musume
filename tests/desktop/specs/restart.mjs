import assert from "node:assert/strict";
import {
  changeRenderer,
  hook,
  makeCharacter,
  manualPet,
  nativeInvoke,
  pet,
  selectWindow,
} from "../helpers.mjs";

describe("Isolated restart setup", () => {
  it("[restart/prepare] persists preferences and leaves a real work event active", async () => {
    await browser.setTimeout({ script: 10000 });
    await pet({ state: "idle" });
    // Switching renderers reloads the pet WebView. Keep the command's caller alive.
    await nativeInvoke("show_settings");
    await selectWindow("settings");
    const config = await nativeInvoke("get_config");
    await changeRenderer("dom", () =>
      nativeInvoke("set_config", {
        config: { ...config, renderer: "dom", reducedMotion: true },
      }),
    );
    await pet({ state: "idle", renderer: "dom", configuredReducedMotion: true });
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
