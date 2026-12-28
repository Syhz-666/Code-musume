import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  choose,
  chooseRenderer,
  health,
  hook,
  makeCharacter,
  manualPet,
  nativeInvoke,
  pet,
  refreshWindow,
  runDir,
  screenshot,
  selectWindow,
  setRendererConfig,
  tab,
} from "../helpers.mjs";

const cc = "claude-code";
const cx = "codex";
export function register() {
  it("[character/forms] saves form settings through controls and preserves them across page reload", async () => {
    await hook(cx, "PreToolUse", { tool_use_id: "form-settings" });
    await pet({ state: "working", agent: cx, form: "codex" });
    await tab("角色与形态");
    await choose('[data-testid="form-select"]', "claude");
    await browser.waitUntil(
      async () => {
        const portrait = await browser.$('[data-testid="character-portrait"]');
        return (
          (await portrait.getAttribute("data-state")) === "ready" &&
          (await portrait.getText()).includes("Claude 形态")
        );
      },
      { timeoutMsg: "The wardrobe did not preview the selected Claude form before saving" },
    );
    await (await browser.$("button=保存角色选择")).click();
    await pet({ agent: cx, form: "claude" });
    await selectWindow("settings");
    await browser.refresh();
    await tab("角色与形态");
    assert.equal(await (await browser.$('[data-testid="form-select"]')).getValue(), "claude");
    assert.equal(
      JSON.parse(readFileSync(join(runDir, "config/config.json"), "utf8")).formLock,
      "claude",
    );
    await choose('[data-testid="form-select"]', "");
    await (await browser.$("button=保存角色选择")).click();
    await pet({ form: "codex" });
  });
  it("[character/rig] follows work in either renderer when the base outfit is selected", async () => {
    const config = { ...(await nativeInvoke("get_config")), reducedMotion: false };
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      await nativeInvoke("reset_sessions");
      await setRendererConfig({ ...config, renderer });
      await pet({ renderer, form: "default", state: "idle" });
      assert.equal(
        await browser.execute(() => document.querySelector(".rig-pet")?.dataset.outfit),
        "default",
      );
      await refreshWindow("settings");
      await tab("角色与形态");
      await choose('[data-testid="form-select"]', "base-rig");
      await (await browser.$("button=保存角色选择")).click();
      const live = {
        form: "base-rig",
        atlas: "base.rig",
        animationRunning: true,
        visualReady: true,
      };
      await pet({ ...live, renderer, visualState: "idle" });
      assert.equal(
        await browser.execute(() => document.querySelector(".rig-pet")?.dataset.outfit),
        "base-rig",
      );
      await hook(cx, "UserPromptSubmit");
      await pet({ ...live, agent: cx, visualState: "thinking", animationPhase: "loop" });
      await browser.waitUntil(() =>
        browser.execute(() => {
          const canvas = document.querySelector("canvas.rig-pet");
          return canvas?.width > 0 && Number(document.querySelector("#app").dataset.frame) > 90;
        }),
      );
      writeFileSync(
        join(runDir, `rig-${renderer}.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await selectWindow("settings");
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      for (const state of [
        "idle",
        "working",
        "waiting-permission",
        "notification",
        "done",
        "error",
        "sleeping",
      ]) {
        await selectWindow("settings");
        await nativeInvoke("set_animation_preview_state", { state });
        await manualPet(state, "thinking");
        await browser.waitUntil(() =>
          browser.execute((target) => {
            const d = document.querySelector("#app").dataset;
            return (
              d.visualState === target &&
              d.visualReady === "true" &&
              d.atlas === "base.rig" &&
              d.animationRunning === "true"
            );
          }, state),
        );
      }
      await selectWindow("settings");
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await pet({ ...live, visualState: "thinking", animationMode: "real" });
      await selectWindow("settings");
      await nativeInvoke("set_config", {
        config: { ...config, renderer, formLock: "base-rig", reducedMotion: true },
      });
      await hook(cx, "PreToolUse", { tool_use_id: "rig-work" });
      await pet({
        form: "base-rig",
        visualState: "working",
        animationRunning: false,
        animationPhase: "still",
      });
      await tab("角色与形态");
      await choose('[data-testid="form-select"]', "");
      await (await browser.$("button=保存角色选择")).click();
      await pet({ agent: cx, form: "codex", visualForm: "codex", atlas: "base.rig" });
      assert.equal(
        await browser.execute(() => document.querySelector(".rig-pet")?.dataset.outfit),
        "codex",
      );
    }
  });
  it("[character/preview] manually previews all eight states without overriding real work in either renderer", async () => {
    await selectWindow("settings");
    await assert.rejects(
      nativeInvoke("set_animation_preview_state", { state: "working" }),
      /请先开启/,
    );
    await assert.rejects(nativeInvoke("set_animation_preview_state", { state: "invalid-state" }));
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      await nativeInvoke("reset_sessions");
      await chooseRenderer(renderer);
      await pet({ renderer, state: "idle", animationMode: "real" });
      await tab("角色与形态");
      const toggle = await browser.$('[data-testid="animation-preview-enabled"]');
      assert.equal(await toggle.isSelected(), false);
      await toggle.click();
      await (await browser.$('[data-testid="animation-preview-state"]')).waitForDisplayed();
      await pet({ state: "idle", displayState: "idle", animationMode: "real" });
      for (const state of [
        "idle",
        "thinking",
        "working",
        "waiting-permission",
        "notification",
        "done",
        "error",
        "sleeping",
      ]) {
        await tab("角色与形态");
        await choose('[data-testid="animation-preview-state"]', state);
        await manualPet(state, "idle");
        writeFileSync(
          join(runDir, `manual-${renderer}-${state}.png`),
          Buffer.from(await browser.takeScreenshot(), "base64"),
        );
      }
      await hook(cc, "UserPromptSubmit");
      await manualPet("sleeping", "thinking");
      await hook(cc, "PermissionRequest", { tool_use_id: "manual-wait" });
      await manualPet("sleeping", "waiting-permission");
      const waiting = await health();
      assert.equal(waiting.projection.pendingCount, 1);
      assert.notEqual(waiting.renderReceipt?.revision, waiting.projection.revision);
      await selectWindow("pet");
      const falseReceipt = await nativeInvoke("report_rendered", {
        instanceId: waiting.projection.instanceId,
        revision: waiting.projection.revision,
      });
      assert.equal(falseReceipt, false);
      await tab("角色与形态");
      assert.match(
        await (await browser.$('[data-testid="animation-preview-real-state"]')).getText(),
        /等你处理/,
      );
      await (await browser.$('[data-testid="animation-preview-panel"]')).scrollIntoView();
      writeFileSync(
        join(runDir, `settings-manual-${renderer}.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await browser.refresh();
      await tab("角色与形态");
      assert.equal(
        await (await browser.$('[data-testid="animation-preview-state"]')).getValue(),
        "sleeping",
      );
      if (renderer === "dom") {
        await browser.closeWindow();
        await manualPet("sleeping", "waiting-permission");
        await nativeInvoke("show_settings");
        await tab("角色与形态");
        assert.equal(
          await (await browser.$('[data-testid="animation-preview-state"]')).getValue(),
          "sleeping",
        );
      }
      await selectWindow("pet");
      await browser.refresh();
      await manualPet("sleeping", "waiting-permission");
      await hook(cc, "Stop");
      await manualPet("sleeping", "done");
      await tab("角色与形态");
      await (await browser.$('[data-testid="animation-preview-return"]')).click();
      await pet({ state: "done", displayState: "done", animationMode: "real" });
      const returned = await health();
      assert.equal(returned.projection.pendingCount, 0);
      assert.equal(returned.renderReceipt?.revision, returned.projection.revision);
      await tab("角色与形态");
      assert.equal(
        await (await browser.$('[data-testid="animation-preview-enabled"]')).isSelected(),
        true,
      );
      await choose('[data-testid="animation-preview-state"]', "working");
      await manualPet("working", "done");
      await tab("角色与形态");
      await (await browser.$('[data-testid="animation-preview-enabled"]')).click();
      await pet({ state: "done", displayState: "done", animationMode: "real" });
      assert.equal(
        JSON.parse(readFileSync(join(runDir, "config/config.json"), "utf8")).manualAnimationEnabled,
        false,
      );
    }
  });
  it("[character/missing] keeps preview controls separate from unsaved settings and reports missing clips", async () => {
    await tab("角色与形态");
    await choose('[data-testid="form-select"]', "claude");
    await (await browser.$('[data-testid="animation-preview-enabled"]')).click();
    await (await browser.$('[data-testid="animation-preview-state"]')).waitForDisplayed();
    const saved = JSON.parse(readFileSync(join(runDir, "config/config.json"), "utf8"));
    assert.equal(saved.formLock, null);
    assert.equal(saved.manualAnimationEnabled, true);
    await choose('[data-testid="form-select"]', "");
    const directory = makeCharacter();
    const path = join(directory, "musume.json");
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    for (const form of manifest.forms) form.clips = { idle: form.clips.idle };
    writeFileSync(path, JSON.stringify(manifest));
    const imported = await nativeInvoke("import_character", { source: directory });
    const config = await nativeInvoke("get_config");
    await nativeInvoke("set_config", { config: { ...config, characterId: imported.id } });
    await browser.refresh();
    await tab("角色与形态");
    await choose('[data-testid="animation-preview-state"]', "error");
    await (await browser.$('[data-testid="animation-preview-missing"]')).waitForDisplayed();
    assert.match(
      await (await browser.$('[data-testid="animation-preview-missing"]')).getText(),
      /显示待机/,
    );
    await (await browser.$('[data-testid="animation-preview-return"]')).click();
    await (await browser.$('[data-testid="animation-preview-enabled"]')).click();
    await choose('[data-testid="character-select"]', "builtin");
    await (await browser.$("button=保存角色选择")).click();
    await selectWindow("settings");
    await nativeInvoke("reset_sessions");
    await pet({ character: "builtin", state: "idle", animationMode: "real" });
  });
  it("[character/atlas] imports declared atlas pages and rejects undeclared page requests", async () => {
    await tab("角色与形态");
    const directory = makeCharacter();
    const path = join(directory, "musume.json");
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    writeFileSync(join(directory, "thinking.png"), readFileSync(join(directory, "pet.png")));
    for (const form of manifest.forms) form.clips.thinking.image = "thinking.png";
    writeFileSync(path, JSON.stringify(manifest));
    const imported = await nativeInvoke("import_character", { source: directory });
    assert(existsSync(join(runDir, "config/characters", imported.id, "thinking.png")));
    const page = await nativeInvoke("get_character_asset", {
      id: imported.id,
      form: "default",
      image: "thinking.png",
    });
    assert.equal(
      page,
      `data:image/png;base64,${readFileSync(join(directory, "thinking.png")).toString("base64")}`,
    );
    await assert.rejects(
      nativeInvoke("get_character_asset", {
        id: imported.id,
        form: "default",
        image: "../pet.png",
      }),
    );
    await assert.rejects(
      nativeInvoke("get_character_asset", {
        id: imported.id,
        form: "default",
        image: "missing.png",
      }),
    );
    const config = await nativeInvoke("get_config");
    await nativeInvoke("set_config", {
      config: { ...config, characterId: imported.id, reducedMotion: true },
    });
    await nativeInvoke("set_animation_preview_enabled", { enabled: true });
    await nativeInvoke("set_animation_preview_state", { state: "thinking" });
    await selectWindow("pet");
    await browser.waitUntil(async () => {
      const value = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
      return (
        value.character === imported.id &&
        value.atlas === "thinking.png" &&
        value.visualReady === "true"
      );
    });
    await nativeInvoke("set_animation_preview_enabled", { enabled: false });
    await nativeInvoke("set_config", {
      config: { ...config, characterId: "builtin", reducedMotion: true },
    });
    await nativeInvoke("reset_sessions");
    await pet({ character: "builtin", state: "idle" });
  });
  it("[character/import] imports real image data and shows an actionable error for invalid input", async () => {
    await hook(cx, "PreToolUse", { tool_use_id: "import-working" });
    await pet({ state: "working", agent: cx, form: "codex" });
    await tab("角色与形态");
    const directory = makeCharacter();
    await (await browser.$('[aria-label="角色来源路径"]')).setValue(directory);
    await (await browser.$("button=导入并使用")).click();
    await browser.waitUntil(async () =>
      (await browser.$('[role="status"]')).getText().then((t) => t.includes("已导入")),
    );
    const imported = (await health()).projection.characterId;
    assert(imported.startsWith("import-"));
    assert(existsSync(join(runDir, "config/characters", imported, "LICENSE")));
    await pet({ character: imported, form: "codex" });
    await screenshot("imported-character");
    await tab("角色与形态");
    await (await browser.$('[aria-label="角色来源路径"]')).setValue(join(directory, "missing.png"));
    await (await browser.$("button=导入并使用")).click();
    await (await browser.$('[role="alert"]')).waitForDisplayed();
    assert.equal((await health()).projection.characterId, imported);
    await choose('[data-testid="character-select"]', "builtin");
    await (await browser.$("button=保存角色选择")).click();
    await pet({ character: "builtin" });
  });
}
