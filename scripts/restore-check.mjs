#!/usr/bin/env node
import { spawn, execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

const exe = process.argv[2] ?? "F:\\dev\\auralis-target\\release\\auralis.exe";

async function waitForCdp(port) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return;
    } catch {
      // WebView2 still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`CDP did not start on ${port}`);
}

async function launch(port) {
  const app = spawn(exe, [], {
    cwd: exe.replace(/\\[^\\]+$/, ""),
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
    stdio: "ignore",
  });
  await waitForCdp(port);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => !candidate.url().startsWith("devtools://"));
  if (!page) throw new Error("no webview page");
  await page.locator(".page-header h1").waitFor({ timeout: 30000 });
  return { app, browser, page };
}

async function stop({ app, browser }) {
  try {
    await browser.close();
  } catch {
    // app may already be gone
  }
  try {
    execFileSync("taskkill.exe", ["/PID", String(app.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } catch {
    // already exited
  }
  await new Promise((resolve) => setTimeout(resolve, 1200));
}

let first;
let second;
try {
  // Fresh data root.
  execFileSync(exe, ["--uninstall-cleanup"], { stdio: "ignore" });
  first = await launch(9451);
  await first.page.evaluate(async (pid) => {
    await window.__TAURI_INTERNALS__.invoke("start_app_capture", {
      pid,
      gain: 0.7,
      delayMs: 80,
      route: "voice",
    });
  }, first.app.pid);
  await first.page.waitForTimeout(800);
  const saved = await first.page.evaluate(() =>
    window.__TAURI_INTERNALS__.invoke("get_saved_app_captures"),
  );
  if (!saved.some((entry) => entry.processName === "auralis.exe")) {
    throw new Error(`capture config was not saved: ${JSON.stringify(saved)}`);
  }
  await stop(first);
  first = null;

  second = await launch(9452);
  await second.page.waitForTimeout(7000);
  const restored = await second.page.evaluate(() =>
    window.__TAURI_INTERNALS__.invoke("get_app_captures"),
  );
  if (!restored.some((entry) => entry.running)) {
    throw new Error(`saved capture was not restored: ${JSON.stringify(restored)}`);
  }
  await second.page.evaluate(() =>
    window.__TAURI_INTERNALS__.invoke("stop_all_app_captures"),
  );
  console.log(JSON.stringify({ saved: saved.length, restored: restored.length }, null, 2));
} finally {
  if (first) await stop(first);
  if (second) await stop(second);
}
