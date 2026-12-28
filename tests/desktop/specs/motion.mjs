import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { chooseRenderer, hook, nativeInvoke, pet, runDir, selectWindow } from "../helpers.mjs";

const view = () => browser.execute(() => ({ ...document.querySelector("#app").dataset }));
async function waitForChange(target) {
  await browser.waitUntil(
    async () => {
      const frame = await view();
      return (
        frame.animationPhase === "costume" &&
        frame.segment === `form-to-${target}` &&
        Number(frame.frame) > 0 &&
        frame.visualReady === "false"
      );
    },
    { interval: 40, timeoutMsg: `Missing change to ${target}` },
  );
  return view();
}

describe("System reduced-motion preference", () => {
  it("[motion/system] plays gestures and costume changes even with legacy settings and system motion disabled", async () => {
    await browser.setTimeout({ script: 10000 });
    await selectWindow("pet");
    assert.equal(
      await browser.execute(() => matchMedia("(prefers-reduced-motion: reduce)").matches),
      true,
      "This suite must actually emulate the system reduced-motion preference",
    );
    // The isolated profile requests the retired DOM and reduced-motion options.
    const config = await nativeInvoke("get_config");
    assert(!("renderer" in config || "reducedMotion" in config));
    await pet({ renderer: "pixi", visualForm: "default", state: "idle", animationRunning: true });
    await nativeInvoke("show_settings");
    const results = [];
    for (const renderer of ["pixi", "dom"]) {
      if (renderer === "dom") {
        // Lose the Pixi surface during a real change. A window reload would skip its ending.
        await nativeInvoke("reset_sessions");
        const before = await waitForChange("default");
        await chooseRenderer(renderer);
        await selectWindow("pet", { prepare: false });
        const after = await waitForChange("default");
        assert.equal(after.instance, before.instance);
        assert(Number(after.frame) >= Number(before.frame));
        await pet({ renderer, state: "idle", visualForm: "default", animationRunning: true });
      }
      await hook("claude-code", "UserPromptSubmit");
      const change = await waitForChange("claude");
      assert.equal(change.renderer, renderer);
      assert.equal(change.atlas, "claude-homewear-change.webp");
      await pet({
        renderer,
        state: "thinking",
        visualState: "thinking",
        visualForm: "claude",
        atlas: "base.rig",
        animationRunning: true,
      });
      const first = await view();
      await browser.waitUntil(async () => (await view()).frame !== first.frame);
      const last = await view();
      results.push({
        renderer,
        view: last,
        animationAdvanced: first.frame !== last.frame,
        costumePlayed: change.animationPhase === "costume",
        costumeFrame: change.frame,
      });
      await browser.saveScreenshot(join(runDir, `system-motion-${renderer}.png`));
    }
    writeFileSync(join(runDir, "system-motion-results.json"), JSON.stringify(results, null, 2));
  });
});
