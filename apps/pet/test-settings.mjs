import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const out = here("../../.test-artifacts/settings-web/");
mkdirSync(out, { recursive: true });
const pages = {
  connect: "连接你的工作",
  character: "一个角色，不同面貌",
  banter: "碎碎念",
  preferences: "让她适合你的桌面",
  diagnostics: "检查工作联动",
};
const checks = [];
const errors = [];
let browser, server, page;
try {
  process.env.VITE_E2E = "0";
  server = await createServer({
    root: here("."),
    envDir: false,
    server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, watch: null },
    cacheDir: join(out, "vite"),
    resolve: {
      alias: [
        {
          find: /^\.\/bridge$/,
          replacement: here("./tests/settings-bridge.mjs").replaceAll("\\", "/"),
        },
      ],
    },
  });
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  });
  page = await browser.newPage({ deviceScaleFactor: 1, locale: "zh-CN", serviceWorkers: "block" });
  page.setDefaultTimeout(8000);
  await page.route("**/*", (route) => {
    const request = new URL(route.request().url());
    if (request.origin === url || request.protocol === "data:" || request.protocol === "blob:")
      return route.continue();
    errors.push(`Unexpected external request: ${request.origin}`);
    return route.abort();
  });
  page.on("pageerror", (err) => errors.push(err.message));
  const testId = (id) => page.getByTestId(id);
  async function checkFooter() {
    const exit = await testId("exit-app").boundingBox();
    const update = await testId("open-updates").boundingBox();
    assert.equal(update.height, exit.height, "更新按钮应与退出按钮等高，避免撑高侧栏底部");
    assert.equal(update.y, exit.y, "侧栏底部按钮应对齐");
    assert(
      await testId("open-updates").evaluate((button) => button.scrollHeight <= button.clientHeight),
      "更新按钮的版本号和文字应完整显示",
    );
  }
  async function tab(id) {
    await testId(`tab-${id}`).click();
    await page.getByRole("heading", { name: pages[id], exact: true }).waitFor();
  }
  for (const [width, height] of [
    [969, 687],
    [640, 500],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${url}/settings.html`);
    await page.getByText("尚未接线", { exact: true }).first().waitFor();
    await checkFooter();
    assert.equal(await testId("scope-user").getAttribute("aria-pressed"), "true");
    assert.equal(await page.getByLabel("项目目录").count(), 0);
    await testId("scope-project").click();
    await page.getByLabel("项目目录").fill("mock-directory");
    await testId("scope-user").click();
    for (const id of Object.keys(pages)) {
      await tab(id);
      if (id === "character")
        await page
          .locator('[data-testid="character-portrait"][data-state="ready"] canvas')
          .waitFor();
      if (id === "banter") await testId("banter-settings").waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.waitForFunction(() =>
        Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0),
      );
      const issues = await page.evaluate(() => {
        const overflow = ["html", ".workspace", ".page", ".panel"].flatMap((selector) =>
          [...document.querySelectorAll(selector)]
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map(() => selector),
        );
        for (const el of document.querySelectorAll(
          "button:not(:disabled), select, input:not(:disabled)",
        )) {
          if (!el.checkVisibility()) continue;
          el.scrollIntoView({ block: "center", behavior: "instant" });
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          if (!hit || (!el.contains(hit) && !el.labels?.[0]?.contains(hit)))
            overflow.push(el.dataset.testid || el.tagName);
        }
        for (const node of document.querySelectorAll(".workspace,.page,html,body,aside"))
          node.scrollTop = 0;
        return overflow;
      });
      const name = `${id}-${width}x${height}`;
      await page.screenshot({ path: join(out, `${name}.png`), animations: "disabled" });
      assert.deepEqual(issues, [], `${name} clipped or covered controls`);
      if (id === "character") {
        assert.match(await testId("character-portrait").innerText(), /代码娘/);
        const forms = testId("form-select");
        assert.deepEqual(await forms.locator("option").allTextContents(), [
          "自动切换",
          "居家睡衣",
          "Claude 形态",
          "Codex 形态",
          "基础服装",
        ]);
        const auto = page.locator('.wardrobe select:not([data-testid="form-select"])');
        assert.equal(await forms.inputValue(), "");
        assert.equal(await auto.count(), 2);
        for (const name of ["Claude Code 形态", "Codex 桌面 形态"]) {
          const agent = page.getByRole("combobox", { name, exact: true });
          assert.equal(await agent.inputValue(), "");
          await agent.selectOption({ label: "基础服装" });
          assert.equal(await agent.inputValue(), "base-rig");
        }
        const save = page.getByRole("button", { name: "保存形态设置" });
        await save.click();
        await page.getByText("设置已保存", { exact: true }).waitFor();
        await forms.selectOption({ label: "基础服装" });
        await page.locator('[data-state="ready"] canvas[aria-label="基础服装"]').waitFor();
        assert.equal(await page.getByText(/骨架 v|仅限手动选择/).count(), 0);
        assert.equal(await auto.count(), 0);
        await forms.selectOption("");
        for (const agent of await auto.all()) {
          assert.equal(await agent.inputValue(), "base-rig");
          await agent.selectOption("");
        }
        await save.click();
      }
      if (id === "preferences") {
        await testId("uninstall").click();
        const modal = page.getByRole("dialog", { name: "确定彻底卸载代码娘？" });
        await modal.waitFor();
        assert.match(await modal.innerText(), /密钥/);
        assert.match(await modal.innerText(), /无法恢复/);
        await page.waitForFunction(
          () => !document.querySelector('[data-testid="confirm-uninstall"]').disabled,
        );
        assert.equal(await page.locator(":focus").innerText(), "取消");
        const bounds = await modal.boundingBox();
        assert(
          bounds.x >= 0 &&
            bounds.y >= 0 &&
            bounds.x + bounds.width <= width &&
            bounds.y + bounds.height <= height,
        );
        await page.screenshot({
          path: join(out, `uninstall-${width}x${height}.png`),
          animations: "disabled",
        });
        assert.deepEqual(await page.evaluate(() => window.uninstallTest.calls), ["prepare"]);
        await page.keyboard.press(width === 640 ? "Escape" : "Enter");
        await modal.waitFor({ state: "hidden" });
        await page.waitForFunction(() => window.uninstallTest.calls.includes("cancel"));
        assert.deepEqual(await page.evaluate(() => window.uninstallTest.calls), [
          "prepare",
          "cancel",
        ]);
      }
      checks.push(name);
    }
    const updates = testId("updates-dialog");
    await testId("open-updates").click();
    await updates.waitFor();
    await testId("auto-update").uncheck();
    await page.keyboard.press("Escape");
    await updates.waitFor({ state: "hidden" });
    await testId("open-updates").click();
    assert(!(await testId("auto-update").isChecked()));
    await page.evaluate(() => {
      window.updateTest.offline = true;
    });
    await testId("check-update").click();
    await updates.getByText("模拟网络不可用").waitFor();
    await page.evaluate(() => {
      window.updateTest.offline = false;
    });
    await testId("check-update").click();
    await updates.getByText(/v1\.2\.3 预发布版/).waitFor();
    await testId("install-update").click();
    const box = await updates.boundingBox();
    assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
    await page.screenshot({
      path: join(out, `updates-${width}x${height}.png`),
      animations: "disabled",
    });
    await updates.getByRole("button", { name: "取消" }).click();
    assert.deepEqual(await page.evaluate(() => window.updateTest.installs), []);
    await testId("install-update").click();
    await testId("confirm-update").click();
    await updates.getByText(/模拟文件校验失败/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.updateTest.installs), ["1.2.3"]);
    await updates.getByRole("button", { name: "关闭" }).click();
    await testId("open-updates").getByText("有新版本").waitFor();
    await checkFooter();
    await tab("connect");
    const guide = testId("guide");
    const button = (name) => page.getByRole("button", { name, exact: true });
    const restart = () => button("重新开始新手引导").click();
    await restart();
    await guide.getByText(/怎么称呼你/).waitFor();
    await page.getByLabel("你的昵称").fill("小白");
    await page.screenshot({
      path: join(out, `welcome-${width}x${height}.png`),
      animations: "disabled",
    });
    if (width === 640) await button("跳过昵称").click();
    else await button("记住啦").click();
    await guide.getByText(/工作伙伴/).waitFor();
    await tab("banter");
    assert.equal(await testId("banter-nickname").inputValue(), width === 640 ? "" : "小白");
    assert(!(await testId("banter-enabled").isChecked()));
    await tab("connect");
    const codex = width !== 640;
    const row = page.locator(".agent-row").filter({ hasText: codex ? "Codex" : "Claude Code" });
    await row.getByText("预览接线").click();
    await guide.getByText(/修改的地方/).waitFor();
    await button("取消").click();
    await guide.getByText(/工作伙伴/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.guideTest.writes), []);
    await row.getByText("预览接线").click();
    await page.evaluate(() => {
      window.guideTest.fail = true;
    });
    await button("确认写入").click();
    await page.getByText("模拟写入失败").waitFor();
    assert.equal(await guide.getAttribute("data-step"), "connect");
    await page.evaluate(() => {
      window.guideTest.fail = false;
    });
    await button("确认写入").click();
    await guide.getByText(codex ? /审阅并信任/ : /受信任的项目/).waitFor();
    assert.equal(await guide.getAttribute("data-step"), "verify");
    assert.equal(await page.evaluate(() => window.guideTest.writes.length), 1);
    await button("跳过引导").click();
    await guide.waitFor({ state: "hidden" });
    await restart();
    await guide.getByText(/接线已写好/).waitFor();
    await page.evaluate(() => window.guideTest.step("verified", window.guideTest.installed));
    await guide.getByText(/联动成功/).waitFor();
    await button("知道啦").click();
    await guide.waitFor({ state: "hidden" });
    assert(
      await page.evaluate(
        () =>
          document.querySelector(".workspace").scrollWidth ===
          document.querySelector(".workspace").clientWidth,
      ),
    );
  }
  await tab("preferences");
  assert.equal(await testId("renderer-select").count(), 0);
  assert.equal(await testId("preference-reducedMotion").count(), 0);
  await testId("preference-ghost").check();
  await testId("preference-fullscreenHide").uncheck();
  await page.getByRole("button", { name: "保存使用偏好" }).click();
  await page.getByText("设置已保存").waitFor();
  await tab("character");
  await tab("preferences");
  assert(await testId("preference-ghost").isChecked());
  assert(!(await testId("preference-fullscreenHide").isChecked()));
  await tab("banter");
  await testId("banter-enabled").check();
  const save = testId("banter-settings").getByRole("button", { name: "保存", exact: true });
  await save.click();
  assert.match(await page.getByRole("alert").textContent(), /请填写模型名/);
  await testId("banter-model").fill("mock-model");
  await save.click();
  await page.getByText("已保存", { exact: true }).waitFor();
  await tab("diagnostics");
  await page.getByRole("button", { name: "刷新事件记录" }).click();
  await testId("codex-approval-sync").waitFor();
  await tab("preferences");
  await testId("uninstall").click();
  await testId("confirm-uninstall").click();
  await page.getByText("模拟卸载失败").waitFor();
  assert(await testId("confirm-uninstall").isDisabled());
  await page.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
  await page.evaluate(() => {
    window.uninstallTest.reject = false;
  });
  await testId("uninstall").click();
  await testId("confirm-uninstall").click();
  await page.getByText("正在卸载…").waitFor();
  await page.keyboard.press("Escape");
  assert(await page.getByRole("dialog").isVisible());
  assert(await testId("confirm-uninstall").isDisabled());
  assert.deepEqual(await page.evaluate(() => window.uninstallTest.calls), [
    "prepare",
    "cancel",
    "prepare",
    "confirm",
    "prepare",
    "confirm",
  ]);
  assert.deepEqual(errors, []);
  assert.equal(checks.length, 15);
  writeFileSync(
    join(out, "results.json"),
    JSON.stringify({ synthetic: true, checks, passed: true }, null, 2),
  );
  console.log(
    "PASS: 15 settings layouts, navigation, onboarding (3 sizes, both agents), preferences, mock save/error, diagnostics, uninstall and update confirmation/cancel/failure",
  );
} catch (error) {
  if (page) await page.screenshot({ path: join(out, "failure.png") }).catch(() => {});
  writeFileSync(
    join(out, "results.json"),
    JSON.stringify({ synthetic: true, checks, errors, passed: false }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await server?.close();
}
