import assert from "node:assert/strict";
import { desktopCase as it } from "../attempt.mjs";
import { choose, hook, manualPet, nativeInvoke, pet, selectWindow, tab } from "../helpers.mjs";

const cc = "claude-code";
const cx = "codex";
export function register() {
  it("[window/subscription] keeps the current window subscribed when requests from the old page arrive late", async () => {
    await pet({ state: "idle" });
    const old = await browser.execute(async () => {
      const { Channel, invoke } = window.__TAURI__.core;
      const streams = [];
      for (const name of ["projection", "banter"]) {
        let receiveTicket;
        const offered = new Promise((resolve) => {
          receiveTicket = resolve;
        });
        const channel = new Channel((update) => {
          if ("ticket" in update) receiveTicket(update.ticket);
        });
        const subscriptionId = crypto.randomUUID();
        await invoke(`subscribe_${name}`, { subscriptionId, onUpdate: channel });
        const ticket = await offered;
        await invoke(`confirm_${name}`, { subscriptionId, ticket });
        streams.push({
          name,
          ticket,
          replay: { subscriptionId, onUpdate: channel.toJSON() },
          firstOffer: { subscriptionId: crypto.randomUUID(), onUpdate: new Channel().toJSON() },
        });
      }
      return streams;
    });
    await browser.refresh();
    await pet({ state: "idle" });
    let confirmed;
    await browser.waitUntil(async () => {
      const { pipeline } = await nativeInvoke("get_pipeline_diagnostics");
      confirmed = old.map(({ name, ticket }) =>
        pipeline.entries.findLast(
          (e) =>
            e.stage === `${name}-subscription` &&
            e.outcome === "confirmed" &&
            e.displayWindow === "pet" &&
            e.subscriptionTicket > ticket,
        ),
      );
      return confirmed.every(Boolean);
    });
    for (const { name, replay, firstOffer, ticket } of old) {
      // Even a first request issued by the discarded page may arrive after its replacement.
      await nativeInvoke(`subscribe_${name}`, firstOffer);
      await nativeInvoke(`subscribe_${name}`, replay);
      await assert.rejects(() =>
        nativeInvoke(`confirm_${name}`, { subscriptionId: replay.subscriptionId, ticket }),
      );
      await nativeInvoke(`unsubscribe_${name}`, { subscriptionId: replay.subscriptionId });
    }
    const session = "late-subscription";
    const turn = "stay-current";
    await hook(cx, "UserPromptSubmit", {}, session, turn);
    await pet({ state: "thinking", agent: cx });
    await hook(cx, "PreToolUse", { tool_use_id: "read" }, session, turn);
    await pet({ state: "working", agent: cx });
    const { pipeline, projection } = await nativeInvoke("get_pipeline_diagnostics");
    const delivery = pipeline.entries.findLast(
      (e) => e.stage === "projection-delivery" && e.displayWindow === "pet",
    );
    assert.equal(delivery.outcome, "queued");
    assert.equal(delivery.subscriptionTicket, confirmed[0].subscriptionTicket);
    assert.equal(delivery.revision, projection.revision);
    await browser.waitUntil(
      async () =>
        (await nativeInvoke("get_pipeline_diagnostics")).renderReceipt?.revision ===
        projection.revision,
    );
    assert(
      pipeline.entries.some(
        (e) => e.stage === "banter-subscription" && e.outcome === "confirmation-rejected",
      ),
    );
  });
  it("[window/recreate] recovers the latest snapshot after hiding, refreshing and recreating the pet window", async () => {
    await tab("使用偏好");
    assert.equal((await browser.$$('[data-testid="renderer-select"]')).length, 0);
    assert.equal((await browser.$$('[data-testid="preference-reducedMotion"]')).length, 0);
    const hidden = await browser.$('[data-testid="preference-userHidden"]');
    await hidden.click();
    await (await browser.$("button=保存使用偏好")).click();
    await hook(cc, "PermissionRequest", { tool_use_id: "hidden" });
    await hidden.click();
    await (await browser.$("button=保存使用偏好")).click();
    await pet({ state: "waiting-permission", pending: 1 });
    await browser.refresh();
    await pet({ state: "waiting-permission", pending: 1 });
    await tab("角色与形态");
    await nativeInvoke("set_animation_preview_enabled", { enabled: true });
    await (await browser.$('[data-testid="animation-preview-state"]')).waitForDisplayed();
    await choose('[data-testid="animation-preview-state"]', "sleeping");
    await manualPet("sleeping", "waiting-permission");
    await selectWindow("settings");
    await nativeInvoke("e2e_recreate_pet");
    // WDIO 1.5.0 retains its async message handler by label across destruction.
    // The standard synchronous WebDriver channel reads the newly created WebView directly.
    await manualPet("sleeping", "waiting-permission", { prepare: false });
    await tab("诊断");
    await (await browser.$("button=刷新事件记录")).click();
    await browser.waitUntil(async () =>
      (await (await browser.$("body")).getText()).includes("PermissionRequest"),
    );

    // Simulate Tauri resending a subscribe command after its first IPC response is lost.
    const initialRevision = await browser.execute(async () => {
      const { Channel, invoke } = window.__TAURI__.core;
      let receiveTicket;
      const offered = new Promise((resolve) => {
        receiveTicket = resolve;
      });
      const args = {
        subscriptionId: crypto.randomUUID(),
        onUpdate: new Channel((update) => {
          if ("ticket" in update) receiveTicket(update.ticket);
          else window.projectionReplayProbe.latest = update.snapshot;
        }),
      };
      window.projectionReplayProbe = { args, latest: null };
      await invoke("subscribe_projection", args);
      const ticket = await offered;
      window.projectionReplayProbe.ticket = ticket;
      return (await invoke("confirm_projection", { subscriptionId: args.subscriptionId, ticket }))
        .revision;
    });
    await hook(cc, "Stop");
    await browser.waitUntil(async () =>
      browser.execute((revision) => {
        const latest = window.projectionReplayProbe.latest;
        return latest?.state === "done" && latest.revision > revision;
      }, initialRevision),
    );
    const replayRevision = await browser.execute(async () => {
      const { args, ticket } = window.projectionReplayProbe;
      const { invoke } = window.__TAURI__.core;
      await invoke("subscribe_projection", args);
      return (await invoke("confirm_projection", { subscriptionId: args.subscriptionId, ticket }))
        .revision;
    });
    await nativeInvoke("reset_sessions");
    await browser.waitUntil(
      async () =>
        browser.execute((revision) => {
          const latest = window.projectionReplayProbe.latest;
          return latest?.state === "idle" && latest.revision > revision;
        }, replayRevision),
      { timeoutMsg: "Projection channel stopped delivering after subscription replay" },
    );
    await browser.execute(async () => {
      const { subscriptionId } = window.projectionReplayProbe.args;
      await window.__TAURI__.core.invoke("unsubscribe_projection", { subscriptionId });
      delete window.projectionReplayProbe;
    });
  });
}
