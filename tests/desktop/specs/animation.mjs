import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { assertEntryTiming, observePreviewEntry } from "../animation-observation.mjs";
import { health, hook, manualPet, nativeInvoke, pet, runDir, selectWindow } from "../helpers.mjs";

const cc = "claude-code";
export function register(initialConfig) {
  it("[animation/idle] plays the approved idle atlas across rows and loops, including manual preview and reduced motion", async () => {
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      await nativeInvoke("reset_sessions");
      const config = { ...(await nativeInvoke("get_config")), formLock: "default" };
      await nativeInvoke("set_config", { config: { ...config, renderer, reducedMotion: false } });
      await pet({ renderer, state: "idle", frameCount: 243, animationRunning: true });
      const initial = Number(
        await browser.execute(() => document.querySelector("#app").dataset.frame),
      );
      await browser.waitUntil(async () => {
        const data = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return Number(data.frame) > initial + 16 && Number(data.spriteRow) >= 1;
      });
      const first = Buffer.from(await browser.takeScreenshot(), "base64");
      writeFileSync(join(runDir, `animated-${renderer}-first.png`), first);
      await browser.waitUntil(
        async () =>
          Number(await browser.execute(() => document.querySelector("#app").dataset.frame)) >= 230,
        { timeout: 15000 },
      );
      const end = Number(await browser.execute(() => document.querySelector("#app").dataset.frame));
      await browser.waitUntil(
        async () =>
          Number(await browser.execute(() => document.querySelector("#app").dataset.frame)) < end,
        { timeout: 10000 },
      );
      const second = Buffer.from(await browser.takeScreenshot(), "base64");
      writeFileSync(join(runDir, `animated-${renderer}-wrapped.png`), second);
      assert.notDeepEqual(first, second, "Native sprite pixels should change during playback");
      await selectWindow("settings");
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await nativeInvoke("set_animation_preview_state", { state: "idle" });
      await hook(cc, "PreToolUse", { tool_use_id: `animated-${renderer}` });
      await manualPet("idle", "working");
      assert.equal(
        await browser.execute(() => document.querySelector("#app").dataset.frameCount),
        "243",
      );
      await browser.waitUntil(
        async () =>
          Number(await browser.execute(() => document.querySelector("#app").dataset.frame)) >= 16,
      );
      await nativeInvoke("set_animation_preview_state", { state: null });
      await pet({ state: "working", frameCount: 88, animationRunning: true });
      await selectWindow("settings");
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await nativeInvoke("reset_sessions");
      await nativeInvoke("set_config", { config: { ...config, renderer, reducedMotion: true } });
      await pet({ state: "idle", frame: 0, animationRunning: false });
      const frozen = Buffer.from(await browser.takeScreenshot(), "base64");
      await browser.pause(500);
      assert.equal(await browser.execute(() => document.querySelector("#app").dataset.frame), "0");
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), frozen);
    }
  });
  it("[animation/thinking] plays thinking entry/loop/exit smoothly and interrupts it without acknowledging a hidden real state", async () => {
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      await nativeInvoke("reset_sessions");
      const config = { ...(await nativeInvoke("get_config")), formLock: "default" };
      await nativeInvoke("set_config", { config: { ...config, renderer, reducedMotion: false } });
      await pet({ state: "idle", renderer, visualReady: true });
      await hook(cc, "UserPromptSubmit");
      await pet({ state: "thinking", segment: "thinking-enter", visualReady: true });
      writeFileSync(
        join(runDir, `thinking-${renderer}-entry.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await pet({
        state: "thinking",
        segment: "thinking",
        frameCount: 120,
        atlas: "thinking.png",
        visualReady: true,
      });
      writeFileSync(
        join(runDir, `thinking-${renderer}-held.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await browser.waitUntil(
        async () =>
          Number(await browser.execute(() => document.querySelector("#app").dataset.frame)) >= 110,
        { timeout: 10000 },
      );
      await browser.waitUntil(
        async () =>
          Number(await browser.execute(() => document.querySelector("#app").dataset.frame)) < 15,
        { timeout: 3000, interval: 30 },
      );
      assert.equal(
        await browser.execute(() => document.querySelector("#app").dataset.segment),
        "thinking",
      );
      writeFileSync(
        join(runDir, `thinking-${renderer}-loop.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );

      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await nativeInvoke("set_animation_preview_state", { state: "thinking" });
      await hook(cc, "PreToolUse", { tool_use_id: `thinking-${renderer}` });
      await manualPet("thinking", "working");
      assert.equal(
        await browser.execute(() => document.querySelector("#app").dataset.segment),
        "thinking",
      );
      const hidden = await health();
      assert.notEqual(hidden.renderReceipt?.revision, hidden.projection.revision);
      await nativeInvoke("set_animation_preview_state", { state: null });
      await browser.waitUntil(
        async () =>
          (await browser.execute(() => document.querySelector("#app").dataset.animationPhase)) ===
          "exit",
        { timeout: 1500, interval: 20 },
      );
      const exit = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
      assert.equal(exit.visualState, "thinking");
      assert.equal(exit.displayState, "working");
      assert.notEqual(
        exit.renderedRevision,
        exit.revision,
        "Do not acknowledge working while the old lowering gesture is still on screen",
      );
      writeFileSync(
        join(runDir, `thinking-${renderer}-exit.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await pet({ state: "working", segment: "working", visualReady: true });

      await nativeInvoke("set_animation_preview_state", { state: "thinking" });
      await browser.waitUntil(
        async () =>
          (await browser.execute(() => document.querySelector("#app").dataset.segment)) ===
          "thinking",
        { timeout: 5000 },
      );
      await nativeInvoke("set_animation_preview_state", { state: "idle" });
      await browser.waitUntil(async () => {
        const value = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return (
          value.displayState === "idle" && value.segment === "idle" && value.visualReady === "true"
        );
      });
      writeFileSync(
        join(runDir, `thinking-${renderer}-returned.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await nativeInvoke("set_animation_preview_state", { state: "thinking" });
      await browser.waitUntil(
        async () => {
          const value = await browser.execute(() => ({
            ...document.querySelector("#app").dataset,
          }));
          return value.segment === "thinking-enter" && Number(value.frame) >= 10;
        },
        { interval: 20 },
      );
      for (const state of ["working", "sleeping", "idle"])
        await nativeInvoke("set_animation_preview_state", { state });
      await browser.waitUntil(async () => {
        const value = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return (
          value.displayState === "idle" && value.segment === "idle" && value.visualReady === "true"
        );
      });
      assertEntryTiming(await observePreviewEntry("sleeping", "sleeping-enter"));
      await browser.waitUntil(async () => {
        const value = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return (
          value.segment === "sleeping" && value.frameFps === "24" && value.visualReady === "true"
        );
      });
      const sleepingFrames = await browser.execute(
        () =>
          new Promise((resolve) => {
            const frames = new Set();
            const onFrame = ({ detail }) => {
              if (detail.segment === "sleeping") frames.add(detail.frame);
            };
            window.addEventListener("code-musume:e2e-frame", onFrame);
            setTimeout(() => {
              window.removeEventListener("code-musume:e2e-frame", onFrame);
              resolve(frames.size);
            }, 650);
          }),
      );
      assert(sleepingFrames >= 8, "The sleeping loop must advance regularly, not render at 1 FPS");
      const sleepFrame = () =>
        browser.execute(() => Number(document.querySelector("#app").dataset.frame));
      await browser.waitUntil(async () => (await sleepFrame()) >= 78, { timeout: 5500 });
      await browser.waitUntil(async () => (await sleepFrame()) < 12, { timeout: 1500 });
      const wake = await observePreviewEntry("thinking", "thinking-enter", {
        exitSegment: "sleeping-exit",
      });
      // Deliberately read late: the recorded beginning must survive slow driver replies.
      await browser.pause(450);
      const lateView = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
      writeFileSync(
        join(runDir, `thinking-${renderer}-wake.json`),
        JSON.stringify({ renderer, ...wake, lateView }, null, 2),
      );
      console.log(
        `[animation-entry] ${JSON.stringify({ renderer, firstFrame: wake.samples[0]?.frame, firstReadyFrame: wake.firstReady?.frame, lateFrame: lateView.frame })}`,
      );
      assertEntryTiming(wake);
      writeFileSync(
        join(runDir, `thinking-${renderer}-wake.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await nativeInvoke("set_config", {
        config: { ...config, renderer, reducedMotion: true, manualAnimationEnabled: true },
      });
      await manualPet("thinking", "working");
      await browser.waitUntil(async () => {
        const value = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return value.segment === "thinking" && value.frame === "0" && value.blending === "false";
      });
      const frozen = Buffer.from(await browser.takeScreenshot(), "base64");
      writeFileSync(join(runDir, `thinking-${renderer}-reduced.png`), frozen);
      const image = PNG.sync.read(frozen);
      let characterPixels = 0;
      for (let y = 70; y < 190; y++)
        for (let x = 40; x < 120; x++) {
          const offset = (y * image.width + x) * 4;
          const [r, g, b, a] = image.data.subarray(offset, offset + 4);
          if (a > 32 && Math.max(r, g, b) - Math.min(r, g, b) > 20) characterPixels++;
        }
      assert(
        characterPixels > 150,
        "Reduced motion must show the thinking pose, not a blank frozen frame",
      );
      await browser.pause(500);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), frozen);
      await nativeInvoke("set_animation_preview_state", { state: "sleeping" });
      await manualPet("sleeping", "working");
      await browser.waitUntil(async () => {
        const value = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return value.segment === "sleeping" && value.frame === "0" && value.visualReady === "true";
      });
      const sleepPoster = Buffer.from(await browser.takeScreenshot(), "base64");
      assert.notDeepEqual(sleepPoster, frozen);
      await browser.pause(500);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), sleepPoster);
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await nativeInvoke("reset_sessions");
      await nativeInvoke("set_config", { config: { ...config, renderer, reducedMotion: true } });
      await pet({ state: "idle", visualReady: true });
    }
  });
  it("[animation/working] loops working and crosses thinking in both directions with a reversible interrupted entry", async () => {
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      await nativeInvoke("reset_sessions");
      const config = { ...(await nativeInvoke("get_config")), formLock: "default" };
      await nativeInvoke("set_config", { config: { ...config, renderer, reducedMotion: false } });
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await hook(cc, "UserPromptSubmit");
      await pet({ state: "thinking", segment: "thinking", renderer });
      await nativeInvoke("set_animation_preview_state", { state: "working" });
      await browser.waitUntil(
        async () => {
          const d = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
          return d.segment === "working-enter" && d.visualReady === "true";
        },
        { interval: 20 },
      );
      writeFileSync(
        join(runDir, `working-${renderer}-entry.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await manualPet("working", "thinking");
      await browser.waitUntil(async () => {
        const d = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return (
          d.segment === "working" &&
          d.frameCount === "88" &&
          d.atlas === "working.png" &&
          d.blending === "false"
        );
      });
      writeFileSync(
        join(runDir, `working-${renderer}-held.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await browser.waitUntil(
        async () =>
          Number(await browser.execute(() => document.querySelector("#app").dataset.frame)) >= 80,
        { timeout: 6000 },
      );
      await browser.waitUntil(
        async () =>
          Number(await browser.execute(() => document.querySelector("#app").dataset.frame)) < 10,
        { timeout: 2000, interval: 20 },
      );
      assert.equal(
        await browser.execute(() => document.querySelector("#app").dataset.segment),
        "working",
      );
      writeFileSync(
        join(runDir, `working-${renderer}-loop.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await hook(cc, "PreToolUse", { tool_use_id: `working-preview-${renderer}` });
      await manualPet("working", "working");
      const hidden = await health();
      assert.notEqual(hidden.renderReceipt?.revision, hidden.projection.revision);
      await nativeInvoke("set_animation_preview_state", { state: "thinking" });
      await browser.waitUntil(
        async () =>
          (await browser.execute(() => document.querySelector("#app").dataset.segment)) ===
          "working-exit",
        { interval: 20 },
      );
      writeFileSync(
        join(runDir, `working-${renderer}-exit.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );
      await browser.waitUntil(
        async () =>
          (await browser.execute(() => document.querySelector("#app").dataset.segment)) ===
          "thinking",
      );
      await nativeInvoke("set_animation_preview_state", { state: "working" });
      await browser.waitUntil(
        async () => {
          const d = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
          return d.segment === "working-enter" && Number(d.frame) >= 8;
        },
        { interval: 20 },
      );
      for (const state of ["sleeping", "thinking", "idle"])
        await nativeInvoke("set_animation_preview_state", { state });
      await browser.waitUntil(async () => {
        const d = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return d.segment === "idle" && d.visualReady === "true";
      });
      await nativeInvoke("set_config", {
        config: { ...config, renderer, reducedMotion: true, manualAnimationEnabled: true },
      });
      await nativeInvoke("set_animation_preview_state", { state: "working" });
      await browser.waitUntil(async () => {
        const d = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
        return d.segment === "working" && d.frame === "0" && d.blending === "false";
      });
      const frozen = Buffer.from(await browser.takeScreenshot(), "base64");
      writeFileSync(join(runDir, `working-${renderer}-reduced.png`), frozen);
      const image = PNG.sync.read(frozen);
      let pixels = 0;
      for (let i = 0; i < image.data.length; i += 4) {
        const [r, g, b, a] = image.data.subarray(i, i + 4);
        if (a > 32 && Math.max(r, g, b) - Math.min(r, g, b) > 20) pixels++;
      }
      assert(pixels > 150, "Working reduced-motion poster must be visible");
      await browser.pause(400);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), frozen);
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await nativeInvoke("reset_sessions");
      await nativeInvoke("set_config", { config: { ...config, renderer, reducedMotion: true } });
      await pet({ state: "idle", visualReady: true });
    }
  });
  it("[animation/waiting] loops waiting, plays brief gestures once and holds the error pose in either renderer", async () => {
    const view = () => browser.execute(() => ({ ...document.querySelector("#app").dataset }));
    for (const renderer of ["pixi", "dom"]) {
      await selectWindow("settings");
      const config = { ...initialConfig, renderer, reducedMotion: false };
      await nativeInvoke("set_config", { config });
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      await nativeInvoke("set_animation_preview_state", { state: null });
      await pet({ renderer, state: "idle", animationMode: "real", visualReady: true });
      await browser.execute(() => {
        const host = document.querySelector("#app");
        delete host.dataset.waitingWrapped;
        let previous = -1;
        const onFrame = ({ detail }) => {
          if (detail.segment !== "waiting-permission") return;
          if (detail.frame < previous) {
            host.dataset.waitingWrapped = "true";
            window.removeEventListener("code-musume:e2e-frame", onFrame);
          }
          previous = detail.frame;
        };
        window.addEventListener("code-musume:e2e-frame", onFrame);
      });
      assertEntryTiming(
        await observePreviewEntry("waiting-permission", "waiting-permission-enter"),
      );
      await browser.waitUntil(
        async () => {
          const data = await view();
          return data.waitingWrapped === "true" && data.atlas === "attention.png";
        },
        { timeout: 6500 },
      );
      writeFileSync(
        join(runDir, `attention-${renderer}-waiting-loop.png`),
        Buffer.from(await browser.takeScreenshot(), "base64"),
      );

      const notification = await observePreviewEntry("notification", "notification-enter", {
        exitSegment: "waiting-permission-exit",
      });
      writeFileSync(
        join(runDir, `attention-${renderer}-notification-entry.json`),
        JSON.stringify({ renderer, ...notification }, null, 2),
      );
      assertEntryTiming(notification);
      await browser.waitUntil(async () => {
        const data = await view();
        return (
          data.segment === "notification" &&
          data.atlas === "attention.png" &&
          data.frame === "42" &&
          data.frameFps === "24" &&
          data.visualReady === "true"
        );
      });
      const rest = Buffer.from(await browser.takeScreenshot(), "base64");
      writeFileSync(join(runDir, `attention-${renderer}-notification-rest.png`), rest);
      await browser.pause(500);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), rest);

      assertEntryTiming(await observePreviewEntry("done", "done-enter"));
      await browser.waitUntil(async () => {
        const data = await view();
        return (
          data.segment === "done" &&
          data.atlas === "thinking.png" &&
          data.frame === "35" &&
          data.frameFps === "24" &&
          data.visualReady === "true"
        );
      });
      for (const moment of ["rest", "held"]) {
        if (moment === "held") await browser.pause(350);
        const done = Buffer.from(await browser.takeScreenshot(), "base64");
        const file = `attention-${renderer}-done-${moment}.png`;
        writeFileSync(join(runDir, file), done);
        assert(done.equals(rest), `${file} differs from the notification resting pose`);
      }

      assertEntryTiming(await observePreviewEntry("error", "error-enter"));
      await browser.waitUntil(async () => {
        const data = await view();
        return (
          data.segment === "error" &&
          data.atlas === "error.png" &&
          data.frame === "0" &&
          data.visualReady === "true"
        );
      });
      const concerned = Buffer.from(await browser.takeScreenshot(), "base64");
      assert.notDeepEqual(concerned, rest);
      await browser.pause(400);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), concerned);
      assertEntryTiming(
        await observePreviewEntry("notification", "notification-enter", {
          exitSegment: "error-exit",
        }),
      );

      await selectWindow("settings");
      await nativeInvoke("set_config", {
        config: { ...config, reducedMotion: true, manualAnimationEnabled: true },
      });
      await nativeInvoke("set_animation_preview_state", { state: "waiting-permission" });
      await selectWindow("pet");
      await browser.waitUntil(async () => {
        const data = await view();
        return (
          data.segment === "waiting-permission" &&
          data.atlas === "attention.png" &&
          data.frame === "0" &&
          data.animationRunning === "false" &&
          data.visualReady === "true"
        );
      });
      const raised = Buffer.from(await browser.takeScreenshot(), "base64");
      assert.notDeepEqual(raised, rest, "Reduced motion should show the waiting pose");
      writeFileSync(join(runDir, `attention-${renderer}-waiting-poster.png`), raised);

      await nativeInvoke("set_animation_preview_state", { state: "notification" });
      await browser.waitUntil(async () => {
        const data = await view();
        return (
          data.segment === "notification" &&
          data.frame === "0" &&
          data.animationRunning === "false" &&
          data.visualReady === "true"
        );
      });
      const poster = Buffer.from(await browser.takeScreenshot(), "base64");
      assert.notDeepEqual(poster, rest, "Reduced motion should show the raised reminder pose");
      await browser.pause(300);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), poster);

      await nativeInvoke("set_animation_preview_state", { state: "done" });
      await browser.waitUntil(async () => {
        const data = await view();
        return (
          data.segment === "done" &&
          data.frame === "0" &&
          data.animationRunning === "false" &&
          data.visualReady === "true"
        );
      });
      const nod = Buffer.from(await browser.takeScreenshot(), "base64");
      assert.notDeepEqual(nod, rest, "Reduced motion should show the nod pose");
      await browser.pause(300);
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), nod);

      await nativeInvoke("set_animation_preview_state", { state: "error" });
      await browser.waitUntil(async () => {
        const data = await view();
        return (
          data.segment === "error" &&
          data.frame === "0" &&
          data.animationRunning === "false" &&
          data.visualReady === "true"
        );
      });
      assert.deepEqual(Buffer.from(await browser.takeScreenshot(), "base64"), concerned);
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
      await nativeInvoke("set_config", {
        config: { ...initialConfig, renderer, formLock: "default", reducedMotion: false },
      });
      await pet({ renderer, form: "default", atlas: "spritesheet.png" });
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
      await pet({ renderer, form: "default", atlas: "spritesheet.png" });
      const interrupted = await browser.execute(() => window.costumeInterruption);
      assert(interrupted.every((frame) => frame.segment === "form-to-codex"));
      assert(
        interrupted.some((frame, i) => i > 0 && frame.frame < interrupted[i - 1].frame),
        `${renderer}: cancelled costume change should reverse from the painted frame`,
      );
      assert.equal(interrupted.at(-1)?.frame, 0);
      await nativeInvoke("set_config", { config: { ...config, formLock: "codex" } });
      await waitForChange("form-to-codex");
      await pet({ renderer, form: "codex", atlas: "codex-idle.png" });
      await browser.saveScreenshot(join(runDir, `codex-idle-${renderer}.png`));
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      for (const [state, atlas] of Object.entries({
        idle: "codex-idle.png",
        thinking: "codex-thinking.webp",
        working: "codex-work.webp",
        "waiting-permission": "codex-work.webp",
        notification: "codex-reactions.webp",
        done: "codex-reactions.webp",
        error: "codex-rest.webp",
        sleeping: "codex-rest.webp",
      })) {
        await nativeInvoke("set_animation_preview_state", { state });
        await browser.waitUntil(
          async () => {
            const actual = await view();
            return (
              actual.displayState === state &&
              actual.visualState === state &&
              actual.atlas === atlas
            );
          },
          { timeoutMsg: `Wrong Codex artwork for ${state}` },
        );
      }
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await pet({ renderer, form: "codex", atlas: "codex-idle.png" });
      await nativeInvoke("set_config", { config: { ...config, formLock: "default" } });
      await waitForChange("form-to-default");
      await pet({ renderer, form: "default", atlas: "spritesheet.png" });
      await nativeInvoke("set_config", {
        config: { ...config, formLock: "codex", reducedMotion: true },
      });
      await pet({ renderer, form: "codex", atlas: "codex-idle.png", animationRunning: false });
    }
  });
  it("[animation/claude] plays all Claude Code costume directions and renders its eight states", async () => {
    const view = () => browser.execute(() => ({ ...document.querySelector("#app").dataset }));
    for (const renderer of ["pixi", "dom"]) {
      const config = { ...initialConfig, renderer, reducedMotion: false, formLock: "default" };
      await selectWindow("settings");
      await nativeInvoke("set_config", { config });
      await pet({ renderer, form: "default", atlas: "spritesheet.png" });
      for (const [source, target, page, idle] of [
        ["default", "claude", "claude-homewear-change.webp", "claude-idle.webp"],
        ["claude", "codex", "claude-codex-change.webp", "codex-idle.png"],
        ["codex", "claude", "claude-codex-change.webp", "claude-idle.webp"],
        ["claude", "default", "claude-homewear-change.webp", "spritesheet.png"],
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
        await pet({ renderer, form: target, atlas: idle });
      }
      await nativeInvoke("set_config", {
        config: { ...config, formLock: "claude", reducedMotion: true },
      });
      await pet({ renderer, form: "claude", atlas: "claude-idle.webp", animationRunning: false });
      await nativeInvoke("set_config", { config: { ...config, formLock: "claude" } });
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      for (const [state, page] of Object.entries({
        idle: "idle",
        thinking: "thinking",
        working: "work",
        "waiting-permission": "work",
        error: "rest",
        sleeping: "sleeping",
        notification: "reactions",
        done: "reactions",
      })) {
        await nativeInvoke("set_animation_preview_state", { state });
        await browser.waitUntil(
          async () => {
            const frame = await view();
            return (
              frame.displayState === state &&
              frame.visualState === state &&
              frame.atlas === `claude-${page}.webp`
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
      await nativeInvoke("set_config", { config });
      await pet({ renderer, form: "codex", atlas: "codex-idle.png" });
      await browser.execute(() => {
        window.codexPlaybackFrames = [];
        window.addEventListener("code-musume:e2e-frame", (e) =>
          window.codexPlaybackFrames.push(e.detail),
        );
      });
      await nativeInvoke("set_animation_preview_enabled", { enabled: true });
      for (const [state, frameCount] of [
        ["thinking", 90],
        ["waiting-permission", 70],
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
        const held = (await frames()).filter((frame) => frame.segment === state);
        assert(held.every((frame) => frame.frames === frameCount && frame.phase === "loop"));
      }
      await clearFrames();
      await requestState("working");
      await waitFor(
        (trace) => trace.some((frame) => frame.segment === "working-enter"),
        "Working did not start",
      );
      const waitingExit = (await frames()).filter(
        (frame) => frame.segment === "waiting-permission-exit",
      );
      assert(waitingExit.length > 0 && waitingExit.at(-1).frame === waitingExit.at(-1).frames - 1);

      await requestState("idle");
      await waitFor((trace) => trace.at(-1)?.segment === "idle", "Did not return to idle");
      await clearFrames();
      await requestState("thinking");
      await waitFor((trace) => {
        const last = trace.at(-1);
        return last?.segment === "thinking-enter" && last.frame >= 8;
      }, "Thinking did not begin to raise her hand");
      await requestState("working");
      await waitFor(
        (trace) => trace.some((frame) => frame.segment === "working-enter"),
        "Interrupted thinking did not hand off",
      );
      const interrupted = await frames();
      const firstExit = interrupted.findIndex((frame) => frame.phase === "exit");
      assert(firstExit > 0);
      assert.equal(interrupted[firstExit].segment, "thinking-enter");
      assert.equal(interrupted[firstExit].frame, interrupted[firstExit - 1].frame);

      await clearFrames();
      await requestState("notification");
      await waitFor(
        (trace) => trace.at(-1)?.segment === "notification" && trace.at(-1).frame >= 8,
        "Wave did not start",
      );
      await requestState("thinking");
      await requestState("sleeping");
      await waitFor(
        (trace) => trace.some((frame) => frame.segment === "sleeping-enter"),
        "Latest state was not used after the wave",
      );
      const wave = await frames();
      assert(!wave.some((frame) => frame.segment === "thinking-enter"));
      const lastWave = wave.findLast((frame) => frame.segment === "notification");
      assert.equal(lastWave?.frame, 95);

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
      assert.equal((await frames()).findLast((frame) => frame.segment === "done")?.frame, 90);
      await requestState("working");
      await waitFor(
        (trace) => trace.some((frame) => frame.segment === "working-enter"),
        "Costume did not hand off to the latest state",
      );
      assert.equal(
        (await frames()).findLast((frame) => frame.segment === "form-to-default")?.frame,
        75,
      );
      await nativeInvoke("set_animation_preview_enabled", { enabled: false });
      await pet({ renderer, form: "default", state: "idle", atlas: "spritesheet.png" });
    }
  });
}
