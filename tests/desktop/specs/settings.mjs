import assert from "node:assert/strict";
import { join } from "node:path";
import { desktopCase as it } from "../attempt.mjs";
import { hook, nativeInvoke, pet, refreshWindow, runDir, selectWindow, tab } from "../helpers.mjs";
export function register() {
  it("[settings/navigation] checks the settings navigation, artwork and visible content", async () => {
    assert(await (await browser.$('[data-testid="exit-app"]')).isDisplayed());
    assert(await (await browser.$('[data-testid="exit-app"]')).isEnabled());
    // The two footer controls must fit on the same line.
    const footer = await browser.execute(() => {
      const bounds = (id) => {
        const { top, bottom, left, right } = document
          .querySelector(`[data-testid="${id}"]`)
          .getBoundingClientRect();
        return { top, bottom, left, right };
      };
      return {
        exit: bounds("exit-app"),
        update: bounds("open-updates"),
        width: document.querySelector(".sidebar").clientWidth,
      };
    });
    assert(
      footer.update.top === footer.exit.top &&
        footer.update.bottom === footer.exit.bottom &&
        footer.update.left >= footer.exit.right &&
        footer.update.right <= footer.width,
      `Misaligned or clipped sidebar buttons: ${JSON.stringify(footer)}`,
    );
    for (const [name, heading, image] of [
      ["工作联动", "连接你的工作", "settings-connect"],
      ["角色与形态", "一个角色，不同面貌", "settings-character"],
      ["碎碎念", "碎碎念", "settings-banter"],
      ["使用偏好", "让她适合你的桌面", "settings-preferences"],
      ["诊断", "检查工作联动", "settings-diagnostics"],
    ]) {
      await tab(name);
      assert.equal(await (await browser.$("h2")).getText(), heading);
      if (image === "settings-connect") {
        const all = await browser.$('[data-testid="scope-user"]');
        const project = await browser.$('[data-testid="scope-project"]');
        assert.equal(await all.getAttribute("aria-pressed"), "true");
        assert.equal(await browser.$('[aria-label="项目目录"]').isExisting(), false);
        await project.click();
        await browser.$('[aria-label="项目目录"]').waitForDisplayed();
        assert.equal(await project.getAttribute("aria-pressed"), "true");
        await all.click();
        await browser.waitUntil(
          () =>
            browser.execute(
              () =>
                document.querySelector(".connections")?.getAttribute("aria-busy") === "false" &&
                document.querySelectorAll(".agent-row .tag").length === 2 &&
                [...document.querySelectorAll(".agent-row .tag")].every(
                  (tag) => tag.textContent === "尚未接线",
                ),
            ),
          { timeoutMsg: "The isolated profile should start without user hooks" },
        );
      }
      if (image === "settings-banter") {
        await (await browser.$('[data-testid="banter-settings"]')).waitForDisplayed();
      }
      if (image === "settings-character") {
        await (
          await browser.$('[data-testid="character-portrait"][data-state="ready"]')
        ).waitForDisplayed();
      }
      await browser.waitUntil(
        () =>
          browser.execute(
            () =>
              document.fonts.status === "loaded" &&
              [...document.images].every((img) => img.complete && img.naturalWidth > 0),
          ),
        { timeoutMsg: "Settings artwork did not load" },
      );
      assert(
        await browser.execute(() => {
          const page = document.querySelector(".workspace");
          return page.scrollWidth === page.clientWidth;
        }),
        `${name} overflows horizontally`,
      );
      // Keep the current page for inspection without comparing pixels.
      await browser.saveScreenshot(join(runDir, `${image}.png`));
      if (image === "settings-preferences") {
        await (await browser.$('[data-testid="open-updates"]')).click();
        const updates = await browser.$('[data-testid="updates-dialog"]');
        await updates.waitForDisplayed();
        await browser.waitUntil(async () => (await updates.getText()).includes("测试环境不会联网"));
        await assert.rejects(nativeInvoke("check_update"), /不请求 GitHub/);
        await assert.rejects(nativeInvoke("install_update", { version: "9.0.0" }), /不能执行更新/);
        await (await updates.$("button=关闭")).click();
        await updates.waitForDisplayed({ reverse: true });
        await assert.rejects(nativeInvoke("confirm_uninstall", { ticket: "forged" }), /确认已失效/);
        const open = await browser.$('[data-testid="uninstall"]');
        await open.click();
        const dialog = await browser.$("dialog[open]");
        await dialog.waitForDisplayed();
        const confirm = await browser.$('[data-testid="confirm-uninstall"]');
        await confirm.waitForEnabled();
        assert.match(await dialog.getText(), /无法恢复/);
        await (await browser.$("button=取消")).click();
        await dialog.waitForDisplayed({ reverse: true });
        await open.click();
        await dialog.waitForDisplayed();
        await confirm.waitForEnabled();
        await confirm.waitForClickable();
        await confirm.click();
        // The e2e binary has no real removal backend, even for a valid ticket.
        const blocked = await browser.$('dialog [role="alert"]');
        await blocked.waitForDisplayed();
        assert.match(await blocked.getText(), /已阻止实际卸载/);
        await (await dialog.$("button=关闭")).click();
        await dialog.waitForDisplayed({ reverse: true });
      }
    }
  });

  it("[settings/onboarding] follows an isolated hook from preview to verified work", async () => {
    const options = { agent: "codex", scope: "user", cwd: null };
    const previous = (await nativeInvoke("get_banter_status")).config;
    async function stage(name) {
      await browser.$(`[data-testid="guide"][data-step="${name}"]`).waitForDisplayed();
    }
    try {
      await nativeInvoke("e2e_set_clock_paused", { paused: true });
      await tab("工作联动");
      const restart = await browser.$("button=重新开始新手引导");
      await restart.waitForExist();
      await restart.scrollIntoView({ block: "center" });
      await restart.click();
      await stage("nickname");
      await (await browser.$('[aria-label="你的昵称"]')).setValue("小白");
      await (await browser.$("button=记住啦")).click();
      await stage("connect");
      const { config } = await nativeInvoke("get_banter_status");
      assert.equal(config.nickname, "小白");
      assert(!config.enabled && !config.idleEnabled);
      await refreshWindow("settings");
      await stage("connect");
      const preview = await browser.$('[data-testid="preview-codex"]');
      await preview.scrollIntoView({ block: "center" });
      await preview.waitForClickable();
      await preview.click();
      const confirm = await browser.$("button=确认写入");
      await confirm.waitForClickable();
      assert.equal((await nativeInvoke("hook_status", options)).installed, false);
      await confirm.click();
      await stage("verify");
      assert.equal((await nativeInvoke("hook_status", options)).installed, true);
      await hook("codex", "SessionStart");
      await stage("verify");
      await hook("codex", "UserPromptSubmit");
      await stage("verified");
      await pet({ state: "thinking", agent: "codex" });
      await browser.waitUntil(() =>
        browser.execute(() => document.querySelector(".bubble")?.textContent.includes("收到了")),
      );
      await hook("codex", "Stop");
      await pet({ state: "done" });
      assert.equal(await (await browser.$(".bubble")).getText(), "这轮好了");
      await nativeInvoke("e2e_advance_clock", { ms: 3001 });
      await browser.waitUntil(() =>
        browser.execute(() =>
          document.querySelector(".bubble")?.textContent.includes("第一次一起工作"),
        ),
      );
      await selectWindow("settings");
      await (await browser.$("button=知道啦")).click();
      await browser.$('[data-testid="guide"]').waitForExist({ reverse: true });
    } finally {
      await nativeInvoke("onboarding", { action: { type: "skip" } });
      await nativeInvoke("e2e_set_clock_paused", { paused: false });
      if ((await nativeInvoke("hook_status", options)).installed) {
        const uninstall = { ...options, operation: "uninstall" };
        const { digest } = await nativeInvoke("preview_hooks", uninstall);
        await nativeInvoke("apply_hooks", { ...uninstall, digest });
      }
      await nativeInvoke("save_banter", { config: previous, key: null, deleteKey: false });
      await nativeInvoke("reset_sessions");
    }
  });
}
