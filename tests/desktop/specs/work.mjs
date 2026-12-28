import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  chooseRenderer,
  health,
  hook,
  nativeInvoke,
  pet,
  runDir,
  screenshot,
  selectWindow,
} from "../helpers.mjs";

const cc = "claude-code";
const cx = "codex";
// Only the isolated screenshot build can seek the representative pose.
// Collect the actual render receipt before asking for this repeatable capture.
async function capturePose(name) {
  await browser.execute(() => document.querySelector("#app").setAttribute("data-e2e-poster", ""));
  try {
    await pet({ atlas: "base.rig", animationPhase: "still", visualReady: true });
    await screenshot(name);
  } finally {
    await browser.execute(() => document.querySelector("#app").removeAttribute("data-e2e-poster"));
  }
}

export function register() {
  for (const renderer of ["pixi", "dom"]) {
    it(`[work/${renderer}] ${renderer}: renders eight states through the real CLI and native core`, async () => {
      await chooseRenderer(renderer);
      await pet({ renderer, state: "idle" });
      await capturePose(`${renderer}-idle`);
      // Time the event's first displayed pose independently of the full costume sequence.
      const config = await nativeInvoke("get_config");
      await nativeInvoke("set_config", { config: { ...config, formLock: "claude" } });
      await pet({ renderer, visualForm: "claude", state: "idle", animationRunning: true });
      await hook(cc, "UserPromptSubmit");
      await pet(
        {
          state: "thinking",
          agent: cc,
          form: "claude",
          visualForm: "claude",
          atlas: "base.rig",
          animationRunning: true,
        },
        { latency: true },
      );
      await nativeInvoke("set_config", { config });
      await pet({ agent: cc, form: "claude", animationRunning: true });
      const claudeImages = await browser.execute(() =>
        performance
          .getEntriesByType("resource")
          .map((entry) => new URL(entry.name).pathname.split("/").pop())
          .filter(
            (name) =>
              name?.startsWith("claude-") &&
              name.endsWith(".webp") &&
              !/^claude-(?:homewear|codex)-change(?:-[\w-]+)?\.webp$/.test(name),
          ),
      );
      assert.deepEqual(claudeImages, [], "Only costume changes use the legacy Claude WebP pages");
      await hook(cc, "PreToolUse", { tool_use_id: "first-claude-work" });
      await pet(
        { state: "working", visualForm: "claude", atlas: "base.rig", animationRunning: true },
        { latency: true },
      );
      await hook(cc, "PostToolUse", { tool_use_id: "first-claude-work" });
      await pet({ state: "thinking", visualForm: "claude", atlas: "base.rig" });
      // Keep all eight reference screenshots on the same outfit.
      await nativeInvoke("set_config", { config: { ...config, formLock: "default" } });
      await pet({
        state: "thinking",
        agent: cc,
        visualForm: "default",
        atlas: "base.rig",
        animationRunning: true,
      });
      await capturePose(`${renderer}-thinking`);
      await hook(cc, "PreToolUse", { tool_use_id: "one", tool_name: "Read" });
      await pet({ state: "working" }, { latency: true });
      await capturePose(`${renderer}-working`);
      await hook(cc, "PermissionRequest", { tool_use_id: "one" });
      await pet({ state: "waiting-permission", pending: 1 }, { latency: true });
      await capturePose(`${renderer}-waiting`);
      await hook(cc, "PostToolUse", { tool_use_id: "one" });
      await pet({ state: "thinking", pending: 0 });
      await hook(cc, "Notification", { notification_type: "idle_prompt" });
      await pet({ state: "notification" }, { latency: true });
      await capturePose(`${renderer}-notification`);
      // Advancing the host clock cannot fast-forward the WebView's two waves.
      // Finish them before timing the next unrelated hook.
      await browser.waitUntil(() =>
        browser.execute(() => {
          const d = document.querySelector("#app").dataset;
          return (
            d.animationPhase !== "still" &&
            (d.visualState !== "notification" || d.animationRunning === "false")
          );
        }),
      );
      await nativeInvoke("e2e_advance_clock", { ms: 4001 });
      await hook(cc, "PostToolUseFailure", { tool_use_id: "failed" });
      await pet({ state: "error" }, { latency: true });
      await capturePose(`${renderer}-error`);
      await nativeInvoke("e2e_advance_clock", { ms: 30001 });
      await hook(cc, "Stop");
      await pet({ state: "done" }, { latency: true });
      await capturePose(`${renderer}-done`);
      await nativeInvoke("e2e_advance_clock", { ms: 600001 });
      await pet({ state: "sleeping" });
      await capturePose(`${renderer}-sleeping`);
      await nativeInvoke("reset_sessions");
      await pet({ state: "idle" });
    });
  }
  it("[work/questions] tracks Codex questions without banter or an available desktop sync peer", async () => {
    assert.equal((await nativeInvoke("get_banter_status")).config.enabled, false);
    const fixture = readFileSync(
      new URL("../../../fixtures/codex-sync/rollout-0.171.jsonl", import.meta.url),
      "utf8",
    ).split(/\r?\n/);
    const session = JSON.parse(fixture[0]).payload.id;
    const turn = JSON.parse(fixture[1]).payload.turn_id;
    const day = join(runDir, "codex-home", "sessions", "2026", "12", "15");
    mkdirSync(day, { recursive: true });
    const path = join(day, `rollout-2026-12-15T10-00-00-${session}.jsonl`);
    writeFileSync(path, `${fixture.slice(0, 3).join("\n")}\n`);
    const append = (...items) => {
      for (const payload of items) {
        appendFileSync(path, `${JSON.stringify({ type: "response_item", payload })}\n`);
      }
    };
    const call = {
      type: "function_call",
      call_id: "private-question-id",
      name: "request_user_input_async",
      arguments: JSON.stringify({ questions: [{ title: "private-question-title" }] }),
    };
    const ack = {
      type: "function_call_output",
      call_id: call.call_id,
      output: '{"accepted":true}',
    };
    const answer = [
      {
        questionItemId: JSON.stringify([call.name, call.call_id, 0]),
        answer: "private-answer",
      },
    ];
    const diagnostics = () => nativeInvoke("get_pipeline_diagnostics");
    const before = await diagnostics();
    await hook(cx, "UserPromptSubmit", { transcript_path: path }, session, turn);
    await pet({ state: "thinking", agent: cx });
    append(call, ack, JSON.parse(fixture[3]).payload);
    await pet({ state: "waiting-permission", pending: 1 });
    const tool = { tool_use_id: "other-tool", tool_name: "Bash" };
    await hook(cx, "PreToolUse", tool, session, turn);
    await hook(cx, "PermissionRequest", tool, session, turn);
    await pet({ state: "waiting-permission", pending: 1 });
    const report = await diagnostics();
    const sessions = Object.values(report.codexApprovalSync.sessions);
    assert.equal(sessions[0].questions.asynchronous, 1);
    assert.equal(
      report.banterPipeline.codexTranscript.progressMessages,
      before.banterPipeline.codexTranscript.progressMessages,
    );
    append({
      type: "message",
      role: "user",
      content: [
        {
          type: "input_text",
          text: `<send_user_message_question_reply>\n${JSON.stringify(answer)}\n</send_user_message_question_reply>\n`,
        },
      ],
    });
    await pet({ state: "working", pending: 0 });
    await hook(cx, "PostToolUse", tool, session, turn);
    await pet({ state: "thinking", pending: 0 });
    const sync = { ...call, call_id: "blocking-card", name: "request_user_input" };
    append(sync);
    await pet({ state: "waiting-permission", pending: 1 });
    await hook(cx, "Interrupt", {}, session, turn);
    await pet({ state: "idle", pending: 0 });
    const evidence = JSON.stringify([report, await diagnostics()]);
    for (const value of [
      call.call_id,
      "private-question-title",
      "private-answer",
      "blocking-card",
    ]) {
      assert(!evidence.includes(value));
    }
  });
  it("[work/concurrent] keeps waiting isolated between sources and restores the other agent after done", async () => {
    await hook(cc, "PreToolUse", { tool_use_id: "a" });
    await hook(cx, "PreToolUse", { tool_use_id: "b" });
    await pet({ state: "working", agent: cc });
    assert.equal((await health()).projection.activeSessions, 2);
    await hook(cx, "PermissionRequest", { tool_use_id: "b" });
    await pet({ state: "working", agent: cc, pending: 0 });
    await hook(cc, "PermissionRequest", { tool_use_id: "a" });
    await pet({ state: "waiting-permission", agent: cc, pending: 1 });
    await hook(cx, "Stop");
    await pet({ state: "waiting-permission", agent: cc, pending: 1 });
    await hook(cc, "PostToolUse", { tool_use_id: "a" });
    await pet({ state: "done", agent: cx, pending: 0 });
    await nativeInvoke("reset_sessions");
    await hook(cc, "PreToolUse", { tool_use_id: "a" });
    await hook(cx, "PreToolUse", { tool_use_id: "b" });
    await hook(cc, "Stop");
    await pet({ state: "done", agent: cc });
    await nativeInvoke("e2e_advance_clock", { ms: 3001 });
    await pet({ state: "working", agent: cx, form: "codex" });
    await nativeInvoke("set_animation_preview_enabled", { enabled: false });
    await selectWindow("pet");
    await browser.refresh();
    await pet({
      state: "working",
      agent: cx,
      form: "codex",
      animationMode: "real",
      visualState: "working",
      animationRunning: true,
    });
    await capturePose("both-restore-codex");
  });
}
