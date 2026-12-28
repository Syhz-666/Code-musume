import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import {
  health,
  hook,
  manualPet,
  nativeInvoke,
  pet,
  runDir,
  selectWindow,
  setRendererConfig,
} from "../helpers.mjs";

const cc = "claude-code";
const view = () => browser.execute(() => ({ ...document.querySelector("#app").dataset }));
const shot = () => browser.takeScreenshot().then((value) => Buffer.from(value, "base64"));
const request = (state) => nativeInvoke("set_animation_preview_state", { state });
const live = { form: "default", atlas: "base.rig", animationRunning: true, visualReady: true };

async function homewear(renderer, auto = false) {
  await selectWindow("settings");
  await nativeInvoke("set_animation_preview_enabled", { enabled: false });
  await nativeInvoke("reset_sessions");
  const config = {
    ...(await nativeInvoke("get_config")),
    formLock: auto ? null : "default",
    agentForms: auto ? { [cc]: "default" } : {},
    reducedMotion: false,
    renderer,
  };
  await setRendererConfig(config);
  await pet({ ...live, renderer, visualState: "idle" });
  await browser.execute(() => {
    const rig = document.querySelector('canvas.rig-pet[data-outfit="default"]');
    if (!rig?.clientWidth || rig.hidden) throw Error("Homewear rig not visible");
    window.homewearTrace = [];
    window.addEventListener("code-musume:e2e-frame", ({ detail }) => {
      const trace = window.homewearTrace;
      trace.push(detail);
      if (trace.length > 1800) trace.shift();
    });
  });
  return config;
}

async function pose(state, phase, frame = 0) {
  await browser.waitUntil(
    async () => {
      const d = await view();
      return (
        d.atlas === "base.rig" &&
        d.visualState === state &&
        d.visualForm === "default" &&
        d.animationPhase === phase &&
        d.visualReady === "true" &&
        Number(d.frame) >= frame
      );
    },
    { interval: 40, timeoutMsg: `Missing ${state} ${phase} after frame ${frame}` },
  );
}

async function loop(state, enter, end) {
  // Observe the actual 60 Hz rig clock. A loop must wrap to the hold range,
  // never replaying the entrance or dropping the hand on the way out.
  await browser.waitUntil(
    () =>
      browser.execute(
        (id, first, stop) => {
          const frames = window.homewearTrace.filter((s) => s.segment === id && s.phase === "loop");
          return frames.some(
            (f, i) =>
              i &&
              frames[i - 1].frame >= stop - 8 &&
              f.frame >= first &&
              f.frame <= first + 7 &&
              f.frame < frames[i - 1].frame,
          );
        },
        state,
        enter,
        end,
      ),
    { timeout: 18000, timeoutMsg: `Missing ${state} loop` },
  );
}

async function frozen(renderer, state) {
  await pose(state, "still");
  const frame = await shot();
  const { data, width, height } = PNG.sync.read(frame);
  let pink = 0;
  for (let y = Math.floor(height * 0.48); y < height * 0.72; y++)
    for (let x = Math.floor(width * 0.3); x < width * 0.7; x++) {
      const i = (y * width + x) * 4;
      if (
        data[i + 3] > 60 &&
        data[i] > 180 &&
        data[i] - data[i + 1] > 25 &&
        data[i + 2] > data[i + 1]
      )
        pink++;
    }
  assert(pink > 80, `${renderer}: missing pink shirt for ${state}`);
  writeFileSync(join(runDir, `homewear-${renderer}-${state}.png`), frame);
  await browser.pause(250);
  assert.deepEqual(await shot(), frame);
  return frame;
}

export function register(initialConfig) {
  it("[animation/idle] loops homewear, follows preview and freezes at the idle poster", async () => {
    for (const renderer of ["pixi", "dom"]) {
      const config = await homewear(renderer);
      const first = await shot();
      await pose("idle", "loop", 100);
      assert.notDeepEqual(await shot(), first);
      await loop("idle", 0, 608);
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await request("idle");
      await hook(cc, "PreToolUse", { tool_use_id: `idle-${renderer}` });
      await manualPet("idle", "working");
      await pose("idle", "loop");
      await request(null);
      await pet({ ...live, state: "working", visualState: "working" });
      await nativeInvoke("set_config", { config: { ...config, reducedMotion: true } });
      await nativeInvoke("reset_sessions");
      await pet({ renderer, state: "idle", frame: 0, animationRunning: false });
      await frozen(renderer, "idle");
    }
  });
  it("[animation/thinking] holds the chin pose, exits to work, and freezes distinct thinking and sleeping poses", async () => {
    for (const renderer of ["pixi", "dom"]) {
      const config = await homewear(renderer);
      await hook(cc, "UserPromptSubmit");
      await pet({ ...live, state: "thinking", visualState: "thinking" });
      await pose("thinking", "loop", 125);
      await loop("thinking", 75, 375);
      await hook(cc, "PreToolUse", { tool_use_id: `think-${renderer}` });
      await pet({ ...live, state: "working", visualState: "working" });
      const trace = await browser.execute(() => window.homewearTrace);
      assert(trace.some((f) => f.segment === "thinking" && f.phase === "enter"));
      assert(trace.some((f) => f.segment === "thinking" && f.phase === "exit" && !f.ready));
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await request("sleeping");
      await manualPet("sleeping", "working");
      await pose("sleeping", "loop");
      await loop("sleeping", 42, 270);
      await nativeInvoke("set_config", {
        config: { ...config, manualAnimationEnabled: true, reducedMotion: true },
      });
      const asleep = await frozen(renderer, "sleeping");
      await request("thinking");
      assert.notDeepEqual(await frozen(renderer, "thinking"), asleep);
      await request(null);
      await pet({ renderer, state: "working", visualState: "working", animationPhase: "still" });
    }
  });
  it("[animation/working] uses the homewear agent override and keeps only the latest interrupted request", async () => {
    for (const renderer of ["pixi", "dom"]) {
      const config = await homewear(renderer, true);
      await hook(cc, "UserPromptSubmit");
      await pet({ ...live, agent: cc, state: "thinking", visualState: "thinking" });
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await request("working");
      await manualPet("working", "thinking");
      await pose("working", "loop", 75);
      await loop("working", 45, 265);
      await hook(cc, "PreToolUse", { tool_use_id: `working-${renderer}` });
      await manualPet("working", "working");
      const hidden = await health();
      assert.notEqual(hidden.renderReceipt?.revision, hidden.projection.revision);
      await request("thinking");
      await pose("thinking", "enter", 24);
      await request("sleeping");
      await request("working");
      await pose("working", "loop");
      const trace = await browser.execute(() => window.homewearTrace);
      const exit = trace.findLastIndex((f) => f.segment === "thinking" && f.phase === "exit");
      assert(exit >= 0 && !trace[exit].ready);
      assert(!trace.slice(exit).some((f) => f.segment === "sleeping"));
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await pet({ ...live, animationMode: "real", state: "working", visualState: "working" });
      await nativeInvoke("set_config", { config: { ...config, reducedMotion: true } });
      await frozen(renderer, "working");
    }
  });
  it("[animation/waiting] loops approval, finishes both gestures, and keeps the error pose moving", async () => {
    for (const renderer of ["pixi", "dom"]) {
      const config = await homewear(renderer);
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await request("waiting-permission");
      await manualPet("waiting-permission", "idle");
      await pose("waiting-permission", "loop");
      await loop("waiting-permission", 50, 263);
      await request("notification");
      await pose("notification", "once", 50);
      await request("thinking");
      await request("done");
      await pose("done", "once", 60);
      await request("error");
      await pose("error", "loop");
      const trace = await browser.execute(() => window.homewearTrace);
      assert(!trace.some((f) => f.segment === "thinking"));
      for (const state of ["notification", "done"]) {
        const last = trace.findLast((f) => f.segment === state);
        assert(last && last.frame >= last.frames - 7, `Truncated ${state}`);
      }
      await loop("error", 82, 293);
      await nativeInvoke("set_config", {
        config: { ...config, manualAnimationEnabled: true, reducedMotion: true },
      });
      const poses = new Set();
      for (const state of ["waiting-permission", "notification", "done", "error"]) {
        await request(state);
        poses.add((await frozen(renderer, state)).toString("base64"));
      }
      assert.equal(poses.size, 4);
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await pet({ renderer, state: "idle", animationMode: "real", visualReady: true });
    }
  });
  it("[animation/codex] plays both Codex costume changes and renders the eight Codex states", async () => {
    const view = () => browser.execute(() => ({ ...document.querySelector("#app").dataset }));
    const waitForChange = async (segment) => {
      await browser.waitUntil(
        async () => {
          const actual = await view();
          return (
            actual.segment === segment &&
            actual.atlas === "costume-change.webp" &&
            Number(actual.frame) > 0 &&
            actual.visualReady === "false"
          );
        },
        { timeoutMsg: `Did not play ${segment}` },
      );
    };
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      await setRendererConfig({
        ...initialConfig,
        renderer,
        formLock: "default",
        reducedMotion: false,
      });
      await pet({ renderer, form: "default", atlas: "base.rig" });
      const config = await nativeInvoke("get_config");
      await browser.execute(() => {
        window.costumeInterruption = [];
        const samples = window.costumeInterruption;
        window.addEventListener("code-musume:e2e-frame", (e) => {
          if (e.detail.phase === "costume" && samples.length < 300) {
            samples.push(e.detail);
          }
        });
      });
      await nativeInvoke("set_config", { config: { ...config, formLock: "codex" } });
      await waitForChange("form-to-codex");
      await nativeInvoke("set_config", { config });
      await pet({ renderer, form: "default", atlas: "base.rig" });
      const interrupted = await browser.execute(() => window.costumeInterruption);
      assert(interrupted.every((frame) => frame.segment === "form-to-codex"));
      assert(
        interrupted.some((frame, i) => i > 0 && frame.frame < interrupted[i - 1].frame),
        `${renderer}: cancelled costume change should reverse from the painted frame`,
      );
      assert.equal(interrupted.at(-1)?.frame, 0);
      await nativeInvoke("set_config", { config: { ...config, formLock: "codex" } });
      await waitForChange("form-to-codex");
      await pet({ renderer, form: "codex", visualForm: "codex", atlas: "base.rig" });
      assert.deepEqual(
        await browser.execute(() =>
          Array.from(document.querySelectorAll(".rig-pet"), (c) => c.dataset.outfit),
        ),
        ["codex"],
      );
      await browser.saveScreenshot(join(runDir, `codex-idle-${renderer}.png`));
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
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
        await nativeInvoke("set_animation_preview_state", { state });
        await browser.waitUntil(
          async () => {
            const actual = await view();
            return (
              actual.displayState === state &&
              actual.visualState === state &&
              actual.atlas === "base.rig" &&
              actual.visualReady === "true" &&
              actual.animationRunning === "true"
            );
          },
          { timeoutMsg: `Wrong Codex artwork for ${state}` },
        );
      }
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await pet({ renderer, form: "codex", visualForm: "codex", atlas: "base.rig" });
      await nativeInvoke("set_config", { config: { ...config, formLock: "default" } });
      await waitForChange("form-to-default");
      await pet({ renderer, form: "default", atlas: "base.rig" });
      await nativeInvoke("set_config", {
        config: { ...config, formLock: "codex", reducedMotion: true },
      });
      await pet({
        renderer,
        form: "codex",
        visualForm: "codex",
        atlas: "base.rig",
        animationRunning: false,
      });
    }
  });
  it("[animation/claude] plays all Claude Code costume directions and renders its eight states", async () => {
    const view = () => browser.execute(() => ({ ...document.querySelector("#app").dataset }));
    for (const renderer of ["pixi", "dom"]) {
      const config = { ...initialConfig, renderer, reducedMotion: false, formLock: "default" };
      await selectWindow("settings");
      await setRendererConfig(config);
      await pet({ renderer, form: "default", atlas: "base.rig" });
      for (const [source, target, page] of [
        ["default", "claude", "claude-homewear-change.webp"],
        ["claude", "codex", "claude-codex-change.webp"],
        ["codex", "claude", "claude-codex-change.webp"],
        ["claude", "default", "claude-homewear-change.webp"],
      ]) {
        await nativeInvoke("set_config", { config: { ...config, formLock: target } });
        await browser.waitUntil(
          async () => {
            const frame = await view();
            return (
              frame.visualForm === source &&
              frame.segment === `form-to-${target}` &&
              frame.atlas === page &&
              Number(frame.frame) > 0 &&
              frame.visualReady === "false"
            );
          },
          { timeoutMsg: `${renderer}: no dedicated costume animation for ${source} to ${target}` },
        );
        await pet({ renderer, form: target, visualForm: target, atlas: "base.rig" });
      }
      await nativeInvoke("set_config", {
        config: { ...config, formLock: "claude", reducedMotion: true },
      });
      await pet({
        renderer,
        form: "claude",
        visualForm: "claude",
        atlas: "base.rig",
        animationPhase: "still",
        animationRunning: false,
      });
      assert.deepEqual(
        await browser.execute(() =>
          Array.from(document.querySelectorAll(".rig-pet"), (c) => c.dataset.outfit),
        ),
        ["claude"],
      );
      await browser.saveScreenshot(join(runDir, `claude-idle-${renderer}.png`));
      await nativeInvoke("set_config", { config: { ...config, formLock: "claude" } });
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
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
        await nativeInvoke("set_animation_preview_state", { state });
        await browser.waitUntil(
          async () => {
            const frame = await view();
            return (
              frame.displayState === state &&
              frame.visualState === state &&
              frame.visualForm === "claude" &&
              frame.atlas === "base.rig" &&
              frame.visualReady === "true" &&
              frame.animationRunning === "true"
            );
          },
          { timeoutMsg: `${renderer}: wrong Claude Code artwork for ${state}` },
        );
      }
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
    }
  });
  it("[animation/interrupt] keeps Codex gestures held and sequences interrupted state changes", async () => {
    const clearFrames = () =>
      browser.execute(() => {
        window.codexPlaybackFrames = [];
      });
    const frames = () => browser.execute(() => window.codexPlaybackFrames ?? []);
    const waitFor = (check, message, timeout = 10000) =>
      browser.waitUntil(async () => check(await frames()), { timeout, timeoutMsg: message });
    const requestState = (state) => nativeInvoke("set_animation_preview_state", { state });
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      const config = { ...initialConfig, renderer, formLock: "codex", reducedMotion: false };
      await setRendererConfig(config);
      await pet({ renderer, form: "codex", visualForm: "codex", atlas: "base.rig" });
      await browser.execute(() => {
        window.codexPlaybackFrames = [];
        window.addEventListener("code-musume:e2e-frame", (e) =>
          window.codexPlaybackFrames.push(e.detail),
        );
      });
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      // Rig samples use a 60 Hz clock across the complete take. Only the
      // middle range wraps, at the original Codex hold boundaries.
      for (const [state, start, end] of [
        ["thinking", 115, 340],
        ["waiting-permission", 95, 270],
      ]) {
        await clearFrames();
        await requestState(state);
        await waitFor(
          (trace) => {
            const held = trace.filter((frame) => frame.segment === state && frame.phase === "loop");
            return held.filter((frame, i) => i && frame.frame < held[i - 1].frame).length >= 3;
          },
          `${renderer}: ${state} did not loop three times`,
          17000,
        );
        const held = (await frames()).filter((f) => f.segment === state && f.phase === "loop");
        assert(held.every((f) => f.fps === 60 && f.frame >= start && f.frame < end));
      }
      await clearFrames();
      await requestState("working");
      await waitFor(
        (trace) => trace.some((f) => f.segment === "working" && f.phase === "enter"),
        "Working did not start",
      );
      const waitingExit = (await frames()).filter(
        (f) => f.segment === "waiting-permission" && f.phase === "exit",
      );
      assert(waitingExit.length > 0 && waitingExit.every((f) => !f.ready));
      assert(waitingExit.at(-1).frame > waitingExit[0].frame);

      await requestState("idle");
      await waitFor((trace) => trace.at(-1)?.segment === "idle", "Did not return to idle");
      await clearFrames();
      await requestState("thinking");
      await waitFor((trace) => {
        const last = trace.at(-1);
        return last?.segment === "thinking" && last.phase === "enter" && last.frame >= 35;
      }, "Thinking did not begin to raise her hand");
      await requestState("working");
      await waitFor(
        (trace) => trace.some((f) => f.segment === "working" && f.phase === "enter"),
        "Interrupted thinking did not hand off",
      );
      const interrupted = await frames();
      const firstExit = interrupted.findIndex((frame) => frame.phase === "exit");
      assert(firstExit > 0);
      assert.equal(interrupted[firstExit].segment, "thinking");
      assert.equal(interrupted[firstExit - 1].phase, "enter");
      assert(!interrupted[firstExit].ready);
      assert(!interrupted.some((f) => f.segment === "thinking" && f.phase === "loop"));

      await clearFrames();
      await requestState("notification");
      await waitFor(
        (trace) => trace.at(-1)?.segment === "notification" && trace.at(-1).frame >= 8,
        "Wave did not start",
      );
      await requestState("thinking");
      await requestState("sleeping");
      await waitFor(
        (trace) => trace.some((f) => f.segment === "sleeping" && f.phase === "enter"),
        "Latest state was not used after the wave",
      );
      const wave = await frames();
      assert(!wave.some((f) => f.segment === "thinking"));
      const assertComplete = (trace, state, next, seconds) => {
        const first = trace.find((f) => f.segment === state);
        const after = trace.find((f) => f.segment === next);
        // A draw can cross the end of a take without sampling its last tick.
        const elapsed = (after.atMs - first.atMs) / 1000 + (first.frame + 1) / first.fps;
        assert(elapsed >= seconds, `${state} cut short before ${next}`);
      };
      assertComplete(wave, "notification", "sleeping", 96 / 25);

      await clearFrames();
      await requestState("done");
      await waitFor(
        (trace) => trace.at(-1)?.segment === "done" && trace.at(-1).frame >= 15,
        "Completion did not reach the smile",
      );
      const previewConfig = await nativeInvoke("get_config");
      await nativeInvoke("set_config", { config: { ...previewConfig, formLock: "default" } });
      await waitFor(
        (trace) => trace.some((frame) => frame.segment === "form-to-default"),
        "Costume change did not start",
      );
      assertComplete(await frames(), "done", "form-to-default", 91 / 32);
      await requestState("working");
      await waitFor(
        (trace) => trace.some((frame) => frame.segment === "working" && frame.phase === "enter"),
        "Costume did not hand off to the latest state",
      );
      assert.equal(
        (await frames()).findLast((frame) => frame.segment === "form-to-default")?.frame,
        75,
      );
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await pet({ renderer, form: "default", state: "idle", atlas: "base.rig" });
    }
  });
}
