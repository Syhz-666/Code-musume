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
      checks.push(name);
    }
  }
  await tab("preferences");
  await testId("renderer-select").selectOption("dom");
  await testId("preference-reducedMotion").check();
  await page.getByRole("button", { name: "保存使用偏好" }).click();
  await page.getByText("设置已保存").waitFor();
  await tab("character");
  await tab("preferences");
  assert.equal(await testId("renderer-select").inputValue(), "dom");
  assert(await testId("preference-reducedMotion").isChecked());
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
  assert.deepEqual(errors, []);
  assert.equal(checks.length, 15);
  writeFileSync(
    join(out, "results.json"),
    JSON.stringify({ synthetic: true, checks, passed: true }, null, 2),
  );
  console.log("PASS: 15 settings layouts, navigation, preferences, mock save/error, diagnostics");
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
