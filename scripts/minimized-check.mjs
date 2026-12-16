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

async function launch(port, args) {
  const app = spawn(exe, args, {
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
  await page.waitForTimeout(1500);
  const state = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    return {
      bootstrapMinimized: (await invoke("bootstrap")).startMinimized,
      visible: await invoke("plugin:window|is_visible", { label: "main" }),
    };
  });
  return { app, browser, state };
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
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

let normal;
let minimized;
try {
  normal = await launch(9461, []);
  if (normal.state.bootstrapMinimized || !normal.state.visible) {
    throw new Error(`normal launch should be visible: ${JSON.stringify(normal.state)}`);
  }
  await stop(normal);
  normal = null;

  minimized = await launch(9462, ["--minimized"]);
  if (!minimized.state.bootstrapMinimized || minimized.state.visible) {
    throw new Error(`minimized launch should be hidden: ${JSON.stringify(minimized.state)}`);
  }
  console.log(JSON.stringify({ normal: normal?.state ?? "visible", minimized: minimized.state }, null, 2));
} finally {
  if (normal) await stop(normal);
  if (minimized) await stop(minimized);
}
