import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { desktopCase as it } from "../attempt.mjs";
import {
  choose,
  chooseRenderer,
  health,
  hook,
  manualPet,
  nativeInvoke,
  pet,
  refreshWindow,
  runDir,
  selectWindow,
  setRendererConfig,
  tab,
  withPausedClock,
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
    await (await browser.$("button=保存形态设置")).click();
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
    await (await browser.$("button=保存形态设置")).click();
    await pet({ form: "codex" });
  });
  it("[character/rig] follows work in either renderer when the base outfit is selected", async () => {
    const config = await nativeInvoke("get_config");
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
      await (await browser.$("button=保存形态设置")).click();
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
      await hook(cx, "PreToolUse", { tool_use_id: "rig-work" });
      await pet({ ...live, renderer, visualState: "working" });
      await tab("角色与形态");
      await choose('[data-testid="form-select"]', "");
      await (await browser.$("button=保存形态设置")).click();
      await pet({ agent: cx, form: "codex", visualForm: "codex", atlas: "base.rig" });
      assert.equal(
        await browser.execute(() => document.querySelector(".rig-pet")?.dataset.outfit),
        "codex",
      );
    }
  });
  it("[character/preview] keeps preview separate from real work and unsaved form edits across renderer changes", async () => {
    await selectWindow("settings");
    await assert.rejects(
      nativeInvoke("set_animation_preview_state", { state: "working" }),
      /请先开启/,
    );
    await assert.rejects(nativeInvoke("set_animation_preview_state", { state: "invalid-state" }));
    await tab("角色与形态");
    await choose('[data-testid="form-select"]', "claude");
    const toggle = await browser.$('[data-testid="animation-preview-enabled"]');
    assert.equal(await toggle.isSelected(), false);
    await toggle.click();
    await (await browser.$('[data-testid="animation-preview-state"]')).waitForDisplayed();
    const saved = JSON.parse(readFileSync(join(runDir, "config/config.json"), "utf8"));
    assert.equal(saved.formLock, null);
    assert.equal(saved.manualAnimationEnabled, true);
    await pet({ state: "idle", displayState: "idle", animationMode: "real", form: "default" });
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
    await browser.refresh();
    await tab("角色与形态");
    assert.equal(
      await (await browser.$('[data-testid="animation-preview-state"]')).getValue(),
      "sleeping",
    );
    await chooseRenderer("dom");
    await browser.closeWindow();
    await manualPet("sleeping", "waiting-permission");
    await nativeInvoke("show_settings");
    await tab("角色与形态");
    assert.equal(
      await (await browser.$('[data-testid="animation-preview-state"]')).getValue(),
      "sleeping",
    );
    await selectWindow("pet");
    await browser.refresh();
    await manualPet("sleeping", "waiting-permission");
    await withPausedClock(async () => {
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
    });
  });
}
