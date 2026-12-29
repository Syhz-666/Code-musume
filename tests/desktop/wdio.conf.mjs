import { mkdirSync, writeFileSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { casePattern } from "../../tools/test-suites.mjs";
import { finishAttempt } from "./attempt.mjs";
import { saveUiFailure } from "./diagnostics.mjs";
import { codexTestPipe, systemMotion } from "./environment.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const runDir = process.env.CODE_MUSUME_UI_RUN_DIR;
if (!runDir) throw new Error("Run through pnpm test:ui so application data is isolated");
const probe = net.createServer();
await new Promise((ok, reject) => {
  probe.once("error", reject);
  probe.listen(0, "127.0.0.1", ok);
});
const port = probe.address().port;
await new Promise((ok) => probe.close(ok));
mkdirSync(join(runDir, "logs"), { recursive: true });
const cases = [];
const only = process.env.CODE_MUSUME_UI_CASES;
export const config = {
  runner: "local",
  framework: "mocha",
  specs: [
    systemMotion === "reduce"
      ? "./specs/motion.mjs"
      : process.env.CODE_MUSUME_UI_SUITES === "restart"
        ? "./specs/restart.mjs"
        : "./specs/desktop.mjs",
  ],
  maxInstances: 1,
  logLevel: "warn",
  outputDir: join(runDir, "logs"),
  reporters: ["spec"],
  connectionRetryCount: 0,
  waitforTimeout: 10000,
  // Per-case budgets must be set at registration. WDIO reads the Mocha
  // timeout before invoking the test function.
  mochaOpts: {
    timeout: 90000,
    ...(only ? { grep: casePattern(only), retries: 0 } : { retries: 1 }),
  },
  services: [
    [
      "tauri",
      {
        appBinaryPath: resolve(root, "target/e2e/debug/pet.exe"),
        driverProvider: "embedded",
        embeddedPort: port,
        windowLabel: "pet",
        captureBackendLogs: true,
        captureFrontendLogs: true,
        env: {
          CODE_MUSUME_DATA_DIR: join(runDir, "runtime"),
          CODE_MUSUME_CONFIG_DIR: join(runDir, "config"),
          CODE_MUSUME_E2E_CODEX_PIPE: codexTestPipe,
          CODEX_HOME: join(runDir, "codex-home"),
        },
      },
    ],
  ],
  capabilities: [
    {
      browserName: "tauri",
      "tauri:options": { application: resolve(root, "target/e2e/debug/pet.exe") },
    },
  ],
  async afterTest(test, _context, result) {
    // Keep one verdict per case and retain the original failure on retry.
    const previous = cases.find((c) => c.name === test.title);
    const attempts = (previous?.attempts ?? 0) + 1;
    const failures = previous?.failures ?? [];
    const label = `failure-${previous ? cases.indexOf(previous) + 1 : cases.length + 1}-${attempts}`;
    if (!result.passed)
      failures.push({ attempt: attempts, error: result.error?.message ?? "test-failed", label });
    const entry = {
      id: /^\[([a-z]+\/[a-z]+)\]/.exec(test.title)?.[1],
      name: test.title,
      passed: result.passed,
      attempts,
      error: result.error?.message ?? null,
      failures,
    };
    if (previous) cases[cases.indexOf(previous)] = entry;
    else cases.push(entry);
    await finishAttempt(async () => {
      if (result.passed) return;
      try {
        await saveUiFailure(label, test.title, result.error?.message ?? "test-failed");
      } catch {
        console.error("[diagnostic] Failure report could not be written");
      }
      try {
        await browser.saveScreenshot(join(runDir, `${label}.png`));
      } catch {
        /* A crashed webview has no screenshot. */
      }
    });
    writeFileSync(
      join(runDir, "functional-results.json"),
      JSON.stringify({ at: new Date().toISOString(), synthetic: true, cases }, null, 2),
    );
  },
  async afterHook(test, _context, result) {
    if (result.error) {
      try {
        await saveUiFailure(
          `failure-hook-${cases.length}`,
          test.title ?? "hook",
          result.error.message,
        );
      } catch {
        console.error("[diagnostic] Hook failure report unavailable");
      }
    }
  },
};
