import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  choose,
  health,
  hook,
  nativeInvoke,
  pet,
  runDir,
  screenshot,
  selectWindow,
  tab,
} from "../helpers.mjs";

const cc = "claude-code";
const cx = "codex";
export function register() {
  for (const renderer of ["pixi", "dom"]) {
    it(`[work/${renderer}] ${renderer}: renders eight states through the real CLI and native core`, async () => {
      await tab("使用偏好");
      await choose('[data-testid="renderer-select"]', renderer);
      await (await browser.$("button=保存使用偏好")).click();
      await pet({ renderer, state: "idle" });
      await screenshot(`${renderer}-idle`);
      await hook(cc, "UserPromptSubmit");
      await pet(
        {
          state: "thinking",
          agent: cc,
          form: "claude",
          atlas: "claude-thinking.webp",
          frameCount: 54,
        },
        { latency: true },
      );
      const claudeImages = await browser.execute(() =>
        performance
          .getEntriesByType("resource")
          .map((entry) => new URL(entry.name).pathname.split("/").pop())
          .filter((name) => name?.startsWith("claude-") && name.endsWith(".webp")),
      );
      assert(claudeImages.some((name) => name.startsWith("claude-thinking")));
      assert(
        claudeImages.every((name) => name.startsWith("claude-thinking")),
        `First Claude frame loaded unrelated artwork: ${claudeImages.join(", ")}`,
      );
      await hook(cc, "PreToolUse", { tool_use_id: "first-claude-work" });
      await pet(
        { state: "working", visualForm: "claude", atlas: "claude-work.webp", frameCount: 79 },
        { latency: true },
      );
      await hook(cc, "PostToolUse", { tool_use_id: "first-claude-work" });
      await pet({ state: "thinking", visualForm: "claude", atlas: "claude-thinking.webp" });
      // Reviewed screenshots depict the homewear skin; Claude has its own eight-state suite.
      const config = await nativeInvoke("get_config");
      await nativeInvoke("set_config", { config: { ...config, formLock: "default" } });
      await pet({ state: "thinking", agent: cc, visualForm: "default", atlas: "thinking.png" });
      await screenshot(`${renderer}-thinking`);
      await hook(cc, "PreToolUse", { tool_use_id: "one", tool_name: "Read" });
      await pet({ state: "working" }, { latency: true });
      await screenshot(`${renderer}-working`);
      await hook(cc, "PermissionRequest", { tool_use_id: "one" });
      await pet({ state: "waiting-permission", pending: 1 }, { latency: true });
      await screenshot(`${renderer}-waiting`);
      await hook(cc, "PostToolUse", { tool_use_id: "one" });
      await pet({ state: "thinking", pending: 0 });
      await hook(cc, "Notification", { notification_type: "idle_prompt" });
      await pet({ state: "notification" }, { latency: true });
      await screenshot(`${renderer}-notification`);
      await nativeInvoke("e2e_advance_clock", { ms: 4001 });
      await hook(cc, "PostToolUseFailure", { tool_use_id: "failed" });
      await pet({ state: "error" }, { latency: true });
      await screenshot(`${renderer}-error`);
      await nativeInvoke("e2e_advance_clock", { ms: 30001 });
      await hook(cc, "Stop");
      await pet({ state: "done" }, { latency: true });
      await screenshot(`${renderer}-done`);
      await nativeInvoke("e2e_advance_clock", { ms: 600001 });
      await pet({ state: "sleeping" });
      await screenshot(`${renderer}-sleeping`);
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
    const config = await nativeInvoke("get_config");
    await nativeInvoke("set_animation_preview_enabled", { enabled: false });
    await nativeInvoke("set_config", { config: { ...config, reducedMotion: true } });
    await selectWindow("pet");
    await browser.refresh();
    await pet({ state: "working", agent: cx, form: "codex", animationMode: "real" });
    await browser.waitUntil(async () =>
      browser.execute(() => {
        const app = document.querySelector("#app");
        return (
          app.dataset.segment === "working" &&
          app.dataset.frame === "0" &&
          app.dataset.animationRunning === "false" &&
          app.dataset.visualReady === "true"
        );
      }),
    );
    await screenshot("both-restore-codex");
  });
}
