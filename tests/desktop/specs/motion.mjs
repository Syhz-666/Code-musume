import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { changeRenderer, hook, nativeInvoke, pet, runDir, selectWindow } from "../helpers.mjs";

describe("System reduced-motion preference", () => {
  it("[motion/system] keeps both renderers still when the application animation preference is off", async () => {
    // 共享 CI 机器上的渲染尖峰会让 IPC 往返超过 2s；放宽到与 wdio 的
    // waitforTimeout 一致，真正的卡死仍由 mocha 的用例超时兜底。
    await browser.setTimeout({ script: 10000 });
    await selectWindow("pet");
    assert.equal(
      await browser.execute(() => matchMedia("(prefers-reduced-motion: reduce)").matches),
      true,
      "This suite must actually emulate the system reduced-motion preference",
    );
    await nativeInvoke("show_settings");
    const results = [];
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      const config = await nativeInvoke("get_config");
      await changeRenderer(renderer, () =>
        nativeInvoke("set_config", { config: { ...config, renderer, reducedMotion: false } }),
      );
      await nativeInvoke("reset_sessions");
      await pet({
        renderer,
        state: "idle",
        frame: 0,
        animationRunning: false,
        configuredReducedMotion: false,
        systemReducedMotion: true,
      });
      await hook("claude-code", "UserPromptSubmit");
      await pet(
        {
          state: "thinking",
          segment: "thinking",
          frame: 0,
          animationRunning: false,
          configuredReducedMotion: false,
          systemReducedMotion: true,
        },
        { latency: true },
      );
      const frozen = Buffer.from(await browser.takeScreenshot(), "base64");
      await browser.pause(400);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), frozen);
      const view = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
      results.push({ renderer, view, pixelsUnchanged: true });
      writeFileSync(join(runDir, `system-motion-${renderer}.png`), frozen);
    }
    writeFileSync(join(runDir, "system-motion-results.json"), JSON.stringify(results, null, 2));
  });
});
