import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { localRequest } from "../../tools/capture-live-hooks.mjs";

export const root = fileURLToPath(new URL("../..", import.meta.url));
export const runDir = process.env.CODE_MUSUME_UI_RUN_DIR;
export const visuals = [];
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
  await browser.waitUntil(
    async () => {
      try {
        return await browser.execute(
          (label) =>
            label === "pet"
              ? !!document.querySelector("#app")?.dataset.instance
              : !!document.querySelector('[data-testid="settings"]'),
          label,
        );
      } catch (error) {
        if (isNavigationTimeout(error)) return false;
        throw error;
      }
    },
    { timeoutMsg: `Window ${label} is not initialized` },
  );
  if (!prepare) return;
  await browser.waitUntil(
    async () => {
      try {
        return await browser.execute(async () => {
          const faces = await document.fonts.load('12px "Code Musume Test"');
          await document.fonts.ready;
          return faces.length > 0 && document.fonts.check('12px "Code Musume Test"');
        });
      } catch (error) {
        if (isNavigationTimeout(error)) return false;
        throw error;
      }
    },
    { timeoutMsg: "Bundled screenshot font did not load" },
  );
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
  await browser.waitUntil(
    async () => {
      try {
        return await browser.execute(() => {
          const style = document.createElement("style");
          style.textContent =
            "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}";
          document.head.append(style);
          return true;
        });
      } catch (error) {
        if (isNavigationTimeout(error)) return false;
        throw error;
      }
    },
    { timeoutMsg: `Window ${label} did not finish navigation` },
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
export async function pet(expected, { latency = false, prepare = true } = {}) {
  await selectWindow("pet", { prepare });
  let lastActual;
  await browser
    .waitUntil(
      async () => {
        let actual;
        try {
          actual = await browser.execute(() => ({ ...document.querySelector("#app")?.dataset }));
        } catch (error) {
          if (isNavigationTimeout(error)) return false;
          throw error;
        }
        lastActual = actual;
        return (
          Object.entries(expected).every(([k, v]) => actual[k] === String(v)) &&
          actual.revision === actual.renderedRevision
        );
      },
      { timeoutMsg: `Pet did not render ${JSON.stringify(expected)}` },
    )
    .catch((error) => {
      error.message += `; last view: ${JSON.stringify(lastActual)}`;
      throw error;
    });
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
// Run from settings. A renderer switch reloads the pet, which can drop an in-flight
// WebDriver command. Wait here for the new document's subscription before reading it.
async function changeRenderer(renderer, save) {
  const ticket = async () => {
    const { pipeline } = await nativeInvoke("get_pipeline_diagnostics");
    return pipeline.entries.findLast(
      (e) =>
        e.stage === "projection-subscription" &&
        e.outcome === "confirmed" &&
        e.displayWindow === "pet",
    )?.subscriptionTicket;
  };
  const changed = (await nativeInvoke("get_config")).renderer !== renderer;
  const previous = changed ? await ticket() : undefined;
  await save();
  if (changed) {
    await browser.waitUntil(async () => (await ticket()) > (previous ?? 0), {
      timeoutMsg: `Pet did not resubscribe after changing renderer to ${renderer}`,
    });
  }
}
export async function setRendererConfig(config) {
  return changeRenderer(config.renderer, () => nativeInvoke("set_config", { config }));
}
export async function chooseRenderer(renderer) {
  await tab("使用偏好");
  await choose('[data-testid="renderer-select"]', renderer);
  await changeRenderer(renderer, async () => {
    await (await browser.$("button=保存使用偏好")).click();
  });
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
export async function screenshot(name) {
  const previous = visuals.findIndex((item) => item.name === name);
  // A retried Mocha case replaces its earlier attempt, never another case's output.
  if (previous >= 0) throw new Error(`Duplicate screenshot: ${name}`);
  await browser.execute(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  const environment = await browser.execute(() => ({
    dpr: devicePixelRatio,
    width: innerWidth,
    height: innerHeight,
    userAgent: navigator.userAgent,
    font: getComputedStyle(document.body).fontFamily,
    language: navigator.language,
    systemReducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    viewportWidth: document.documentElement.clientWidth,
    scrollbarWidth: innerWidth - document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
  }));
  assert.equal(environment.dpr, 1, "Visual baseline requires controlled DPR=1");
  const bytes = Buffer.from(await browser.takeScreenshot(), "base64");
  const image = PNG.sync.read(bytes);
  const baseline = join(root, "tests/desktop/baselines", `${name}.png`);
  const reviewPath = join(root, "tests/desktop/baselines/review.json");
  const approval = existsSync(reviewPath)
    ? JSON.parse(readFileSync(reviewPath, "utf8")).images?.[name]
    : null;
  const actual = join(runDir, `${name}.png`);
  writeFileSync(actual, bytes);
  if (
    process.env.CODE_MUSUME_UI_REVIEW === "1" ||
    !existsSync(baseline) ||
    !approval?.reviewer ||
    !approval?.reviewedAt
  ) {
    visuals.push({
      name,
      status: "pending-review",
      actual,
      environment,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  } else {
    assert.equal(
      createHash("sha256").update(readFileSync(baseline)).digest("hex"),
      approval.sha256,
      `${name}: baseline changed after review`,
    );
    const expected = PNG.sync.read(readFileSync(baseline));
    assert.equal(image.width, expected.width);
    assert.equal(image.height, expected.height);
    const diff = new PNG({ width: image.width, height: image.height });
    const pixels = pixelmatch(expected.data, image.data, diff.data, image.width, image.height, {
      threshold: 0.1,
      diffMask: true,
    });
    const ratio = pixels / (image.width * image.height);
    writeFileSync(join(runDir, `${name}.diff.png`), PNG.sync.write(diff));
    let bounds = null;
    for (let y = 0; y < image.height; y++)
      for (let x = 0; x < image.width; x++)
        if (diff.data[(y * image.width + x) * 4 + 3]) {
          if (!bounds) bounds = { left: x, right: x, top: y, bottom: y };
          else {
            bounds.left = Math.min(bounds.left, x);
            bounds.right = Math.max(bounds.right, x);
            bounds.top = Math.min(bounds.top, y);
            bounds.bottom = Math.max(bounds.bottom, y);
          }
        }
    visuals.push({
      name,
      status: ratio <= 0.005 ? "passed" : "failed",
      ratio,
      pixels,
      bounds,
      environment,
      baselineEnvironment: approval.environment,
    });
    if (ratio > 0.005)
      console.error(
        `[visual] ${name}: ${(ratio * 100).toFixed(2)}% > 0.5%; ${JSON.stringify({ bounds, actual: environment, baseline: approval.environment })}`,
      );
    writeFileSync(join(runDir, "visual-results.json"), JSON.stringify(visuals, null, 2));
    // Keep exercising the remaining states. The suite's final hook fails on any
    // visual mismatch, without leaving a permission/preview state mid-scenario.
  }
  writeFileSync(join(runDir, "visual-results.json"), JSON.stringify(visuals, null, 2));
}
export function makeCharacter() {
  const directory = join(runDir, "character-input");
  mkdirSync(directory, { recursive: true });
  const image = new PNG({ width: 32, height: 32 });
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const i = (y * 32 + x) * 4;
      image.data[i] = 180;
      image.data[i + 1] = 140;
      image.data[i + 2] = 230;
      image.data[i + 3] = (x - 16) ** 2 + (y - 16) ** 2 < 180 ? 255 : 0;
    }
  writeFileSync(join(directory, "pet.png"), PNG.sync.write(image));
  const clips = Object.fromEntries(
    [
      "idle",
      "thinking",
      "working",
      "waiting-permission",
      "done",
      "notification",
      "error",
      "sleeping",
    ].map((s) => [s, { row: 0, frames: 1, fps: 1, looping: true }]),
  );
  writeFileSync(
    join(directory, "musume.json"),
    JSON.stringify({
      schemaVersion: 1,
      id: "fixture",
      name: "自动验收示例",
      defaultForm: "default",
      agentForms: { "claude-code": "claude", codex: "codex" },
      license: "MIT — generated test artwork",
      forms: ["default", "claude", "codex"].map((id) => ({
        id,
        image: "pet.png",
        cellWidth: 32,
        cellHeight: 32,
        columns: 1,
        clips,
        lookRows: false,
      })),
    }),
  );
  writeFileSync(join(directory, "LICENSE"), "MIT — generated test artwork\n");
  return directory;
}
