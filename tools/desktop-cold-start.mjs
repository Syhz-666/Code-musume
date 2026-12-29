import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localRequest } from "./capture-live-hooks.mjs";
import { coldCases } from "./test-suites.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const directory = process.env.CODE_MUSUME_UI_RUN_DIR;
if (!directory) throw new Error("An isolated UI run directory is required");
const runtimePath = join(directory, "runtime/runtime.dev.json");
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Never publish WebDriver bodies, session IDs, runtime tokens or assertion values.
function errorLabel(error) {
  if (error.code === "ERR_ASSERTION" && !error.generatedMessage)
    return error.message.split("\n", 1)[0];
  // A failed spawn may include the executable's absolute path in syscall.
  if (error.code) return [error.syscall?.split(" ", 1)[0], error.code].filter(Boolean).join(" ");
  if (
    ["driver-http-error", "test-driver-timeout", "network-timeout", "response-limit"].includes(
      error.message,
    )
  )
    return error.message;
  return error.name;
}

function request(port, method, path, value, trace) {
  return new Promise((ok, reject) => {
    const body = value ? JSON.stringify(value) : undefined;
    trace.phase = "connect";
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        method,
        path,
        agent: false,
        headers: { "content-type": "application/json" },
      },
      (res) => {
        trace.status = res.statusCode;
        trace.phase = "read-body";
        const chunks = [];
        res.on("error", reject);
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          if (res.statusCode >= 400) {
            trace.phase = "http-error";
            reject(new Error("driver-http-error"));
            return;
          }
          trace.phase = "parse-response";
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            ok(data.value);
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on("finish", () => {
      if (trace.phase === "connect") trace.phase = "wait-headers";
    });
    req.setTimeout(2000, () => req.destroy(new Error("test-driver-timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

async function check(name) {
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  const report = {
    name,
    passed: false,
    startedAt: new Date().toISOString(),
    sourceCommit: process.env.CODE_MUSUME_SOURCE_REVISION ?? process.env.GITHUB_SHA,
    steps: [],
  };
  let app, exited, sessionId, step;
  function begin(label) {
    if (step) step.durationMs = elapsed() - step.atMs;
    step = { label, atMs: elapsed() };
    report.steps.push(step);
  }
  async function send(service, port, method, route, perform) {
    const trace = { service, port, method, route, phase: "request", atMs: elapsed() };
    step.requests ??= [];
    step.requests.push(trace);
    try {
      const result = await perform(trace);
      trace.phase = "complete";
      return result;
    } catch (error) {
      trace.error = errorLabel(error);
      throw error;
    } finally {
      trace.durationMs = elapsed() - trace.atMs;
    }
  }
  function driver(method, route, value) {
    const path = sessionId ? `/session/${sessionId}${route}` : "/session";
    const safeRoute = sessionId ? `/session/:id${route}` : "/session";
    return send("webdriver", report.driverPort, method, safeRoute, (trace) =>
      request(report.driverPort, method, path, value, trace),
    );
  }
  function snapshot() {
    return {
      pid: app?.pid,
      exitCode: app?.exitCode,
      signal: app?.signalCode,
      runtimePresent: existsSync(runtimePath),
    };
  }

  try {
    begin("reserve-driver-port");
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1");
    await once(probe, "listening");
    report.driverPort = probe.address().port;
    await new Promise((ok) => probe.close(ok));
    begin("launch-app");
    app = spawn(join(root, "target/e2e/debug/pet.exe"), [], {
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        CODE_MUSUME_DATA_DIR: join(directory, "runtime"),
        CODE_MUSUME_CONFIG_DIR: join(directory, "config"),
        CODEX_HOME: join(directory, "codex-home"),
        TAURI_WEBDRIVER_PORT: String(report.driverPort),
      },
    });
    exited = new Promise((ok) =>
      app.once("exit", (code) => {
        report.exitedAtMs = elapsed();
        ok({ code });
      }),
    );
    await once(app, "spawn");
    const until = Date.now() + 15000;
    begin("wait-runtime");
    let runtime;
    while (Date.now() < until) {
      try {
        const candidate = JSON.parse(readFileSync(runtimePath, "utf8"));
        if (candidate.pid === app.pid) {
          runtime = candidate;
          report.hostPort = runtime.port;
          break;
        }
        step.lastReadFailure = "stale-pid";
      } catch (error) {
        step.lastReadFailure = errorLabel(error);
      }
      assert(app.exitCode === null && !app.signalCode, "cold-start application exited early");
      await pause(50);
    }
    assert(runtime, "cold-start runtime was not published");
    begin("create-session");
    while (Date.now() < until) {
      try {
        const session = await driver("POST", "", { capabilities: { alwaysMatch: {} } });
        sessionId = session?.sessionId;
        break;
      } catch {
        await pause(50);
      }
    }
    assert(sessionId, "cold-start WebView driver unavailable");
    begin("wait-idle");
    let frame;
    while (Date.now() < until) {
      frame = await driver("POST", "/execute/sync", {
        script: "return Object.assign({}, document.querySelector('#app')?.dataset)",
        args: [],
      });
      if (frame) {
        const { state, revision, renderedRevision, visualForm, renderer, animationMode } = frame;
        report.lastFrame = {
          state,
          revision,
          renderedRevision,
          visualForm,
          renderer,
          animationMode,
        };
      }
      if (frame?.state === "idle" && frame.revision === frame.renderedRevision) break;
      await pause(50);
    }
    assert.equal(frame?.state, "idle", "expected idle after restart");
    assert.equal(frame.agent, "", "agent still active");
    assert.equal(frame.pending, "0", "pending work remained");
    assert.equal(frame.visualForm, "default", "unexpected outfit");
    assert.equal(frame.atlas, "base.rig", "expected rig");
    assert.equal(frame.renderer, "pixi", "renderer fallback persisted");
    assert.equal(frame.animationRunning, "true", "animation stopped");
    assert.equal(frame.animationMode, "real", "manual selection persisted");
    assert.equal(frame.displayState, "idle", "unexpected display state");
    begin("check-health");
    const health = await send("host", runtime.port, "GET", "/v2/health", async (trace) => {
      const response = await localRequest(runtime, "GET", "/v2/health");
      trace.status = response.status;
      trace.phase = "parse-response";
      return JSON.parse(response.body);
    });
    assert.equal(health.projection.activeSessions, 0, "active sessions remained");
    begin("check-config");
    const config = JSON.parse(readFileSync(join(directory, "config/config.json"), "utf8"));
    assert.equal(config.renderer, undefined, "renderer preference persisted");
    assert.equal(config.reducedMotion, undefined, "reduced motion preference persisted");
    assert.equal(config.fullscreenHide, true, "fullscreen preference lost");
    assert.equal(config.manualAnimationEnabled, true, "preview preference lost");
    assert.equal(config.state, undefined, "manual state saved to config");
    begin("check-banter-config");
    const banterConfig = JSON.parse(readFileSync(join(directory, "config/banter.json"), "utf8"));
    assert.equal(banterConfig.enabled, false, "banter preference lost");
    assert.equal(banterConfig.idleEnabled, false, "idle banter preference lost");
    assert.equal(banterConfig.nickname, "小蓝", "nickname not restored");
    assert.equal(banterConfig.model, "mock-model", "model not restored");
    assert.equal(banterConfig.key, undefined, "unexpected key in banter config");
    begin("check-banter");
    const banter = await driver("POST", "/execute/async", {
      script:
        "const done=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke('get_banter_projection').then(done)",
      args: [],
    });
    assert.equal(banter.text, null, "banter text remained");
    const exitVia = "settings";
    begin("open-settings");
    await driver("POST", "/execute/sync", {
      script: "window.__TAURI_INTERNALS__.invoke('show_settings'); return true",
      args: [],
    });
    begin("wait-settings");
    let settingsReady = false;
    while (Date.now() < until) {
      const handles = await driver("GET", "/window/handles");
      if (handles.includes("settings")) {
        settingsReady = true;
        break;
      }
      await pause(50);
    }
    assert(settingsReady, "settings window did not open for exit check");
    begin("switch-settings");
    await driver("POST", "/window", { handle: "settings" });
    const selector = '[data-testid="exit-app"]';
    begin("wait-exit-button");
    let exitReady = false;
    while (Date.now() < until) {
      exitReady = await driver("POST", "/execute/sync", {
        script:
          "const b = document.querySelector(arguments[0]); return !!b && !b.disabled && b.getBoundingClientRect().height > 0",
        args: [selector],
      });
      if (exitReady) break;
      await pause(50);
    }
    assert(exitReady, `${exitVia} exit button is unavailable`);
    begin("click-exit");
    await driver("POST", "/execute/sync", {
      script:
        "const b = document.querySelector(arguments[0]); setTimeout(() => b.click(), 30); return true",
      args: [selector],
    });
    begin("wait-exit");
    const exit = await Promise.race([exited, pause(5000).then(() => null)]);
    assert(exit, `${exitVia} exit button did not terminate the application`);
    assert.equal(exit.code, 0, "application did not exit cleanly");
    assert(!existsSync(runtimePath), "application exit left its runtime publication behind");
    Object.assign(report, {
      passed: true,
      frame,
      projection: health.projection,
      exitVia,
      exitCode: exit.code,
      runtimeRemoved: true,
      previewPreferenceRetained: config.manualAnimationEnabled,
      manualSelectionCleared: frame.animationMode === "real",
    });
  } catch (error) {
    report.error = errorLabel(error);
    report.failure = {
      step: step.label,
      atMs: elapsed(),
      process: snapshot(),
      lastCompleted: report.steps.at(-2)?.label,
    };
    // A reset can race the exit-button acknowledgement. Observe any natural
    // exit before cleanup, without replaying the click or treating it as a pass.
    if (step.label === "click-exit" && app.exitCode === null)
      await Promise.race([exited, pause(500)]);
    throw error;
  } finally {
    report.elapsedMs = elapsed();
    step.durationMs = (report.failure?.atMs ?? report.elapsedMs) - step.atMs;
    report.beforeCleanup = snapshot();
    report.cleanupRequested = Boolean(app?.pid && app.exitCode === null && !app.signalCode);
    const summary = {
      passed: report.passed,
      elapsedMs: report.elapsedMs,
      timingsMs: Object.fromEntries(report.steps.map((s) => [s.label, s.durationMs])),
      attempts: step.requests?.length,
      exitedAtMs: report.exitedAtMs,
      error: report.error,
      failure: report.failure,
      request: step.requests?.at(-1),
      lastFrame: report.lastFrame,
      beforeCleanup: report.beforeCleanup,
      cleanupRequested: report.cleanupRequested,
    };
    try {
      console.log(`[cold-start] ${JSON.stringify(summary)}`);
      writeFileSync(join(directory, "cold-start-results.json"), JSON.stringify([report], null, 2));
    } finally {
      if (report.cleanupRequested) app.kill();
    }
  }
}
try {
  await check(coldCases[0]);
  console.log("PASS: restart, settings recovery and exit button");
} catch (error) {
  console.error(errorLabel(error));
  process.exitCode = 1;
}
