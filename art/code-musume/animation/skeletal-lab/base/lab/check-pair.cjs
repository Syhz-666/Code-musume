// Real file:// comparison. Exercise both source frame selection and
// time-based playback instead of accepting a manually chosen screenshot.
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const { readFileSync } = require("node:fs");
const { current, labels } = require("../versions.json");
module.exports = async (p) => {
  const stages = Object.values(JSON.parse(readFileSync("source/measurements.json")));
  await p.goto(pathToFileURL(resolve("review.html")).href);
  await p.waitForFunction(
    () => window.ready || document.querySelector("#status")?.innerText.includes("失败"),
  );
  assert(await p.evaluate(() => window.ready), "Could not load PNG comparison");
  assert.ok((await p.title()).endsWith(labels[current]));
  assert.ok((await p.locator("header small").textContent()).endsWith(labels[current]));
  assert.equal(await p.locator("#states button").count(), 8);
  const tick = async () => parseFloat(await p.locator("#timing").textContent());
  for (let i = 0; i < 8; i++) {
    await p.locator("#states button").nth(i).click();
    assert.equal(await tick(), 0);
    const total = stages[i].length;
    assert((await p.locator("#timing").textContent()).endsWith("1 / " + total + " 帧"));
    await p.keyboard.press("ArrowRight");
    assert(Math.abs((await tick()) - stages[i][1].t) < 0.001);
    await p.keyboard.press("ArrowLeft");
    assert.equal(await tick(), 0);
    const markers = p.locator("#marks button");
    for (const b of await markers.all()) {
      await b.click();
      assert(
        Math.abs((await tick()) - Number((await b.textContent()).split("　")[1].split(" ")[0])) <
          0.006,
      );
    }
  }
  await p.keyboard.press("2");
  await p.locator("#marks button").nth(1).click();
  await p.locator('[data-lens="face"]').click();
  await p.screenshot({ path: "checks/compare-face.png", fullPage: true });
  await p.locator('[data-lens="full"]').click();
  await p.locator('[data-rate=".25"]').click();
  const t = await tick();
  await p.locator("#play").click();
  await p.waitForFunction(
    (t) => parseFloat(document.querySelector("#timing").textContent) > t + 0.035,
    t,
  );
  await p.locator("#play").click();
  assert((await tick()) > t);
  for (const width of [390, 1366]) {
    await p.setViewportSize({ width, height: 860 });
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "overflow at " + width,
    );
    await p.screenshot({ path: "checks/compare-" + width + ".png", fullPage: true });
  }
  console.log(
    stages.flat().length,
    "PNG exposures. All state, marker, speed and frame controls passed.",
  );
};
