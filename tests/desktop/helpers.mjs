import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localRequest } from "../../tools/capture-live-hooks.mjs";
import { checkAttempt } from "./attempt.mjs";

export const root = fileURLToPath(new URL("../..", import.meta.url));
export const runDir = process.env.CODE_MUSUME_UI_RUN_DIR;
export const settingsSize = { width: 969, height: 687 };
const renderedLatencies = [];
let hookSequence = 0;
// e2e 构建的 hook 允许更长的投递预算（生产上限仍是 300ms）；共享 CI 机器上的
// 渲染尖峰会让服务端接受连接的时间超过 300ms。
const HOOK_BUDGET_MS = "900";
const HOOK_ATTEMPTS = 3;
const HOOK_BACKOFF_MS = 250;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// WDIO 1.5.0 caches its async callback by window label. Use the standard sync
// endpoint (which awaits promises) so commands also work after window recreation.
export async function nativeInvoke(command, args = {}) {
  return browser.execute(
    async (name, values) => window.__TAURI_INTERNALS__.invoke(name, values),
    command,
    args,
  );
}
function isNavigationTimeout(error) {
  return /Script execution timed out/i.test(String(error));
}
export async function refreshWindow(label) {
  await browser.waitUntil(async () => (await browser.getWindowHandles()).includes(label));
  await browser.switchToWindow(label);
  // WebDriver and both WebViews use the same machine clock. The outgoing page may be busy.
  const refreshStarted = Date.now();
  await browser.refresh();
  await browser.waitUntil(
    async () => {
      try {
        await browser.switchToWindow(label);
        return await browser.execute(
          (origin, target) =>
            performance.timeOrigin >= origin &&
            window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label === target &&
            (target === "pet"
              ? !!document.querySelector("#app")?.dataset.instance
              : !!document.querySelector('[data-testid="settings"]')),
          refreshStarted,
          label,
        );
      } catch (error) {
        if (isNavigationTimeout(error)) return false;
        throw error;
      }
    },
    { timeoutMsg: `Refreshed window ${label} did not initialize a new document` },
  );
}
export async function selectWindow(label, { prepare = true } = {}) {
  await browser.waitUntil(async () => (await browser.getWindowHandles()).includes(label));
  await browser.switchToWindow(label);
  let observed;
  await browser
    .waitUntil(
      async () => {
        try {
          const result = await browser.execute(
            (label) => ({
              label: window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label,
              ready:
                label === "pet"
                  ? !!document.querySelector("#app")?.dataset.instance
                  : !!document.querySelector('[data-testid="settings"]'),
            }),
            label,
          );
          observed = result.label;
          if (observed !== label) {
            await browser.switchToWindow(label);
            return false;
          }
          return result.ready;
        } catch (error) {
          if (isNavigationTimeout(error)) return false;
          throw error;
        }
      },
      { timeoutMsg: `Window ${label} is not initialized` },
    )
    .catch((error) => {
      error.message += `; current window: ${observed}`;
      throw error;
    });
  if (!prepare) return;
  const isPet = label === "pet";
  await browser.waitUntil(
    async () => {
      try {
        await nativeInvoke("plugin:window|set_size", {
          label,
          value: { Physical: isPet ? { width: 160, height: 210 } : settingsSize },
        });
        return true;
      } catch (error) {
        if (isNavigationTimeout(error)) return false;
        throw error;
      }
    },
    { timeoutMsg: `Window ${label} did not reach its physical test size` },
  );
}
export async function health() {
  const path = join(runDir, "runtime/runtime.dev.json");
  await browser.waitUntil(() => existsSync(path));
  const runtime = JSON.parse(readFileSync(path, "utf8"));
  const response = await localRequest(runtime, "GET", "/v2/health", undefined, 2000);
  assert.equal(response.status, 200);
  return JSON.parse(response.body);
}
export async function hook(agent, event, extra = {}, session = "ui-session", turn = "ui-turn") {
  const payload = {
    hook_event_name: event,
    session_id: session,
    [agent === "claude-code" ? "prompt_id" : "turn_id"]: turn,
    ...extra,
  };
  const sequence = ++hookSequence;
  const input = JSON.stringify(payload);
  const eventId = randomUUID();
  let lastOutcome;
  let attempt = 0;
  while (attempt < HOOK_ATTEMPTS) {
    checkAttempt();
    attempt++;
    const report = await sendHookAttempt({ agent, event, eventId, input, sequence, attempt });
    if (report?.outcome === "http-delivered" && report.httpStatus === 202) return;
    lastOutcome = report?.outcome ?? "report-missing-or-deadline";
    // A timeout can occur after delivery. Keep the same id so the core deduplicates a replay.
    if (!report || lastOutcome === "http-timeout" || lastOutcome === "connection-failed") {
      // 共享 CI 机器上渲染尖峰可持续 0.5s 以上；退避让重试落在尖峰之后而不是贴着它再撞一次。
      if (attempt < HOOK_ATTEMPTS) await sleep(HOOK_BACKOFF_MS * attempt);
      continue;
    }
    break;
  }
  throw new Error(
    `Hook ${sequence} ${agent}/${event} delivery failed: ${lastOutcome} (attempt ${attempt})`,
  );
}
async function sendHookAttempt({ agent, event, eventId, input, sequence, attempt }) {
  const suffix = attempt === 1 ? "" : `-retry${attempt - 1}`;
  const traceId = createHash("sha256").update(eventId).digest("hex").slice(0, 10);
  const tracePath = join(
    runDir,
    `hook-${String(sequence).padStart(3, "0")}-${traceId}${suffix}.json`,
  );
  const started = performance.now();
  return new Promise((ok, reject) => {
    const child = spawn(
      join(root, "target/e2e/debug/code-musume-hook.exe"),
      [
        "--agent",
        agent,
        "--event",
        event,
        "--runtime-file",
        join(runDir, "runtime/runtime.dev.json"),
        "--budget-ms",
        HOOK_BUDGET_MS,
        "--diagnostic-file",
        tracePath,
        "--event-id",
        eventId,
      ],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (b) => {
      output += b;
    });
    child.stderr.on("data", (b) => {
      output += b;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      try {
        assert.equal(code, 0);
        assert.equal(output, "");
        let report = null;
        try {
          if (existsSync(tracePath)) report = JSON.parse(readFileSync(tracePath, "utf8"));
        } catch {
          /* A partial report leaves delivery uncertain. */
        }
        console.log(
          `[hook] ${JSON.stringify({
            sequence,
            attempt,
            agent,
            event,
            exitCode: code,
            elapsedMs: performance.now() - started,
            traceId,
            outcome: report?.outcome ?? "report-missing-or-deadline",
            input: report?.input,
            httpStatus: report?.httpStatus,
          })}`,
        );
        ok(report);
      } catch (e) {
        reject(e);
      }
    });
    child.stdin.on("error", reject);
    child.stdin.end(input);
  });
}
// Only freeze native state deadlines. The renderer still plays gestures and
// costume changes in real time, even on a busy CI machine.
export async function withPausedClock(run) {
  await nativeInvoke("e2e_set_clock_paused", { paused: true });
  try {
    await run();
  } finally {
    await nativeInvoke("e2e_set_clock_paused", { paused: false });
  }
}
export async function pet(expected, { latency = false, prepare = true, timeout } = {}) {
  checkAttempt();
  await selectWindow("pet", { prepare });
  const start = performance.now();
  const phases = [];
  let lastActual, lastLabel;
  await browser
    .waitUntil(
      async () => {
        checkAttempt();
        let sample;
        try {
          sample = await browser.execute(() => ({
            label: window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label,
            view: { ...document.querySelector("#app")?.dataset },
          }));
        } catch (error) {
          if (isNavigationTimeout(error)) return false;
          throw error;
        }
        lastLabel = sample.label;
        if (lastLabel !== "pet") {
          await browser.switchToWindow("pet");
          return false;
        }
        const actual = sample.view;
        lastActual = actual;
        if (timeout) {
          const phase = [
            actual.visualForm,
            actual.segment,
            actual.animationPhase,
            actual.visualReady,
          ].join("/");
          if (phase !== phases.at(-1)?.phase) {
            phases.push({ ms: Math.round(performance.now() - start), phase });
          }
        }
        return (
          Boolean(actual.revision) &&
          Object.entries(expected).every(([k, v]) => actual[k] === String(v)) &&
          actual.revision === actual.renderedRevision
        );
      },
      { timeout, timeoutMsg: `Pet did not render ${JSON.stringify(expected)}` },
    )
    .catch((error) => {
      error.message += `; window: ${lastLabel}; last pet view: ${JSON.stringify(lastActual)}`;
      if (timeout) error.message += `; phases: ${JSON.stringify(phases)}`;
      throw error;
    });
  if (timeout)
    console.log(
      "[pet-handoff]",
      JSON.stringify({ phases, elapsedMs: Math.round(performance.now() - start) }),
    );
  if (latency) {
    const result = await health();
    assert.equal(result.renderReceipt?.instanceId, result.projection.instanceId);
    assert.equal(result.renderReceipt?.revision, result.projection.revision);
    assert(
      result.renderReceipt.latencyMs <= 1000,
      `Rendered latency ${result.renderReceipt.latencyMs}ms exceeds 1000ms`,
    );
    renderedLatencies.push({
      state: result.projection.state,
      agent: result.projection.dominantAgent,
      ...result.renderReceipt,
    });
    writeFileSync(
      join(runDir, "render-latencies.json"),
      JSON.stringify(renderedLatencies, null, 2),
    );
    writeFileSync(join(runDir, "latest-render-receipt.json"), JSON.stringify(result, null, 2));
  }
}
export async function tab(name) {
  await selectWindow("settings");
  const id = {
    工作联动: "connect",
    角色与形态: "character",
    碎碎念: "banter",
    使用偏好: "preferences",
    诊断: "diagnostics",
  }[name];
  await (await browser.$(`[data-testid="tab-${id}"]`)).waitForDisplayed();
  await (await browser.$(`[data-testid="tab-${id}"]`)).click();
}
export async function manualPet(state, realState, { prepare = true } = {}) {
  await selectWindow("pet", { prepare });
  await browser.waitUntil(
    async () => {
      const actual = await browser.execute(() => ({ ...document.querySelector("#app").dataset }));
      return (
        actual.animationMode === "manual" &&
        actual.displayState === state &&
        actual.state === realState
      );
    },
    { timeoutMsg: `Pet did not preview ${state} while real state is ${realState}` },
  );
  assert.equal(await (await browser.$(".agent-label")).getText(), "手动预览");
}
// Compatibility is a window-local recovery path, never a saved preference.
export async function chooseRenderer(renderer) {
  await selectWindow("pet", { prepare: false });
  const current = await browser.execute(() => document.querySelector("#app").dataset.renderer);
  if (renderer !== current) {
    if (renderer === "pixi") {
      await refreshWindow("pet");
    } else {
      await browser.execute(() => {
        const canvas = document.querySelector("canvas.pixi-pet");
        const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
        const extension = gl?.getExtension("WEBGL_lose_context");
        if (!extension) throw Error("Unable to simulate Pixi context loss");
        extension.loseContext();
      });
    }
  }
  await browser.waitUntil(
    () =>
      browser.execute((mode) => document.querySelector("#app").dataset.renderer === mode, renderer),
    { timeoutMsg: `Pet did not switch to ${renderer}` },
  );
  await selectWindow("settings");
}
export async function setRendererConfig({ renderer, ...config }) {
  await chooseRenderer(renderer);
  return nativeInvoke("set_config", { config });
}
export async function choose(selector, value) {
  await (await browser.$(selector)).waitForEnabled();
  await browser.execute(
    (selector, value) => {
      const control = document.querySelector(selector);
      if (control?.tagName !== "SELECT") throw new Error(`Missing select: ${selector}`);
      control.value = value;
      control.dispatchEvent(new Event("input", { bubbles: true }));
      control.dispatchEvent(new Event("change", { bubbles: true }));
    },
    selector,
    value,
  );
  // Controlled selects can briefly restore the old value while native IPC is pending.
  let lastValue;
  await browser
    .waitUntil(
      async () => {
        const current = await browser.execute((selector) => {
          const control = document.querySelector(selector);
          if (control?.tagName !== "SELECT") return null;
          return { value: control.value, enabled: !control.matches(":disabled") };
        }, selector);
        lastValue = current?.value;
        return current?.enabled === true && lastValue === value;
      },
      { timeoutMsg: `Select ${selector} did not settle to ${JSON.stringify(value)}` },
    )
    .catch((error) => {
      error.message += `; last value: ${JSON.stringify(lastValue) ?? "unavailable"}`;
      throw error;
    });
}
