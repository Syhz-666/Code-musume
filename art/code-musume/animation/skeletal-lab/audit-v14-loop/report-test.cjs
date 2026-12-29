const path = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
module.exports = async (p) => {
  await p.goto(pathToFileURL(path.resolve("review.html")).href);
  const time = () =>
    p.$eval("video", (v) => ({
      time: v.currentTime,
      t: v.duration,
      paused: v.paused,
      rate: v.playbackRate,
      loaded: v.readyState,
      err: v.error?.message,
    }));
  const check = async (f) => {
    await p
      .waitForFunction(
        (expected) => {
          const v = document.querySelector("video");
          if (v.error) throw Error(v.error.message);
          return (
            !v.seeking &&
            v.paused &&
            v.readyState >= 2 &&
            Math.floor(v.currentTime * 15) === expected &&
            +document.getElementById("seek").value === expected
          );
        },
        f,
        { timeout: 5500 },
      )
      .catch(async (e) => {
        console.log(f, await time(), await p.$eval("#seek", (b) => b.value));
        throw e;
      });
    const result = await p.evaluate(() => {
      const v = document.querySelector("video");
      return {
        n: v.videoHeight * v.videoWidth,
        marker: document.querySelector(".jump[aria-pressed=true]")?.dataset.f,
      };
    });
    assert.equal(result.n, 1280 * 960);
    if ([36, 114, 177, 103].includes(f)) assert.equal(result.marker, "" + f);
  };
  await check(177);
  assert(Math.abs((await time()).t - 15.6) < 0.001);
  await p.screenshot({ path: "report-preview.png" });
  for (const f of [36, 114, 103, 177]) {
    await p.locator('[data-f="' + f + '"]').click();
    await check(f);
    await p.keyboard.press("ArrowRight");
    await check(f + 1);
    await p.keyboard.press("ArrowLeft");
    await check(f);
  }
  await p.locator("#back").click();
  await check(176);
  await p.locator("#forward").click();
  await check(177);
  await p.locator('[data-rate="4"]').click();
  assert.equal((await time()).rate, 4);
  await p.locator("#start").click();
  await p.waitForFunction(() => {
    const v = document.querySelector("video");
    return !v.paused && v.currentTime > 0.25 && v.currentTime < 6;
  });
  await p.locator("#play").click();
  assert.equal((await time()).paused, true);
  await p.locator('[data-rate="1"]').click();
  assert.equal((await time()).rate, 1);
  await p.locator("#seek").evaluate((b) => {
    b.value = "233";
    b.dispatchEvent(new Event("input"));
  });
  await check(233);
  await p.locator("#forward").click();
  await check(233);
  await p.setViewportSize({ width: 390, height: 780 });
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  console.log(
    "pass: 15.6 seconds, 4 markers, 1 frame forward and back, speed change, restart, range, 390px viewport",
  );
};
