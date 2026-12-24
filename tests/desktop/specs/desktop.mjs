import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertSet, expected, parseSuites } from "../../../tools/test-suites.mjs";
import {
  nativeInvoke,
  pet,
  refreshWindow,
  runDir,
  selectWindow,
  settingsSize,
  visuals,
} from "../helpers.mjs";
import { register as animation } from "./animation.mjs";
import { register as banter } from "./banter.mjs";
import { register as character } from "./character.mjs";
import { register as settings } from "./settings.mjs";
import { register as windowCases } from "./window.mjs";
import { register as work } from "./work.mjs";

const registry = { settings, work, banter, animation, character, window: windowCases };
const groups = parseSuites(process.env.CODE_MUSUME_UI_SUITES);
describe("Actual desktop event chain and settings", () => {
  const initialConfig = {};
  before(async () => {
    // 共享 CI 机器上的渲染尖峰会让 IPC 往返超过 2s；放宽到与 wdio 的
    // waitforTimeout 一致，真正的卡死仍由 mocha 的用例超时兜底。
    await browser.setTimeout({ script: 10000 });
    await selectWindow("pet");
    const environment = await browser.execute(() => ({
      systemReducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      dpr: devicePixelRatio,
      userAgent: navigator.userAgent,
    }));
    console.log(`[environment] ${JSON.stringify(environment)}`);
    assert.equal(
      environment.systemReducedMotion,
      false,
      "Animation suite requires an explicit no-preference test environment",
    );
    await pet({ state: "idle" });
    assert.equal((await browser.$$("#app button")).length, 0);
    assert.equal(await (await browser.$(".character")).getAttribute("title"), "右键打开菜单");
    if (groups.includes("settings")) {
      assert(!(await browser.getWindowHandles()).includes("settings"));
      const config = await nativeInvoke("get_config");
      assert.equal(config.ghost, false);
      assert.equal(config.userHidden, false);
      await nativeInvoke("set_config", { config: { ...config, fullscreenHide: false } });
      await browser.waitUntil(
        () =>
          browser.execute(() => {
            const bubble = document.querySelector('.bubble.shown[data-kind="guide"]');
            return (
              bubble &&
              bubble.textContent.length > 0 &&
              document.querySelector("#app").dataset.state === "idle"
            );
          }),
        { timeoutMsg: "Fresh install did not greet the user while idle" },
      );
      assert(!(await browser.getWindowHandles()).includes("settings"));
      await nativeInvoke("set_config", {
        config: { ...config, reducedMotion: true, fullscreenHide: false },
      });
    }
    // Native menus are exercised separately through Windows computer use.
    await nativeInvoke("show_settings");
    if (groups.includes("settings")) {
      // Check the actual native default before normalizing the screenshot viewport.
      await selectWindow("settings", { prepare: false });
      await browser.$('[data-testid="guide"][data-step="nickname"]').waitForDisplayed();
      await (await browser.$("button=跳过引导")).click();
      await browser.$('[data-testid="guide"]').waitForExist({ reverse: true });
      const nativeSize = await nativeInvoke("plugin:window|inner_size");
      const scale = await nativeInvoke("plugin:window|scale_factor");
      for (const dimension of ["width", "height"]) {
        assert(
          Math.abs(nativeSize[dimension] - settingsSize[dimension] * scale) <= 1,
          `Default settings ${dimension} was ${nativeSize[dimension]}px at scale ${scale}`,
        );
      }
    }
    await selectWindow("settings");
    Object.assign(initialConfig, await nativeInvoke("get_config"));
  });
  let firstShot;
  beforeEach(async () => {
    firstShot = visuals.length;
    // Each case owns its state, including after a failed screenshot/assertion.
    await selectWindow("settings");
    await nativeInvoke("set_config", { config: initialConfig });
    await nativeInvoke("set_animation_preview_enabled", { enabled: false });
    await nativeInvoke("set_animation_preview_state", { state: null });
    await nativeInvoke("reset_sessions");
    await refreshWindow("settings");
    await refreshWindow("pet");
    await pet({ state: "idle", animationMode: "real", renderer: initialConfig.renderer });
    await selectWindow("settings");
  });
  afterEach(function () {
    // Keep only the last attempt, without allowing duplicate shots in one attempt.
    if (this.currentTest?.state !== "passed") visuals.splice(firstShot);
  });

  for (const group of groups) {
    const register = registry[group];
    assert(register, `Not a standard group: ${group}`);
    register(initialConfig);
  }
  after(() => {
    writeFileSync(join(runDir, "visual-results.json"), JSON.stringify(visuals, null, 2));
    assertSet(
      visuals.map((v) => v.name),
      expected(groups, process.env.CODE_MUSUME_UI_CASES).screenshots,
      "Missing or duplicate screenshots",
    );
  });
});
