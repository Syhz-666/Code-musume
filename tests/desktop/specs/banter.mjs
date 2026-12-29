import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { desktopCase as it } from "../attempt.mjs";
import { startCodexPeer } from "../codex-peer.mjs";
import {
  chooseRenderer,
  hook,
  nativeInvoke,
  pet,
  runDir,
  selectWindow,
  setRendererConfig,
  tab,
} from "../helpers.mjs";

const cc = "claude-code";
const cx = "codex";
async function restoreBanterConfig(previousConfig, mockBaseUrl) {
  const { config } = await nativeInvoke("get_banter_status");
  if (config.baseUrl === mockBaseUrl) {
    await nativeInvoke("save_banter", { config, key: null, deleteKey: true });
  }
  const restored = await nativeInvoke("save_banter", {
    config: previousConfig,
    key: null,
    deleteKey: false,
  });
  assert.deepEqual(restored.config, previousConfig);
}

async function closeFixture(mock, previousConfig, url, peer) {
  try {
    try {
      await peer?.close();
    } finally {
      await selectWindow("settings");
      await restoreBanterConfig(previousConfig, url);
    }
  } finally {
    mock.closeAllConnections();
    await new Promise((resolve) => mock.close(resolve));
    await nativeInvoke("e2e_set_clock_paused", { paused: false });
  }
}

async function withSummaryFixture(
  initialConfig,
  run,
  { configureFromPanel = false, completionReply = "\n 「登录过啦，保存还待查。」\r\n" } = {},
) {
  const { config: previousConfig } = await nativeInvoke("get_banter_status");
  const requests = [];
  const mock = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = JSON.parse(Buffer.concat(chunks).toString());
    requests.push(request);
    const final = JSON.parse(request.messages.at(-1).content).本轮最终回复;
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: { content: final ? completionReply : "登录测试过啦。" },
          },
        ],
        usage: {
          prompt_tokens: 64,
          completion_tokens: 7,
          prompt_tokens_details: { cached_tokens: 16 },
        },
      }),
    );
  });

  await new Promise((resolve, reject) =>
    mock.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const baseUrl = `http://127.0.0.1:${mock.address().port}/v1`;
  let peer;
  try {
    peer = await startCodexPeer();
    if (configureFromPanel) {
      await tab("碎碎念");
      const panel = await browser.$('[data-testid="banter-settings"]');
      await panel.waitForDisplayed();
      const work = await panel.$('[data-testid="banter-enabled"]');
      assert.equal(await work.isSelected(), false);
      await work.click();
      await (await panel.$('[data-testid="banter-url"]')).setValue(baseUrl);
      await (await panel.$('[data-testid="banter-model"]')).setValue("mock-model");
      await (await panel.$('[data-testid="banter-key"]')).setValue("synthetic-key");
      await (await panel.$('[data-testid="banter-nickname"]')).setValue("小蓝");
      await (await panel.$("button=保存")).click();
      await browser.waitUntil(async () => (await panel.getText()).includes("已保存"));
    } else {
      await nativeInvoke("save_banter", {
        config: { enabled: true, baseUrl, model: "mock-model", nickname: "小蓝" },
        key: "synthetic-key",
        deleteKey: false,
      });
    }
    await nativeInvoke("e2e_set_clock_paused", { paused: true });
    // Banter has its own lifetime. Exercise both display paths without
    // spending that lifetime on the wardrobe changes covered by animation/.
    const prepare = async (renderer) => {
      await selectWindow("settings");
      await nativeInvoke("reset_sessions");
      await setRendererConfig({ ...initialConfig, renderer, formLock: "default" });
      const { revision } = await nativeInvoke("e2e_advance_clock", { ms: 30_001 });
      await pet(
        { state: "idle", form: "default", renderer, revision, visualReady: true },
        { prepare: false },
      );
      return (await nativeInvoke("get_pipeline_diagnostics")).capturedAtMs;
    };
    await run({ requests, peer, prepare });
  } finally {
    await closeFixture(mock, previousConfig, baseUrl, peer);
  }
}

export function register(initialConfig) {
  it("[banter/summaries] configures progress summaries and restores their lifetime in both renderers", () =>
    withSummaryFixture(
      initialConfig,
      async ({ requests, peer, prepare }) => {
        const syncAtStart = (await nativeInvoke("get_pipeline_diagnostics")).codexApprovalSync;
        for (const renderer of ["pixi", "dom"]) {
          const session = `codex-banter-${renderer}`;
          await prepare(renderer);
          await hook(cx, "UserPromptSubmit", {}, session, "id118");
          await pet({ state: "thinking", renderer });
          await browser.waitUntil(() => peer.following(session));
          const beforeReplay = (await nativeInvoke("get_pipeline_diagnostics")).codexApprovalSync;
          peer.replay(session);
          const bubble = await browser.$('.bubble[data-kind="banter"]');
          await bubble.waitForDisplayed();
          assert.equal(await bubble.getText(), "登录测试过啦。");
          const afterReplay = (await nativeInvoke("get_pipeline_diagnostics")).codexApprovalSync;
          assert.equal(
            afterReplay.messageCapture.progressMessages -
              beforeReplay.messageCapture.progressMessages,
            1,
            `Expected one new progress message for ${renderer}`,
          );
          const before = await nativeInvoke("get_banter_projection");
          await browser.waitUntil(async () => {
            const { banterPipeline } = await nativeInvoke("get_pipeline_diagnostics");
            return banterPipeline.trace.entries.some(
              (entry) => entry.revision === before.revision && entry.reason === "frame-submitted",
            );
          });
          const { capturedAtMs: now } = await nativeInvoke("get_pipeline_diagnostics");
          assert.equal(
            before.expiresAtMs - now,
            8000,
            "Unexpected summary lifetime before recreation",
          );
          await selectWindow("settings");
          await nativeInvoke("e2e_recreate_pet");
          if (renderer === "dom") await chooseRenderer(renderer);
          await pet({ state: "thinking", renderer }, { prepare: false });
          const restored = await nativeInvoke("get_banter_projection");
          const { capturedAtMs: after } = await nativeInvoke("get_pipeline_diagnostics");
          console.log(
            `[banter-recreate] ${JSON.stringify({ renderer, before: before.revision, after: restored.revision, remainingMs: (restored.expiresAtMs ?? after) - after })}`,
          );
          assert.equal(after, now, "The test clock advanced during window recreation");
          assert.deepEqual(restored, before, "Window recreation changed the active summary");
          const restoredBubble = await browser.$('.bubble[data-kind="banter"]');
          await restoredBubble.waitForDisplayed();
          assert.equal(await restoredBubble.getText(), "登录测试过啦。");
          if (renderer === "pixi") {
            peer.requestApproval(session);
            await pet({ state: "waiting-permission", pending: 1 });
            assert.equal(await (await browser.$(".bubble")).getAttribute("data-kind"), "status");
          } else {
            await nativeInvoke("e2e_advance_clock", { ms: 7999 });
            assert.equal((await nativeInvoke("get_banter_projection")).revision, restored.revision);
            await nativeInvoke("e2e_advance_clock", { ms: 1 });
            const expired = await nativeInvoke("get_banter_projection");
            assert.equal(expired.text, null, "Summary survived its expiry");
            await selectWindow("settings");
            await nativeInvoke("e2e_recreate_pet");
            // A newly created window tries the standard renderer again.
            await pet({ state: "thinking", renderer: "pixi" }, { prepare: false });
            assert.deepEqual(await nativeInvoke("get_banter_projection"), expired);
            assert.equal(await (await browser.$(".bubble")).getAttribute("data-kind"), "");
          }
        }
        assert.equal(requests.length, 2);
        assert(
          requests.every((request) =>
            request.messages.at(-1).content.includes("redacted progress text"),
          ),
        );
        const report = await nativeInvoke("get_pipeline_diagnostics");
        assert.equal(report.codexApprovalSync.metrics.lastReceivedVersion, 13);
        assert.equal(
          report.codexApprovalSync.metrics.visibleMessages - syncAtStart.metrics.visibleMessages,
          2,
        );
        assert.equal(
          report.codexApprovalSync.messageCapture.progressMessages -
            syncAtStart.messageCapture.progressMessages,
          2,
        );
        assert(report.codexApprovalSync.metrics.lastVisibleAtUnixMs > 0);
        assert.equal(report.banterOutcome, "总结成功");
        const progressTrace = report.banterPipeline.trace.entries.filter(
          (entry) => entry.kind === "progress",
        );
        const lastBubble = progressTrace.findLast((entry) => entry.reason === "frame-submitted");
        assert(lastBubble);
        assert(
          progressTrace.some(
            (entry) => entry.step === "request" && entry.requestId === lastBubble.requestId,
          ),
        );
        assert(
          progressTrace.some(
            (entry) => entry.step === "result" && entry.requestId === lastBubble.requestId,
          ),
        );
        assert(!JSON.stringify(report).includes("redacted progress text"));
        assert(!JSON.stringify(report).includes("synthetic-key"));
        assert(!JSON.stringify(report).includes("登录测试过啦。"));
      },
      { configureFromPanel: true },
    )).timeout(150_000);

  it("[banter/completion] displays the final reply before or after Stop and yields to parallel work", () =>
    withSummaryFixture(initialConfig, async ({ requests, peer, prepare }) => {
      for (const [index, renderer] of ["pixi", "dom"].entries()) {
        const session = `complete-${renderer}`;
        await prepare(renderer);
        if (renderer === "dom") {
          await hook(cc, "UserPromptSubmit", {}, "parallel-work", "parallel-turn");
          await pet({ state: "thinking", agent: cc, renderer });
          await nativeInvoke("e2e_banter_fixture", {
            progress: {
              agent: cc,
              session: "parallel-work",
              turn: "parallel-turn",
              id: "parallel-progress",
              text: "正在核对另一轮的测试。",
              kind: "progress",
            },
          });
          const progressBubble = await browser.$('.bubble[data-kind="banter"]');
          await progressBubble.waitForDisplayed();
          assert.equal(await progressBubble.getText(), "登录测试过啦。");
        }
        await hook(cx, "UserPromptSubmit", {}, session, "final-turn");
        await pet({ state: "thinking", renderer });
        await browser.waitUntil(() => peer.following(session));
        peer.beginFinalOnly(session);
        await browser.waitUntil(async () =>
          Object.values(
            (await nativeInvoke("get_pipeline_diagnostics")).codexApprovalSync.sessions,
          ).some((session) => session.status === "observed"),
        );
        if (renderer === "pixi") {
          const beforeFinal = (await nativeInvoke("get_pipeline_diagnostics")).codexApprovalSync
            .messageCapture.finalMessages;
          peer.finishFinalOnly(session);
          await browser.waitUntil(
            async () =>
              (await nativeInvoke("get_pipeline_diagnostics")).codexApprovalSync.messageCapture
                .finalMessages ===
              beforeFinal + 1,
          );
        }
        await hook(cx, "Stop", {}, session, "final-turn");
        await pet({ state: "done", renderer });
        assert.equal(await (await browser.$('.bubble[data-kind="status"]')).getText(), "这轮好了");
        if (renderer === "dom") peer.finishFinalOnly(session);
        await browser.waitUntil(
          async () =>
            (await nativeInvoke("get_pipeline_diagnostics")).banterCompletion.phase === "ready",
        );
        const previousBubble = await nativeInvoke("get_banter_projection");
        assert.equal(previousBubble.kind, renderer === "dom" ? "progress" : null);
        await nativeInvoke("e2e_advance_clock", { ms: 3000 });
        if (renderer === "dom") {
          await pet({ state: "thinking", agent: cc, renderer });
        } else {
          await pet({ state: "idle", renderer });
        }
        const complete = await browser.$('.bubble[data-kind="banter"]');
        await complete.waitForDisplayed();
        await browser.waitUntil(
          async () => (await complete.getText()) === "登录过啦，保存还待查。",
        );
        const completionBubble = await nativeInvoke("get_banter_projection");
        assert.equal(completionBubble.kind, "completion");
        if (renderer === "dom") {
          const { capturedAtMs } = await nativeInvoke("get_pipeline_diagnostics");
          assert(capturedAtMs < previousBubble.expiresAtMs);
        }
        await browser.waitUntil(async () => {
          const { banterPipeline } = await nativeInvoke("get_pipeline_diagnostics");
          return banterPipeline.trace.entries.some(
            (entry) =>
              entry.revision === completionBubble.revision && entry.reason === "frame-submitted",
          );
        });
        assert.equal(requests.length, 1 + 2 * index);
        assert.deepEqual(JSON.parse(requests.at(-1).messages.at(-1).content), {
          本轮最终回复: "登录测试通过，保存设置还没验证。",
        });
        if (renderer === "pixi") {
          await selectWindow("settings");
          await nativeInvoke("e2e_recreate_pet");
          await pet({ state: "idle", renderer }, { prepare: false });
          assert.equal(
            await (await browser.$('.bubble[data-kind="banter"]')).getText(),
            "登录过啦，保存还待查。",
          );
          await nativeInvoke("e2e_advance_clock", { ms: 8000 });
          await browser.waitUntil(
            async () => !(await browser.$('.bubble[data-kind="banter"]').isExisting()),
          );
        } else {
          await hook(cc, "UserPromptSubmit", {}, "next-work", "next-turn");
          await pet({ state: "thinking", agent: cc });
          await browser.waitUntil(
            async () => (await nativeInvoke("get_banter_projection")).kind === null,
          );
        }
      }
    })).timeout(150_000);

  it("[banter/missing] skips completion without a final reply", () =>
    withSummaryFixture(initialConfig, async ({ requests, prepare }) => {
      const start = await prepare("dom");
      await hook(cx, "UserPromptSubmit", {}, "missing-final", "no-text");
      await pet({ state: "thinking" });
      await hook(cx, "Stop", {}, "missing-final", "no-text");
      await pet({ state: "done" });
      await nativeInvoke("e2e_advance_clock", { ms: 2_001 });
      await browser.waitUntil(async () => {
        const { banterPipeline } = await nativeInvoke("get_pipeline_diagnostics");
        return banterPipeline.trace.entries.some(
          (entry) =>
            entry.atMs >= start &&
            entry.kind === "completion" &&
            entry.step === "turn" &&
            entry.reason === "no-final",
        );
      });
      assert.equal(requests.length, 0);
    }));

  it("[banter/rejected] rejects an overlong completion without displaying it", () =>
    withSummaryFixture(
      initialConfig,
      async ({ requests, peer, prepare }) => {
        const start = await prepare("dom");
        await hook(cx, "UserPromptSubmit", {}, "long-summary", "final-turn");
        await pet({ state: "thinking" });
        await browser.waitUntil(() => peer.following("long-summary"));
        peer.beginFinalOnly("long-summary");
        const previousFinals = (await nativeInvoke("get_pipeline_diagnostics")).codexApprovalSync
          .messageCapture.finalMessages;
        peer.finishFinalOnly("long-summary");
        await browser.waitUntil(async () => {
          const { codexApprovalSync } = await nativeInvoke("get_pipeline_diagnostics");
          return codexApprovalSync.messageCapture.finalMessages > previousFinals;
        });
        await hook(cx, "Stop", {}, "long-summary", "final-turn");
        await browser.waitUntil(async () => {
          const { banterPipeline } = await nativeInvoke("get_pipeline_diagnostics");
          return banterPipeline.trace.entries.some(
            (entry) =>
              entry.atMs >= start &&
              entry.kind === "completion" &&
              entry.outputRejection === "too-long",
          );
        });
        await nativeInvoke("e2e_advance_clock", { ms: 3000 });
        await pet({ state: "idle" });
        assert.equal((await nativeInvoke("get_banter_projection")).text, null);
        assert.equal(requests.length, 1);
      },
      { completionReply: "字".repeat(21) },
    ));
  it("[banter/transcript] follows a live Codex transcript and prefers it over the legacy final message", async () => {
    const { config: previousConfig } = await nativeInvoke("get_banter_status");
    const fixture = readFileSync(
      new URL("../../../fixtures/codex-sync/rollout-0.171.jsonl", import.meta.url),
      "utf8",
    )
      .trim()
      .split(/\r?\n/);
    const session = JSON.parse(fixture[0]).payload.id;
    const turn = JSON.parse(fixture[1]).payload.turn_id;
    const day = join(runDir, "codex-home", "sessions", "2026", "11", "25");
    mkdirSync(day, { recursive: true });
    const transcriptPath = join(day, `rollout-2026-11-25T14-00-00-${session}.jsonl`);
    writeFileSync(transcriptPath, `${fixture.slice(0, 3).join("\n")}\n`);

    const requests = [];
    const mock = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { messages } = JSON.parse(Buffer.concat(chunks).toString());
      const input = JSON.parse(messages.at(-1).content);
      requests.push(input);
      const text = input.本轮最终回复 ? "登录过啦，保存还待查。" : "我在看登录测试呢。";
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: text } }] }));
    });
    await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${mock.address().port}/v1`;
    let peer;
    const diagnostics = () => nativeInvoke("get_pipeline_diagnostics");
    const advance = (ms) => nativeInvoke("e2e_advance_clock", { ms });
    try {
      await nativeInvoke("set_config", { config: { ...initialConfig, formLock: "default" } });
      peer = await startCodexPeer();
      await nativeInvoke("e2e_set_clock_paused", { paused: true });
      await nativeInvoke("save_banter", {
        config: { enabled: true, baseUrl, model: "rollout-mock" },
        key: "synthetic-key",
        deleteKey: false,
      });
      await advance(30_001);
      const before = await diagnostics();
      await hook(cx, "UserPromptSubmit", { transcript_path: transcriptPath }, session, turn);
      await pet({ state: "thinking", agent: cx });
      await browser.waitUntil(
        async () =>
          (await diagnostics()).banterPipeline.codexTranscript.opened ===
          before.banterPipeline.codexTranscript.opened + 1,
      );
      await browser.waitUntil(() => peer.following(session));
      peer.beginFinalOnly(session, turn);
      peer.addProgress(session, "正在检查登录测试。");
      await browser.waitUntil(
        async () =>
          (await diagnostics()).codexApprovalSync.messageCapture.progressMessages >
          before.codexApprovalSync.messageCapture.progressMessages,
      );

      appendFileSync(transcriptPath, `${fixture[3]}\n${fixture.slice(3, 6).join("\n")}\n`);
      await advance(500);
      const bubble = await browser.$('.bubble[data-kind="banter"]');
      await bubble.waitForDisplayed();
      assert.equal(await bubble.getText(), "我在看登录测试呢。");
      assert.deepEqual(requests, [{ 可见进展: "正在检查登录测试。" }]);

      peer.finishFinalOnly(session, "旧同步返回的另一条最终回复。", 2);
      await browser.waitUntil(
        async () =>
          (await diagnostics()).codexApprovalSync.messageCapture.finalMessages >
          before.codexApprovalSync.messageCapture.finalMessages,
      );
      appendFileSync(transcriptPath, `${fixture.slice(6).join("\n")}\n`);
      await hook(cx, "Stop", { transcript_path: transcriptPath }, session, turn);
      await pet({ state: "done" });
      await advance(500);
      await browser.waitUntil(async () => (await diagnostics()).banterCompletion.phase === "ready");
      await advance(2500);
      await pet({ state: "idle" });
      await browser.waitUntil(async () => (await bubble.getText()) === "登录过啦，保存还待查。");
      assert.deepEqual(requests, [
        { 可见进展: "正在检查登录测试。" },
        { 本轮最终回复: "登录测试通过，保存设置还没验证。" },
      ]);
      const report = await diagnostics();
      const sources = report.banterPipeline.trace.entries;
      assert(sources.some((e) => e.source === "codex-transcript" && e.reason === "duplicate"));
      assert(sources.some((e) => e.source === "codex-sync-13" && e.reason === "duplicate"));
      assert(
        sources.some(
          (e) => e.source === "codex-sync-13" && e.reason === "preferred-final-already-captured",
        ),
      );
      assert(!JSON.stringify(report).includes("正在检查登录测试。"));
      assert(!JSON.stringify(report).includes(transcriptPath));
    } finally {
      await closeFixture(mock, previousConfig, baseUrl, peer);
    }
  });
  it("[banter/idle] rolls for idle chatter, rests, wakes, and yields to work in both renderers", async () => {
    const status = () => nativeInvoke("get_banter_status");
    const { config: previousConfig } = await status();
    const requests = [];
    let releaseLate;
    const mock = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { messages } = JSON.parse(Buffer.concat(chunks).toString());
      const complete = (line) => {
        if (res.destroyed) return;
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: line } }] }),
        );
      };
      requests.push(JSON.parse(messages.at(-1).content));
      if (requests.length % 2 === 0) releaseLate = () => complete("迟到的话。");
      else complete("想靠一会儿。");
    });
    await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
    const mockConfig = {
      baseUrl: `http://127.0.0.1:${mock.address().port}/v1`,
      model: "idle-mock",
    };
    const idle = async () => (await nativeInvoke("get_pipeline_diagnostics")).banterIdle;
    const advance = (ms) => nativeInvoke("e2e_advance_clock", { ms });
    try {
      await nativeInvoke("e2e_set_clock_paused", { paused: true });
      await nativeInvoke("save_banter", {
        config: mockConfig,
        key: "synthetic-key",
        deleteKey: false,
      });
      await tab("碎碎念");
      const panel = await browser.$('[data-testid="banter-settings"]');
      await panel.waitForDisplayed();
      const workToggle = await panel.$('[data-testid="banter-enabled"]');
      const idleToggle = await panel.$('[data-testid="banter-idle"]');
      assert.equal(await idleToggle.isSelected(), false);
      await idleToggle.click();
      await (await panel.$("button=保存")).click();
      await browser.waitUntil(async () => (await status()).config.idleEnabled);
      assert.equal(await workToggle.isSelected(), false);

      for (const [index, renderer] of ["pixi", "dom"].entries()) {
        await selectWindow("settings");
        const visible = { ...initialConfig, formLock: "default", userHidden: false };
        await setRendererConfig({ ...visible, renderer });
        await nativeInvoke("reset_sessions");
        await nativeInvoke("e2e_idle_dice", { faces: [6, 1, 1, 1, 6, 6, 6] });
        await pet({ state: "idle", renderer, visualReady: true });
        await advance(30_000);
        const bubble = await browser.$('.bubble[data-kind="banter"]');
        await bubble.waitForDisplayed();
        assert.equal(await bubble.getText(), "想靠一会儿。");
        assert.deepEqual(requests[index * 2], { 场景: "空闲时自言自语", 最近说过: [] });

        await selectWindow("settings");
        await nativeInvoke("e2e_recreate_pet");
        if (renderer === "dom") await chooseRenderer(renderer);
        await pet({ state: "idle", renderer, visualReady: true }, { prepare: false });
        await browser.waitUntil(async () =>
          (await browser.$(".bubble")).getText().then((text) => text === "想靠一会儿。"),
        );
        for (const rolls of [2, 3, 4]) {
          await advance(30_000);
          await browser.waitUntil(async () => (await idle()).rolls === rolls);
        }
        await pet({ state: "sleeping", renderer });
        await selectWindow("settings");
        await nativeInvoke("set_config", { config: { ...visible, userHidden: true } });
        await advance(60_000);
        assert.equal((await idle()).rolls, 4);
        await nativeInvoke("set_config", { config: visible });
        await pet({ state: "sleeping", renderer });
        await advance(15_000);
        await browser.waitUntil(async () => (await idle()).rolls === 5);
        assert.equal((await nativeInvoke("get_projection")).state, "sleeping");
        await advance(15_000);
        await pet({ state: "idle", renderer });
        assert.equal(requests.length, index * 2 + 1);
        await advance(30_000);
        await browser.waitUntil(() => requests.length === index * 2 + 2 && Boolean(releaseLate));
        assert.deepEqual(requests.at(-1).最近说过, ["想靠一会儿。"]);
        await hook(index === 0 ? cx : cc, "UserPromptSubmit");
        await pet({ state: "thinking", renderer });
        releaseLate();
        releaseLate = undefined;
        assert.equal((await nativeInvoke("get_banter_projection")).kind, null);
        assert.equal((await idle()).lastSkip, "interrupted");
      }
    } finally {
      await closeFixture(mock, previousConfig, mockConfig.baseUrl);
    }
  }).timeout(150_000);
}
